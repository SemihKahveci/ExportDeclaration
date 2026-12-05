import mongoose from "mongoose";
import { HttpError } from "../../common/middlewares/errorHandler.js";
import { DeclarationModel } from "../declarations/declaration.model.js";
import { buildEvrimExcel } from "../evrim-excel/evrimExcelAdapter.service.js";
import { buildDeclarationWorkbook } from "../evrim-excel/declarationWorkbook.js";
import type { EvrimExcelAdapterOptions } from "../evrim-excel/evrimExcelAdapter.types.js";
import { buildExportDeclarationContract } from "../export-contract/exportDeclarationContract.service.js";
import type { ExportContractIssue, ExportDeclarationSupplements } from "../export-contract/exportDeclarationContract.types.js";
import type { NormalizedDeclaration } from "../normalization/normalizedDeclaration.types.js";
import { buildUnsignedUblIhracat } from "../ubl-ihracat/ublIhracatAdapter.service.js";
import type { UblIhracatAdapterOptions, UblIhracatIssue } from "../ubl-ihracat/ublIhracatAdapter.types.js";
import { overlayHumanSupplements, resolveCustomsMasterData } from "../customs-master-data/customsMasterData.service.js";
import { resolvePersistentCustomsSupplements } from "../customs-supplements/customsSupplement.service.js";
import { recordExportAudit } from "../export-audit/exportAudit.service.js";
import { resolveKapAmbalajForExport } from "../ihracat-excel-ayar/ihracatExcelAyar.service.js";
import { lookupEvrimFirmaNoByVkn } from "../export-code-tables/evrimVeriTables.js";
import { isIthalatOperationType } from "../material-records/importMaterialGtipResolver.js";

export interface EvrimExcelExportInput {
  supplements?: ExportDeclarationSupplements;
  lineOverrides?: EvrimExcelAdapterOptions["lineOverrides"];
}

export type EvrimExcelExportResult =
  | { ready: false; issues: ExportContractIssue[] }
  | { ready: true; buffer: Buffer; filename: string; rowCount: number };

function safeFilenamePart(value: string | undefined): string {
  const cleaned = (value ?? "beyanname").trim().replace(/[^a-zA-Z0-9._-]+/g, "-");
  return cleaned || "beyanname";
}

/**
 * Foundation 5.5D — production export boundary.
 * Tenant-scoped declaration -> format-neutral contract -> readiness gate -> Evrim XLSX.
 * No partial workbook is emitted when the contract is not ready.
 */
export async function exportDeclarationAsEvrimExcel(
  companyId: mongoose.Types.ObjectId,
  declarationId: string,
  input: EvrimExcelExportInput = {},
): Promise<EvrimExcelExportResult> {
  if (!mongoose.isValidObjectId(declarationId)) throw new HttpError(400, "Geçersiz beyanname id.");

  const declaration = await DeclarationModel.findOne({ _id: declarationId, companyId });
  if (!declaration) throw new HttpError(404, "Beyanname bulunamadı.");
  if (!declaration.normalizedData) throw new HttpError(409, "Beyanname henüz normalize edilmemiş.");

  const normalized = declaration.normalizedData as NormalizedDeclaration;
  const master = await resolveCustomsMasterData(companyId, declaration.operation?.customerId, normalized);
  const persistentHuman = await resolvePersistentCustomsSupplements(companyId, declarationId);
  const masterWithPersistentHuman = overlayHumanSupplements(master.supplements, persistentHuman);
  const supplements = overlayHumanSupplements(masterWithPersistentHuman, input.supplements ?? {});
  const contract = buildExportDeclarationContract(normalized, supplements);

  if (!contract.readiness.ready) {
    return { ready: false, issues: contract.readiness.issues };
  }

  const excel = buildEvrimExcel(contract, { lineOverrides: input.lineOverrides });
  const invoiceNo = safeFilenamePart(contract.invoice.invoiceNo);

  const filename = `${invoiceNo}-evrim.xlsx`;
  await recordExportAudit({
    companyId, declarationId, format: "EVRIM_EXCEL",
    normalizedSnapshot: normalized,
    masterDataSnapshot: master.supplements,
    persistentHumanSnapshot: persistentHuman,
    requestHumanSnapshot: input.supplements ?? {},
    effectiveSupplementsSnapshot: supplements,
    contractSnapshot: contract,
    masterDataTraceSnapshot: master.trace,
    output: { filename, rowCount: excel.rowCount, buffer: excel.buffer },
  });
  return { ready: true, buffer: excel.buffer, filename, rowCount: excel.rowCount };
}

