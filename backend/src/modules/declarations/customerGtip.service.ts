import mongoose from "mongoose";
import { HttpError } from "../../common/middlewares/errorHandler.js";
import { MaterialRecordModel } from "../material-records/materialRecord.model.js";
import type { OperationMetaDoc } from "./declaration.model.js";
import { releaseHold } from "./operationStatus.js";

export const GTIP_MISSING_MESSAGE =
  "Fatura GTİP’i müşterinin onaylı malzeme kaydında yok. Kaydı ekleyip düzeltin. Dosya GTİP eksik/hatalı durumunda bekliyor.";
export const GTIP_CONFIRM_MESSAGE =
  "Fatura GTİP’i müşterinin onaylı kaydıyla tutuyor. Devam edelim mi, yoksa müşteriden mi isteyelim?";
export const GTIP_ASKED_ACTIVITY =
  "GTİP müşteri kaydıyla tutuyor; müşteriden teyit istendi. Dosya evrak bekliyor durumunda kaldı.";

export type GtipDecision = "continue" | "ask-customer";

export type GtipGoodsLine = {
  hsCode?: string;
  productCode?: string;
  description?: string;
  quantity?: number | null;
  lineTotal?: number | null;
};

export type GtipMaterialRow = {
  materialNo?: string;
  gtipNo?: string;
  status?: string;
  pendingUpdate?: { gtipNo?: string } | null;
  transactionTypes?: string[] | null;
};

/** operationType yoksa tüm kayıtlar; varsa transactionTypes içinde eşleşenler (boş dizi = tüm tipler). */
export function filterMaterialRecordsForOperationType<T extends GtipMaterialRow>(
  records: T[],
  operationType: string | null | undefined
): T[] {
  const op = String(operationType ?? "").trim().toLowerCase();
  if (!op) return records;
  const aliases = op === "import" ? ["ithalat", "import"]
    : op === "export" ? ["ihracat", "export"]
    : [op];
  return records.filter((record) => {
    const types = Array.isArray(record.transactionTypes) ? record.transactionTypes : [];
    if (types.length === 0) return true;
    return types.some((type) => aliases.includes(String(type).trim().toLowerCase()));
  });
}

type GateDeclaration = mongoose.Document & {
  companyId: mongoose.Types.ObjectId;
  normalizedData?: unknown;
  operation?: OperationMetaDoc | null;
};

/** Nokta, boşluk ve diğer ayırıcılar yok sayılır: 86.6661.6666.6666 ile 86666166666666 aynıdır. */
export function normalizeGtipCode(value: unknown): string {
  return String(value ?? "").replace(/[.\s]/g, "").replace(/\D/g, "");
}

function folded(value: unknown): string {
  return String(value ?? "").trim().toLocaleLowerCase("tr-TR");
}

function meaningfulLines(lines: GtipGoodsLine[]): GtipGoodsLine[] {
  return lines.filter((line) => Boolean(
    String(line.hsCode ?? "").trim()
    || String(line.productCode ?? "").trim()
    || String(line.description ?? "").trim()
    || line.quantity != null
    || line.lineTotal != null
  ));
}

function approvedLiveValue(record: GtipMaterialRow): boolean {
  if (record.pendingUpdate) return record.status === "pending" || record.status === "rejected";
  return record.status === "verified";
}

function lineMatchesRecord(line: GtipGoodsLine, records: GtipMaterialRow[]): boolean {
  const verified = records.filter(approvedLiveValue);
  const material = folded(line.productCode);
  if (material) {
    const byMaterial = records.filter((record) => folded(record.materialNo) === material);
    if (byMaterial.length > 0) {
      return byMaterial.some((record) => (
        approvedLiveValue(record) && normalizeGtipCode(record.gtipNo).length >= 4
      ));
    }
  }
  const hs = normalizeGtipCode(line.hsCode);
  if (hs.length < 4) return false;
  return verified.some((record) => normalizeGtipCode(record.gtipNo) === hs);
}

export function gtipMatchIsClean(lines: GtipGoodsLine[], records: GtipMaterialRow[]): boolean {
  const present = meaningfulLines(lines);
  if (present.length === 0) return false;
  return present.every((line) => lineMatchesRecord(line, records));
}

export type GtipFaultItem = {
  lineNo: number;
  materialNo: string;
  description: string;
  invoiceGtip: string;
};

