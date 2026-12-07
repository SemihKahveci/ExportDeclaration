import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { HttpError } from "../../common/middlewares/errorHandler.js";
import type { DocumentTypeValue } from "../../common/enums/documentType.js";
import { DeclarationStatus } from "../../common/enums/declarationStatus.js";
import { env } from "../../config/env.js";
import { buildNormalizedDeclaration, fillMissingGoodsLineFields } from "../normalization/fieldResolver.service.js";
import {
  buildIthalatGoodsLinePriority,
  buildIthalatPathPriorities,
} from "../normalization/ithalatFieldSourcePriority.js";
import type { ExtractedSource, NormalizedDeclaration } from "../normalization/normalizedDeclaration.types.js";
import { getEvrimFirmaByNo, matchEvrimAliciForMusteri, matchEvrimGonderen } from "../export-code-tables/evrimVeriTables.js";
import { isIthalatOperationType } from "../material-records/importMaterialGtipResolver.js";
import { listIthalatDeclarationFieldRules } from "../customers/customer.service.js";
import {
  validateMandatoryInvoicePresent,
  validateNormalizedDeclaration
} from "../validation/declarationValidator.service.js";
import { generateEvrimXmlDraft } from "../xml/evrimXml.generator.js";
import { DeclarationModel, type DeclarationDoc, type OperationMetaDoc } from "./declaration.model.js";
import { UploadedDocumentModel, type DocumentDoc } from "../documents/document.model.js";
import { CustomerDocumentRuleModel, CustomerModel } from "../customers/customer.models.js";
import {
  allowedOperationTypeKeys,
  isOperationTypeVisible,
  matchesMineScope,
  type DeclarationListScope
} from "./declarationListScope.js";
import { notifyFileCreated } from "../mail/processMail.service.js";
import { ProcessingRunModel } from "../idp/domain/processingRun.model.js";
import { HumanReviewDecisionModel } from "../idp/domain/humanReviewDecision.model.js";
import { buildHumanReviewIssues } from "../idp/review/humanReview.service.js";
import { buildEffectiveInvoiceGoodsLines, buildEffectiveInvoiceShipmentInfo, buildEffectiveInvoiceHeaderParty, buildEffectiveInvoiceCommercialTerms } from "../idp/normalization/effectiveInvoiceNormalizer.js";
import { discoverInvoiceShipmentFieldCandidates } from "../idp/candidates/invoiceShipmentCandidateDiscovery.js";
import { discoverInvoiceHeaderPartyFieldCandidates } from "../idp/candidates/invoiceHeaderPartyCandidateDiscovery.js";
import { discoverInvoiceCommercialTermsFieldCandidates } from "../idp/candidates/invoiceCommercialTermsCandidateDiscovery.js";
import { discoverInvoiceOriginFieldCandidates } from "../idp/candidates/invoiceOriginCandidateDiscovery.js";
import type { GenericInvoiceCandidateAudit } from "../idp/domain/genericCandidateIntegration.types.js";
import { ProcessingStatus } from "../idp/domain/idp.types.js";
import { preserveFoundation6ResolvedPaths } from "../idp/normalization/documentOwnedWriteBoundary.js";
import { toDeclarationDto, type DeclarationDto } from "./declaration.mapper.js";
import type { OperationTypeValue } from "../../common/enums/operationMeta.js";

const REF_PREFIX: Record<string, string> = {
  ihracat: "IHR",
  ithalat: "ITH",
  transit: "TRN",
  antrepo: "ANT"
};

async function generateOperationRef(
  companyId: mongoose.Types.ObjectId,
  operationType: string
): Promise<string> {
  const prefix = REF_PREFIX[operationType] ?? "DCL";
  const year = new Date().getFullYear();
  const count = await DeclarationModel.countDocuments({
    companyId,
    "operation.ref": new RegExp(`^${prefix}-${year}-`)
  });
  return `${prefix}-${year}-${String(count + 1).padStart(4, "0")}`;
}

export type CreateDeclarationInput = {
  operation?: Partial<Omit<OperationMetaDoc, "ref" | "receivedAt">> & {
    customerName?: string;
    customerCity?: string;
    customerId?: string;
    operationType?: OperationTypeValue | string;
    fileStatus?: string;
    transportMode?: string | null;
    assigneeName?: string | null;
    lastActivity?: string;
  };
};

export type PatchDeclarationInput = {
  normalizedData?: NormalizedDeclaration;
  status?: string;
  operation?: Partial<OperationMetaDoc>;
};

function toPlainNormalized(doc: DeclarationDoc): NormalizedDeclaration {
  const raw = doc.normalizedData;
  if (raw && typeof raw === "object") {
    return raw as NormalizedDeclaration;
  }
  return {
    header: {},
    parties: {},
    trade: {},
    transport: {},
    packageInfo: {},
    goodsLines: []
  };
}