export async function exportDeclarationWorkbook(
  companyId: mongoose.Types.ObjectId,
  declarationId: string,
): Promise<EvrimExcelExportResult> {
  if (!mongoose.isValidObjectId(declarationId)) throw new HttpError(400, "Geçersiz beyanname id.");

  const declaration = await DeclarationModel.findOne({ _id: declarationId, companyId });
  if (!declaration) throw new HttpError(404, "Beyanname bulunamadı.");
  if (isIthalatOperationType(declaration.operation?.operationType)) {
    throw new HttpError(409, "İthalat dosyası için ihracat Excel kullanılamaz; ithalat-declaration-excel rotasını kullanın.");
  }
  if (!declaration.normalizedData) throw new HttpError(409, "Beyanname henüz normalize edilmemiş.");

  const normalized = declaration.normalizedData as NormalizedDeclaration;
  const master = await resolveCustomsMasterData(companyId, declaration.operation?.customerId, normalized);
  const persistentHuman = await resolvePersistentCustomsSupplements(companyId, declarationId);
  const supplements = overlayHumanSupplements(master.supplements, persistentHuman);
  const contract = buildExportDeclarationContract(normalized, supplements);
  if ((normalized.goodsLines ?? []).length === 0) {
    return { ready: false, issues: contract.readiness.issues };
  }

  // Yazımda seçilen Evrim ID > VKN lookup (müşteriye özel K/W kuralı buna bağlanır).
  const draftFields = (normalized.evrimHeader as { draftFields?: Record<string, unknown> } | undefined)?.draftFields;
  const draftGonderen = Number(draftFields?.["Gönderici Evrim No"]);
  const senderEvrimId =
    Number.isFinite(draftGonderen) && draftGonderen > 0
      ? draftGonderen
      : lookupEvrimFirmaNoByVkn(
          normalized.parties?.seller?.taxNo,
          normalized.parties?.seller?.name
        );
  // Yazım formu transport.mode (Karayolu) veya dosya operation (karayolu) — resolve normalize eder.
  const kapAmbalaj = await resolveKapAmbalajForExport({
    companyId,
    gonderenNo: senderEvrimId,
    tasimaSekli: normalized.transport?.mode ?? declaration.operation?.transportMode,
  });
  const workbook = buildDeclarationWorkbook(normalized, contract, {
    senderEvrimId,
    senderTaxNo: normalized.parties?.seller?.taxNo,
    senderNameHint: normalized.parties?.seller?.name,
    kapKaynak: kapAmbalaj.kapKaynak,
    kapSabit: kapAmbalaj.kapSabit,
    ambalaj: kapAmbalaj.ambalaj,
  });
  const refName = safeFilenamePart(declaration.operation?.ref || contract.invoice.invoiceNo);
  const filename = `${refName}_evrim.xlsx`;
  await recordExportAudit({
    companyId, declarationId, format: "EVRIM_EXCEL",
    normalizedSnapshot: normalized,
    masterDataSnapshot: master.supplements,
    persistentHumanSnapshot: persistentHuman,
    requestHumanSnapshot: {},
    effectiveSupplementsSnapshot: supplements,
    contractSnapshot: contract,
    masterDataTraceSnapshot: master.trace,
    output: { filename, rowCount: workbook.rowCount, buffer: workbook.buffer },
  });
  return { ready: true, buffer: workbook.buffer, filename, rowCount: workbook.rowCount };
}


export interface UblIhracatExportInput {
  supplements?: ExportDeclarationSupplements;
  uuid: string;
  invoiceTypeCode?: UblIhracatAdapterOptions["invoiceTypeCode"];
  issueTime?: UblIhracatAdapterOptions["issueTime"];
  transportModeCode?: UblIhracatAdapterOptions["transportModeCode"];
}

export type UblIhracatExportResult =
  | { ready: false; issues: UblIhracatIssue[] }
  | { ready: true; buffer: Buffer; filename: string; lineCount: number; profileId: "IHRACAT"; signed: false };

/**
 * Foundation 5.5E.2 — production unsigned UBL-TR IHRACAT export boundary.
 * Tenant-scoped declaration -> format-neutral contract -> UBL readiness gate -> XML.
 * UUID is explicit input and is never copied from another invoice.
 */
export async function exportDeclarationAsUnsignedUblIhracat(
  companyId: mongoose.Types.ObjectId,
  declarationId: string,
  input: UblIhracatExportInput,
): Promise<UblIhracatExportResult> {
  if (!mongoose.isValidObjectId(declarationId)) throw new HttpError(400, "Geçersiz beyanname id.");
  if (!input || typeof input.uuid !== "string" || !input.uuid.trim()) {
    throw new HttpError(400, "UBL ihracat için uuid zorunludur.");
  }

  const declaration = await DeclarationModel.findOne({ _id: declarationId, companyId });
  if (!declaration) throw new HttpError(404, "Beyanname bulunamadı.");
  if (!declaration.normalizedData) throw new HttpError(409, "Beyanname henüz normalize edilmemiş.");

  const normalized = declaration.normalizedData as NormalizedDeclaration;
  const master = await resolveCustomsMasterData(companyId, declaration.operation?.customerId, normalized);
  const persistentHuman = await resolvePersistentCustomsSupplements(companyId, declarationId);
  const masterWithPersistentHuman = overlayHumanSupplements(master.supplements, persistentHuman);
  const supplements = overlayHumanSupplements(masterWithPersistentHuman, input.supplements ?? {});
  const contract = buildExportDeclarationContract(normalized, supplements);

  if (!contract.readiness.ready) {
    return { ready: false, issues: contract.readiness.issues };
  }

  const ubl = buildUnsignedUblIhracat(contract, {
    uuid: input.uuid,
    invoiceTypeCode: input.invoiceTypeCode,
    issueTime: input.issueTime,
    transportModeCode: input.transportModeCode,
  });

  if (!ubl.ready) {
    return { ready: false, issues: ubl.issues };
  }

  const invoiceNo = safeFilenamePart(contract.invoice.invoiceNo);
  const buffer = Buffer.from(ubl.xml, "utf8");
  const filename = `${invoiceNo}-ubl-ihracat.xml`;
  await recordExportAudit({
    companyId, declarationId, format: "UBL_IHRACAT",
    normalizedSnapshot: normalized,
    masterDataSnapshot: master.supplements,
    persistentHumanSnapshot: persistentHuman,
    requestHumanSnapshot: input.supplements ?? {},
    effectiveSupplementsSnapshot: supplements,
    contractSnapshot: contract,
    masterDataTraceSnapshot: master.trace,
    output: { filename, lineCount: ubl.lineCount, buffer },
  });
  return { ready: true, buffer, filename, lineCount: ubl.lineCount, profileId: ubl.profileId, signed: ubl.signed };
}