export function gtipFaultItems(lines: GtipGoodsLine[], records: GtipMaterialRow[]): GtipFaultItem[] {
  return meaningfulLines(lines)
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => !lineMatchesRecord(line, records))
    .map(({ line, index }) => ({
      lineNo: index + 1,
      materialNo: String(line.productCode ?? "").trim() || "Malzeme no yok",
      description: String(line.description ?? "").trim() || "Tanım yok",
      invoiceGtip: String(line.hsCode ?? "").trim() || "GTİP yok",
    }));
}

export function gtipFaultCount(lines: GtipGoodsLine[], records: GtipMaterialRow[]): number {
  return gtipFaultItems(lines, records).length;
}

export function gtipFaultSummary(lines: GtipGoodsLine[], records: GtipMaterialRow[]): string {
  return gtipFaultItems(lines, records)
    .map((item) => `${item.materialNo} · ${item.description} · ${item.invoiceGtip}`)
    .join(", ");
}

export function gtipFaultsCsv(items: GtipFaultItem[]): string {
  const header = "Kalem No;Malzeme No;Ticari Tanım;Fatura GTİP";
  const rows = items.map((item) =>
    [item.lineNo, item.materialNo, item.description, item.invoiceGtip]
      .map((value) => `"${String(value).replace(/"/g, '""')}"`)
      .join(";")
  );
  return [header, ...rows].join("\r\n");
}

async function holdForGtip(
  declaration: GateDeclaration,
  actorUserId: mongoose.Types.ObjectId,
  activity: string,
  status: "evrak-bekleniyor" | "gtip-eksik"
): Promise<void> {
  const operation = declaration.operation;
  if (!operation) throw new HttpError(409, "Beyanname operasyon bilgisi bulunmuyor.");
  const from = operation.fileStatus;
  releaseHold(operation);
  operation.fileStatus = status;
  operation.lastActivity = activity;
  operation.returnNotice = "";
  operation.workflowHistory = operation.workflowHistory ?? [];
  operation.workflowHistory.push({
    action: "GTIP_HOLD",
    fromStatus: from,
    toStatus: status,
    actorUserId,
    override: false,
    reason: activity,
    at: new Date()
  });
  declaration.markModified("operation");
  await declaration.save();
}

export async function listDeclarationGtipFaults(
  declaration: GateDeclaration
): Promise<GtipFaultItem[]> {
  const operation = declaration.operation;
  if (!operation) throw new HttpError(409, "Beyanname operasyon bilgisi bulunmuyor.");
  const customerId = operation.customerId ?? "";
  const records = filterMaterialRecordsForOperationType(
    await MaterialRecordModel.find({ companyId: declaration.companyId, customerId })
      .select({ materialNo: 1, gtipNo: 1, status: 1, pendingUpdate: 1, transactionTypes: 1 })
      .lean<GtipMaterialRow[]>(),
    operation.operationType
  );
  const lines = (declaration.normalizedData as { goodsLines?: GtipGoodsLine[] } | undefined)?.goodsLines ?? [];
  return gtipFaultItems(lines, records);
}

export async function applyUserGtipGate(
  declaration: GateDeclaration,
  actorUserId: mongoose.Types.ObjectId,
  decision?: GtipDecision
): Promise<"continue" | "held"> {
  const operation = declaration.operation;
  if (!operation) throw new HttpError(409, "Beyanname operasyon bilgisi bulunmuyor.");
  const customerId = operation.customerId ?? "";
  const records = filterMaterialRecordsForOperationType(
    await MaterialRecordModel.find({ companyId: declaration.companyId, customerId })
      .select({ materialNo: 1, gtipNo: 1, status: 1, pendingUpdate: 1, transactionTypes: 1 })
      .lean<GtipMaterialRow[]>(),
    operation.operationType
  );
  const lines = (declaration.normalizedData as { goodsLines?: GtipGoodsLine[] } | undefined)?.goodsLines ?? [];
  if (!gtipMatchIsClean(lines, records)) {
    const faults = gtipFaultItems(lines, records);
    await holdForGtip(declaration, actorUserId, GTIP_MISSING_MESSAGE, "gtip-eksik");
    throw new HttpError(409, GTIP_MISSING_MESSAGE, "GTIP_NOT_IN_CUSTOMER_DB", { faults });
  }
  if (decision === "ask-customer") {
    await holdForGtip(declaration, actorUserId, GTIP_ASKED_ACTIVITY, "evrak-bekleniyor");
    return "held";
  }
  // GTİP onaylı kayıtla tutuyorsa ek onay penceresi açılmaz; yazıma devam edilir.
  return "continue";
}