export async function createDeclaration(
  companyId: mongoose.Types.ObjectId,
  createdBy?: mongoose.Types.ObjectId,
  body?: CreateDeclarationInput
): Promise<DeclarationDto> {
  const customerId = body?.operation?.customerId?.trim();
  if (!customerId) {
    throw new HttpError(400, "Talep için müşteri seçilmelidir.");
  }
  const activeRuleCount = await CustomerDocumentRuleModel.countDocuments({
    companyId,
    customerId,
    status: "Aktif"
  });
  if (activeRuleCount === 0) {
    throw new HttpError(
      400,
      "Bu müşteri için en az bir evrak kuralı gerekli. Önce evrak kuralı tanımlayın."
    );
  }

  const opType = body?.operation?.operationType ?? "ihracat";
  const opTypeKey = String(opType).trim().toLowerCase();
  const isIthalat = opTypeKey === "ithalat" || opTypeKey === "import";
  const rawGondericiNo = Number(body?.operation?.gondericiNo);
  const gondericiNo = Number.isFinite(rawGondericiNo) && rawGondericiNo > 0 ? rawGondericiNo : null;
  const gondericiAdi =
    typeof body?.operation?.gondericiAdi === "string" && body.operation.gondericiAdi.trim()
      ? body.operation.gondericiAdi.trim()
      : null;
  if (isIthalat && (gondericiNo == null || !gondericiAdi)) {
    throw new HttpError(400, "İthalat talebi için gönderici seçilmelidir.");
  }

  const ref = await generateOperationRef(companyId, opType);
  const now = new Date();

  const operation: OperationMetaDoc = {
    ref,
    customerId: body?.operation?.customerId,
    customerName: body?.operation?.customerName?.trim() || "—",
    customerCity: body?.operation?.customerCity?.trim() || "—",
    fileStatus: body?.operation?.fileStatus ?? "yeni-talep",
    operationType: opType,
    isArchived: false,
    transportMode: body?.operation?.transportMode ?? null,
    line: body?.operation?.line ?? null,
    declarationNo: body?.operation?.declarationNo ?? null,
    tescilNo: body?.operation?.tescilNo ?? null,
    assigneeName: body?.operation?.assigneeName ?? null,
    escalation: Boolean(body?.operation?.escalation),
    missingDocuments: body?.operation?.missingDocuments ?? [],
    lastActivity: body?.operation?.lastActivity?.trim() || "Yeni talep oluşturuldu",
    closedAt: null,
    receivedAt: now,
    cutoffAt: parseCutoff(body?.operation?.cutoffAt),
    tescilStatus: null,
    tescilRisk: "",
    hasSecondNotif: false,
    tescilDays: 0,
    kapanisStatus: null,
    tescilDurumu: "",
    kapanicDurumu: "",
    mailRecipient: "",
    mailSubject: "",
    mailBody: "",
    gondericiNo: isIthalat ? gondericiNo : null,
    gondericiAdi: isIthalat ? gondericiAdi : null,
    workflowHistory: []
  };

  const created = await DeclarationModel.create({
    companyId,
    createdBy,
    status: DeclarationStatus.DRAFT,
    operation
  });
  await notifyFileCreated({
    companyId,
    declarationId: created._id,
    customerId,
    customerName: operation.customerName,
    reference: operation.ref,
    fileStatus: operation.fileStatus,
    createdBy
  });
  return toDeclarationDto(created);
}

const REQUIRED_DOC_TYPES: Record<string, string[]> = {
  Fatura: ["INVOICE", "E_INVOICE_XML", "EXPORT_INVOICE"],
  Invoice: ["EXPORT_INVOICE"],
  "Çeki Listesi": ["PACKING_LIST"],
  CMR: ["CMR"],
  Konşimento: ["BILL_OF_LADING", "BILL_OF_LADING_INSTRUCTION"],
  AWB: ["AWB"],
  Booking: ["BOOKING"],
  ATR: ["ATR"],
  "EUR.1": ["EUR1"],
  "Menşe Şahadetnamesi": ["CERTIFICATE_OF_ORIGIN"],
  "Dolaşım Belgesi": ["ATR", "EUR1"],
  "Sigorta Poliçesi": ["INSURANCE_POLICY"],
  "Özet Beyan Bilgisi": ["SUMMARY_DECLARATION"]
};

function folded(value: string | null | undefined): string {
  return (value ?? "").trim().toLocaleLowerCase("tr-TR");
}

function operationKey(value: string | null | undefined): string {
  const text = folded(value);
  if (text.startsWith("ihracat") || text === "export") return "ihracat";
  if (text.startsWith("ithalat") || text === "import") return "ithalat";
  if (text.startsWith("transit")) return "transit";
  if (text.startsWith("antrepo")) return "antrepo";
  return text;
}

function transportName(value: string | null | undefined): string {
  const text = folded(value);
  if (text.startsWith("kara")) return "Karayolu";
  if (text.startsWith("deniz")) return "Denizyolu";
  if (text.startsWith("hava")) return "Havayolu";
  if (text === "tümü" || text === "tumu") return "Tümü";
  return (value ?? "").trim();
}

type CustomerRuleRow = {
  customerId?: string;
  transactionType?: string;
  transportMode?: string;
  status?: string;
  requiredDocs?: string[];
};

function parseCutoff(value: unknown): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function ruleCoversFile(
  rule: CustomerRuleRow,
  operationType: string | null | undefined,
  transportMode: string | null | undefined
): boolean {
  if (rule.status === "Pasif") return false;
  if (operationKey(rule.transactionType) !== operationKey(operationType)) return false;
  const fileTransport = transportName(transportMode);
  const modes = String(rule.transportMode ?? "")
    .split(",")
    .map((item) => transportName(item))
    .filter(Boolean);
  if (modes.length === 0 || modes.includes("Tümü")) return true;
  return Boolean(fileTransport) && modes.includes(fileTransport);
}

function documentSatisfies(required: string, uploadedTypes: Set<string>): boolean {
  const accepted = REQUIRED_DOC_TYPES[required];
  if (!accepted) return uploadedTypes.has(required);
  return accepted.some((type) => uploadedTypes.has(type));
}

export function missingDocsFromRule(requiredDocs: string[] | undefined, uploadedTypes: Set<string>): string[] {
  return (requiredDocs ?? [])
    .map((doc) => doc.trim())
    .filter((doc) => doc && !documentSatisfies(doc, uploadedTypes));
}

export async function missingDocumentsByDeclaration(
  companyId: mongoose.Types.ObjectId,
  rows: Array<{ _id: unknown; operation?: { customerId?: string; operationType?: string; transportMode?: string | null } | null }>
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  const customerIds = [...new Set(rows.map((row) => row.operation?.customerId).filter((id): id is string => Boolean(id)))];
  if (customerIds.length === 0) return result;

  const [rules, documents] = await Promise.all([
    CustomerDocumentRuleModel.find({ companyId, customerId: { $in: customerIds }, status: "Aktif" })
      .select({ customerId: 1, transactionType: 1, transportMode: 1, requiredDocs: 1, status: 1 })
      .lean<CustomerRuleRow[]>(),
    UploadedDocumentModel.find({ companyId, declarationId: { $in: rows.map((row) => row._id) } })
      .select({ declarationId: 1, type: 1 })
      .lean()
  ]);

  const typesByDeclaration = new Map<string, Set<string>>();
  for (const doc of documents) {
    const id = String(doc.declarationId);
    const types = typesByDeclaration.get(id) ?? new Set<string>();
    types.add(String(doc.type));
    typesByDeclaration.set(id, types);
  }

  for (const row of rows) {
    const customerId = row.operation?.customerId;
    if (!customerId) continue;
    const uploaded = typesByDeclaration.get(String(row._id)) ?? new Set<string>();
    const required = new Set<string>();
    for (const rule of rules) {
      if (rule.customerId !== customerId) continue;
      if (!ruleCoversFile(rule, row.operation?.operationType, row.operation?.transportMode)) continue;
      for (const doc of rule.requiredDocs ?? []) {
        if (doc.trim()) required.add(doc.trim());
      }
    }
    result.set(
      String(row._id),
      [...required].filter((doc) => !documentSatisfies(doc, uploaded))
    );
  }
  return result;
}

function withMissingDocuments(dto: DeclarationDto, missing: string[] | undefined): DeclarationDto {
  if (!dto.operation || !missing) return dto;
  return { ...dto, operation: { ...dto.operation, missingDocuments: missing } };
}

const LIST_EXCLUDES =
  "-sourceTrace -idpIntelligence -idpIntelligencePolicy -idpLlmAssist -idpLlmAssistPolicy -idpExceptions -generatedXmlPath";

export type ListDeclarationsOptions = {
  scope?: DeclarationListScope;
  userId?: mongoose.Types.ObjectId | string;
  userName?: string;
  operationTypes?: string[];
};

async function myCustomerIdSet(
  companyId: mongoose.Types.ObjectId,
  userId: string
): Promise<Set<string>> {
  if (!userId) return new Set();
  const rows = await CustomerModel.find({
    companyId,
    $or: [{ assignedMtUserId: userId }, { assignedMtManagerUserId: userId }]
  })
    .select({ _id: 1 })
    .lean();
  return new Set(rows.map((row) => String(row._id)));
}

export async function listDeclarations(
  companyId: mongoose.Types.ObjectId,
  options: ListDeclarationsOptions = {}
): Promise<DeclarationDto[]> {
  const allowedOps = allowedOperationTypeKeys(options.operationTypes);
  const scope = options.scope === "mine" ? "mine" : "all";
  const userId = String(options.userId ?? "");
  const userName = options.userName ?? "";
  const myCustomers = scope === "mine" ? await myCustomerIdSet(companyId, userId) : new Set<string>();

  const rows = await DeclarationModel.find({ companyId })
    .select(LIST_EXCLUDES)
    .sort({ createdAt: -1 })
    .lean();

  const visible = rows.filter((row) => {
    const op = (row as { operation?: OperationMetaDoc | null }).operation;
    if (!isOperationTypeVisible(op?.operationType, allowedOps)) return false;
    if (scope !== "mine") return true;
    return matchesMineScope({
      customerId: op?.customerId,
      assigneeName: op?.assigneeName,
      myCustomerIds: myCustomers,
      userName
    });
  });

  const missing = await missingDocumentsByDeclaration(companyId, visible);
  return visible.map((row) => {
    const normalized = row.normalizedData as NormalizedDeclaration | undefined;
    const enriched = normalized
      ? { ...row, normalizedData: withManufacturerNames(normalized) }
      : row;
    return withMissingDocuments(
      toDeclarationDto(enriched as unknown as DeclarationDoc),
      missing.get(String(row._id))
    );
  });
}

/** Eski kayıtlarda UBL Note’lar normalize’a yazılmamış olabilir — belgeden doldur. */
async function hydrateInvoiceNotesIfMissing(
  companyId: mongoose.Types.ObjectId,
  declarationId: mongoose.Types.ObjectId,
  normalized: NormalizedDeclaration
): Promise<{ normalized: NormalizedDeclaration; changed: boolean }> {
  if (Array.isArray(normalized.invoiceNotes) && normalized.invoiceNotes.some((n) => String(n ?? "").trim())) {
    return { normalized, changed: false };
  }
  const docs = await UploadedDocumentModel.find({
    companyId,
    declarationId,
    extractionStatus: "SUCCESS",
    type: { $in: ["E_INVOICE_XML", "INVOICE", "EXPORT_INVOICE"] },
  })
    .select({ extractedData: 1, type: 1 })
    .lean();
  for (const type of ["E_INVOICE_XML", "INVOICE", "EXPORT_INVOICE"] as const) {
    for (const doc of docs) {
      if (doc.type !== type) continue;
      const raw = (doc.extractedData as { invoiceNotes?: unknown } | undefined)?.invoiceNotes;
      if (!Array.isArray(raw)) continue;
      const notes = raw.map((item) => String(item ?? "").trim()).filter(Boolean);
      if (notes.length === 0) continue;
      return { normalized: { ...normalized, invoiceNotes: notes }, changed: true };
    }
  }
  return { normalized, changed: false };
}

/**
 * Detay açılışında gönderici/alıcı Evrim ID’lerini önceden çöz (FE boş flash olmasın).
 * VKN → Evrim Firma tablosu öncelikli.
 */
function hydrateEvrimPartyDraftFields(normalized: NormalizedDeclaration): {
  normalized: NormalizedDeclaration;
  changed: boolean;
} {
  const seller = normalized.parties?.seller;
  const buyer = normalized.parties?.buyer;
  const evrimHeader = { ...(normalized.evrimHeader ?? {}) } as Record<string, unknown>;
  const draftFields = {
    ...((evrimHeader.draftFields && typeof evrimHeader.draftFields === "object" && !Array.isArray(evrimHeader.draftFields))
      ? (evrimHeader.draftFields as Record<string, unknown>)
      : {}),
  };
  let changed = false;

  const existingGonderen = Number(draftFields["Gönderici Evrim No"]);
  let gonderenNo = Number.isFinite(existingGonderen) && existingGonderen > 0 ? existingGonderen : undefined;

  if (gonderenNo == null) {
    const match = matchEvrimGonderen(seller?.taxNo, seller?.name);
    if (match.status === "matched") {
      gonderenNo = match.row.gonderenNo;
      draftFields["Gönderici Evrim No"] = String(match.row.gonderenNo);
      if (match.row.unvan) {
        normalized = {
          ...normalized,
          parties: {
            ...normalized.parties,
            seller: { ...seller, name: match.row.unvan, taxNo: match.row.vergiNo || seller?.taxNo },
          },
        };
      }
      changed = true;
    }
  }

  const existingAlici = Number(draftFields["Alıcı Evrim No"]);
  if (gonderenNo != null && !(Number.isFinite(existingAlici) && existingAlici > 0) && buyer?.name) {
    const alici = matchEvrimAliciForMusteri(gonderenNo, buyer.name, buyer.address);
    if (alici.status === "matched") {
      draftFields["Alıcı Evrim No"] = String(alici.row.aliciNo);
      normalized = {
        ...normalized,
        parties: {
          ...normalized.parties,
          buyer: {
            ...buyer,
            name: alici.row.aliciUnvan || buyer.name,
            address: alici.row.adres || buyer.address,
            country: alici.row.ulke || buyer.country,
          },
        },
      };
      changed = true;
    }
  }

  if (changed) {
    evrimHeader.draftFields = draftFields;
    normalized = { ...normalized, evrimHeader };
  }
  return { normalized, changed };
}

/** Kalem imalatçı no → Evrim unvan (sync tablo). FE async lookup flash’ını keser. */
function withManufacturerNames(normalized: NormalizedDeclaration): NormalizedDeclaration {
  const lines = normalized.goodsLines;
  if (!Array.isArray(lines) || lines.length === 0) return normalized;
  let changed = false;
  const next = lines.map((line) => {
    if (line.manufacturerNo == null) return line;
    if (String(line.manufacturerName ?? "").trim()) return line;
    const unvan = getEvrimFirmaByNo(line.manufacturerNo)?.unvan?.trim();
    if (!unvan) return line;
    changed = true;
    return { ...line, manufacturerName: unvan };
  });
  return changed ? { ...normalized, goodsLines: next } : normalized;
}

export async function getDeclaration(companyId: mongoose.Types.ObjectId, id: string): Promise<DeclarationDto> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz beyanname id.");
  const d = await DeclarationModel.findOne({ _id: id, companyId }).lean();
  if (!d) throw new HttpError(404, "Beyanname bulunamadı.");

  let normalized = d.normalizedData as NormalizedDeclaration | undefined;
  if (normalized) {
    let changed = false;
    const withNotes = await hydrateInvoiceNotesIfMissing(
      companyId,
      d._id as mongoose.Types.ObjectId,
      normalized
    );
    normalized = withNotes.normalized;
    changed = changed || withNotes.changed;

    const withParties = hydrateEvrimPartyDraftFields(normalized);
    normalized = withParties.normalized;
    changed = changed || withParties.changed;

    if (changed) {
      await DeclarationModel.updateOne(
        { _id: d._id, companyId },
        { $set: { normalizedData: normalized } }
      );
    }

    // Unvan yalnız response’ta — DB’ye yazılmaz (Evrim tablosu kaynak).
    normalized = withManufacturerNames(normalized);
  }

  const row = normalized ? { ...d, normalizedData: normalized } : d;
  const missing = await missingDocumentsByDeclaration(companyId, [row]);
  return withMissingDocuments(toDeclarationDto(row as unknown as DeclarationDoc), missing.get(String(d._id)));
}

export async function patchDeclaration(
  companyId: mongoose.Types.ObjectId,
  id: string,
  body: PatchDeclarationInput
): Promise<DeclarationDto> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz beyanname id.");

  const existing = await DeclarationModel.findOne({ _id: id, companyId });
  if (!existing) throw new HttpError(404, "Beyanname bulunamadı.");

  if (body.status !== undefined) {
    throw new HttpError(400, "Durum bu uçtan değiştirilemez. İlgili iş akışı adımını kullanın.");
  }

  if (body.normalizedData !== undefined) {
    existing.normalizedData = body.normalizedData as DeclarationDoc["normalizedData"];
  }
  if (body.operation !== undefined) {
    const {
      fileStatus: _fileStatus,
      workflowHistory: _workflowHistory,
      holdPreviousStatus: _holdPreviousStatus,
      holdNote: _holdNote,
      isArchived: _isArchived,
      ...safeOperation
    } = body.operation;
    if (
      _fileStatus !== undefined ||
      _workflowHistory !== undefined ||
      _holdPreviousStatus !== undefined ||
      _holdNote !== undefined ||
      _isArchived !== undefined
    ) {
      throw new HttpError(400, "Dosya durumu bu uçtan değiştirilemez. İlgili iş akışı adımını kullanın.");
    }
    const current: Partial<OperationMetaDoc> = existing.operation
      ? { ...existing.toObject().operation }
      : {};
    existing.operation = { ...current, ...safeOperation } as OperationMetaDoc;
    existing.markModified("operation");
  }

  if (
    body.normalizedData === undefined &&
    body.operation === undefined
  ) {
    throw new HttpError(400, "Güncellenecek alan yok.");
  }

  await existing.save();
  return toDeclarationDto(existing);
}

async function loadDocuments(companyId: mongoose.Types.ObjectId, declarationId: mongoose.Types.ObjectId) {
  return UploadedDocumentModel.find({ companyId, declarationId }).lean();
}

export async function runExtraction(companyId: mongoose.Types.ObjectId, declarationId: string) {
  if (!mongoose.isValidObjectId(declarationId)) throw new HttpError(400, "Geçersiz beyanname id.");
  const dec = await DeclarationModel.findOne({ _id: declarationId, companyId });
  if (!dec) throw new HttpError(404, "Beyanname bulunamadı.");

  const docs = await loadDocuments(companyId, dec._id);
  const types = docs.map((d) => d.type as DocumentTypeValue);
  const mandatoryErr = validateMandatoryInvoicePresent(types);
  if (mandatoryErr) throw new HttpError(400, mandatoryErr);

  for (const d of docs) {
    const full = await UploadedDocumentModel.findById(d._id);
    if (!full) continue;

    // Upload already creates an immutable ProcessingRun. Never parse/OCR the
    // physical PDF again from the declaration action; consume the latest IDP run.
    const run = await ProcessingRunModel.findOne({
      companyId,
      declarationId: dec._id,
      uploadedFileId: full._id
    }).sort({ createdAt: -1 });

    if (!run) {
      full.extractionStatus = "PENDING";
      full.parseErrors = ["IDP processing run bulunamadı; dosyayı processing kuyruğuna alın."];
    } else if (run.status === ProcessingStatus.COMPLETED) {
      full.extractedData = run.finalResult ?? run.rawExtraction ?? {};
      full.extractionStatus = "SUCCESS";
      full.parseErrors = [];
    } else if (run.status === ProcessingStatus.FAILED) {
      full.extractionStatus = "FAILED";
      full.parseErrors = [run.error?.message ?? "IDP processing başarısız."];
    } else {
      full.extractionStatus = "PENDING";
      full.parseErrors = [`IDP processing henüz tamamlanmadı (${run.status}).`];
    }
    await full.save();
  }

  return UploadedDocumentModel.find({ companyId, declarationId: dec._id }).lean();
}

export async function runNormalize(companyId: mongoose.Types.ObjectId, declarationId: string) {
  if (!mongoose.isValidObjectId(declarationId)) throw new HttpError(400, "Geçersiz beyanname id.");
  const dec = await DeclarationModel.findOne({ _id: declarationId, companyId });
  if (!dec) throw new HttpError(404, "Beyanname bulunamadı.");

  const docs = await loadDocuments(companyId, dec._id);
  const types = docs.map((d) => d.type as DocumentTypeValue);
  const mandatoryErr = validateMandatoryInvoicePresent(types);
  if (mandatoryErr) throw new HttpError(400, mandatoryErr);

  const sources: ExtractedSource[] = [];
  for (const d of docs) {
    if (d.extractionStatus !== "SUCCESS" || !d.extractedData) continue;
    sources.push({
      type: d.type as ExtractedSource["type"],
      data: d.extractedData as Record<string, unknown>
    });
  }

  const opType = dec.operation?.operationType;
  const isIthalat = isIthalatOperationType(opType);
  let buildOpts: Parameters<typeof buildNormalizedDeclaration>[1];
  if (isIthalat && dec.operation?.customerId && dec.operation.gondericiNo != null) {
    const ithalatRules = await listIthalatDeclarationFieldRules(
      companyId,
      String(dec.operation.customerId),
      Number(dec.operation.gondericiNo)
    );
    const pathPriorities = buildIthalatPathPriorities(ithalatRules);
    if (Object.keys(pathPriorities).length > 0) {
      buildOpts = {
        pathPriorities,
        goodsLinePriority: buildIthalatGoodsLinePriority(pathPriorities),
      };
    }
  }
  const { normalized, sourceTrace } = buildNormalizedDeclaration(sources, buildOpts);

  // Foundation 5.4: invoice goods lines are promoted from the canonical generic
  // candidate path. Legacy extractedData remains available for non-migrated
  // header/document fields, but it is no longer authoritative for invoice rows.
  const invoiceDocs = docs.filter(d => d.type === "INVOICE");
  let genericGoodsPromoted = false;
  for (const invoiceDoc of invoiceDocs) {
    const run = await ProcessingRunModel.findOne({
      companyId,
      declarationId: dec._id,
      uploadedFileId: invoiceDoc._id,
      status: ProcessingStatus.COMPLETED
    }).sort({ createdAt: -1 }).lean();
    if (!run) continue;

    const segments = (run.candidates as any)?.segments;
    const audit = Array.isArray(segments)
      ? segments.map((segment: any) => segment?.data?.genericCandidateAudit as GenericInvoiceCandidateAudit | undefined).find(Boolean)
      : undefined;
    if (!audit) continue;

    // Foundation 5.5A.4: old completed runs predate persisted origin candidates.
    // Derive them from persisted canonical + generic goods evidence without OCR/reparse.
    const segmentId = String((segments?.[0] as any)?.segmentId ?? "invoice");
    const originFields = audit.originCandidates ?? discoverInvoiceOriginFieldCandidates(
      run.canonicalDocument as any,
      segmentId,
      audit.candidates
    );
    // 1.8.13: header/party and shipment metadata are deterministic canonical-document
    // evidence just like commercial terms. Re-derive them during normalization so
    // completed runs do not stay pinned to an older/missing persisted envelope after
    // parser improvements. This is OCR/LLM-free and remains evidence-bounded.
    const shipmentFields = discoverInvoiceShipmentFieldCandidates(
      run.canonicalDocument as any,
      segmentId
    );
    const headerPartyFields = discoverInvoiceHeaderPartyFieldCandidates(
      run.canonicalDocument as any,
      segmentId
    );
    // 1.8.12.3: commercial terms are deterministic canonical-document evidence.
    // Re-derive them on normalization instead of trusting a persisted audit from
    // an older processing run. This is intentionally different from the other
    // compatibility fallbacks above: stale completed runs may already contain
    // commercialTermsCandidates produced by an older parser (for example a
    // detached local-currency equivalent selected as the invoice total, or a
    // decimal-damaged exchange rate). Using `persisted ?? discover(...)` made
    // parser fixes invisible to "Tekrar Yaz" because the old persisted envelope
    // always won. Re-discovery is OCR/LLM-free and uses the already persisted
    // canonical document, so existing uploads receive the current deterministic
    // interpretation without reprocessing the invoice.
    const commercialTermsFields = discoverInvoiceCommercialTermsFieldCandidates(
      run.canonicalDocument as any,
      segmentId
    );
    const effectiveAuditForReview: GenericInvoiceCandidateAudit = {
      ...audit,
      originCandidates: originFields,
      shipmentCandidates: shipmentFields,
      headerPartyCandidates: headerPartyFields,
      commercialTermsCandidates: commercialTermsFields,
      candidates: {
        ...audit.candidates,
        fields: {
          ...audit.candidates.fields,
          ...originFields.fields,
          ...shipmentFields.fields,
          ...headerPartyFields.fields,
          ...commercialTermsFields.fields
        }
      }
    };

    const issues = buildHumanReviewIssues({ ...run, candidates: {
      ...(run.candidates as any),
      segments: (segments as any[]).map((segment: any) =>
        segment?.data?.genericCandidateAudit === audit
          ? { ...segment, data: { ...segment.data, genericCandidateAudit: effectiveAuditForReview } }
          : segment
      )
    }});
    const decisions = await HumanReviewDecisionModel.find({ companyId, processingRunId: run._id }).sort({ createdAt: 1 }).lean();
    const decidedIssueIds = new Set(decisions.map(decision => decision.issueId));
    const pendingIssues = issues.filter(issue => !decidedIssueIds.has(issue.issueId));
    if (pendingIssues.length) {
      throw new HttpError(409, `IDP human review tamamlanmadan normalize edilemez (${pendingIssues.length} bekleyen issue).`);
    }
    if (!audit.migration.promotable && issues.length === 0) {
      throw new HttpError(409, `Generic invoice sonucu promotion için hazır değil: ${audit.migration.promotion.reasons.join(", ") || "REVIEW_REQUIRED"}.`);
    }

    try {
      // Foundation 5.5A: package/shipment metadata is canonical evidence too.
      // Older completed runs predate these candidates; derive only the missing
      // document-level fields from the persisted canonical document so OCR and
      // extraction never need to run again. Future runs already persist them.
      const effectiveAudit: GenericInvoiceCandidateAudit = effectiveAuditForReview;
      const headerParty = buildEffectiveInvoiceHeaderParty(effectiveAudit, decisions);
      normalized.header = { ...normalized.header, ...headerParty.data.header };
      normalized.parties = { ...normalized.parties, ...headerParty.data.parties };
      for (const [field, trace] of Object.entries(headerParty.trace)) {
        (sourceTrace as Record<string, any>)[field] = { ...trace, processingRunId: String(run._id), uploadedFileId: String(invoiceDoc._id) };
      }

      const commercialTerms = buildEffectiveInvoiceCommercialTerms(effectiveAudit, decisions);
      normalized.header = { ...normalized.header, ...commercialTerms.data.header };
      normalized.trade = { ...normalized.trade, ...commercialTerms.data.trade };
      normalized.transport = { ...normalized.transport, ...commercialTerms.data.transport };
      normalized.finance = { ...(normalized.finance ?? {}), ...commercialTerms.data.finance };
      for (const [field, trace] of Object.entries(commercialTerms.trace)) {
        (sourceTrace as Record<string, any>)[field] = { ...trace, processingRunId: String(run._id), uploadedFileId: String(invoiceDoc._id) };
      }

      const shipment = buildEffectiveInvoiceShipmentInfo(effectiveAudit, decisions);
      normalized.packageInfo = { ...normalized.packageInfo, ...shipment.packageInfo };
      for (const [field, trace] of Object.entries(shipment.trace)) {
        (sourceTrace as Record<string, any>)[field] = { ...trace, processingRunId: String(run._id), uploadedFileId: String(invoiceDoc._id) };
      }

      const effective = buildEffectiveInvoiceGoodsLines(effectiveAudit, decisions);
      const xmlOwnsGoods = sources.some((source) =>
        source.type === "E_INVOICE_XML"
        && Array.isArray((source.data as { goodsLines?: unknown } | undefined)?.goodsLines)
        && ((source.data as { goodsLines: unknown[] }).goodsLines.length > 0)
      );
      // PDF + e-Fatura XML: satır yapısı XML'de kalır; PDF yalnızca eksik alanları doldurur.
      if (xmlOwnsGoods && normalized.goodsLines.length > 0) {
        for (let i = 0; i < normalized.goodsLines.length; i++) {
          const pdfLine = effective.goodsLines[i];
          if (!pdfLine) continue;
          const before = { ...normalized.goodsLines[i]! };
          fillMissingGoodsLineFields(normalized.goodsLines[i]!, pdfLine);
          for (const [field, trace] of Object.entries(effective.trace)) {
            const match = /^goodsLines\.(\d+)\.(.+)$/.exec(field);
            if (!match || Number(match[1]) !== i) continue;
            const key = match[2] as keyof typeof before;
            const wasEmpty = before[key] === undefined || before[key] === null || before[key] === "";
            if (!wasEmpty) continue;
            (sourceTrace as Record<string, any>)[`goodsLines.${i}.${match[2]}`] = {
              ...trace,
              processingRunId: String(run._id),
              uploadedFileId: String(invoiceDoc._id)
            };
          }
        }
        genericGoodsPromoted = true;
      } else {
        if (!genericGoodsPromoted) {
          normalized.goodsLines = [];
          genericGoodsPromoted = true;
        }
        const rowOffset = normalized.goodsLines.length;
        normalized.goodsLines.push(...effective.goodsLines.map((line, index) => ({ ...line, lineNo: rowOffset + index + 1 })));
        for (const [field, trace] of Object.entries(effective.trace)) {
          const match = /^goodsLines\.(\d+)\.(.+)$/.exec(field);
          const targetField = match ? `goodsLines.${rowOffset + Number(match[1])}.${match[2]}` : field;
          (sourceTrace as Record<string, any>)[targetField] = {
            ...trace,
            processingRunId: String(run._id),
            uploadedFileId: String(invoiceDoc._id)
          };
        }
      }
    } catch (error) {
      throw new HttpError(409, error instanceof Error ? error.message : "Generic invoice normalization tamamlanamadı.");
    }
  }

  if (genericGoodsPromoted) {
    (sourceTrace as Record<string, any>)["goodsLines"] = {
      value: normalized.goodsLines,
      source: "IDP_GENERIC",
      provenance: "CANONICAL_CANDIDATES_WITH_HUMAN_REVIEW_OVERLAY"
    };
  }

  // Foundation 8.6: legacy normalization may rebuild non-F6 concerns, but it
  // cannot overwrite document-owned paths already promoted by Foundation 6.
  const writeBoundary = preserveFoundation6ResolvedPaths({
    currentNormalizedData: dec.toObject().normalizedData,
    currentSourceTrace: dec.toObject().sourceTrace,
    rebuiltNormalizedData: normalized,
    rebuiltSourceTrace: sourceTrace
  });

  dec.normalizedData = writeBoundary.normalizedData as DeclarationDoc["normalizedData"];
  dec.sourceTrace = writeBoundary.sourceTrace;
  dec.status = DeclarationStatus.READY;
  await dec.save();
  return dec.toObject();
}

export async function runValidate(companyId: mongoose.Types.ObjectId, declarationId: string) {
  const dec = await DeclarationModel.findOne({ _id: declarationId, companyId });
  if (!dec) throw new HttpError(404, "Beyanname bulunamadı.");
  const data = toPlainNormalized(dec);
  const result = validateNormalizedDeclaration(data);
  return result;
}

export async function runGenerateXml(companyId: mongoose.Types.ObjectId, declarationId: string) {
  const dec = await DeclarationModel.findOne({ _id: declarationId, companyId });
  if (!dec) throw new HttpError(404, "Beyanname bulunamadı.");

  const validation = validateNormalizedDeclaration(toPlainNormalized(dec));
  if (!validation.ok) {
    dec.status = DeclarationStatus.ERROR;
    await dec.save();
    throw new HttpError(400, validation.errors.join(" "));
  }

  const dir = path.join(env.uploadDir, "xml", String(dec._id));
  await fs.mkdir(dir, { recursive: true });
  const fileName = `beyanname-${Date.now()}.xml`;
  const fullPath = path.join(dir, fileName);
  const xml = generateEvrimXmlDraft(toPlainNormalized(dec));
  await fs.writeFile(fullPath, xml, "utf8");

  dec.generatedXmlPath = fullPath;
  dec.status = DeclarationStatus.XML_GENERATED;
  await dec.save();
  return { path: fullPath, declaration: dec.toObject() };
}

type LeanDeclarationRow = {
  generatedXmlPath?: string;
};

export async function getGeneratedXmlPath(companyId: mongoose.Types.ObjectId, declarationId: string) {
  const dec = (await DeclarationModel.findOne({ _id: declarationId, companyId })
    .lean()
    .exec()) as LeanDeclarationRow | null;
  if (!dec) throw new HttpError(404, "Beyanname bulunamadı.");
  if (!dec.generatedXmlPath) throw new HttpError(404, "Henüz XML üretilmedi.");
  return dec.generatedXmlPath;
}
