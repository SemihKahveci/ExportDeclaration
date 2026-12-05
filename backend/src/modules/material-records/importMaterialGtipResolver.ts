/**
 * İthalat: faturadaki material/article (productCode) → müşteri onaylı MaterialRecord.gtipNo.
 * Belgede açık hsCode varsa ezmez; yalnızca boş hsCode doldurur.
 */
import mongoose from "mongoose";
import { DeclarationModel } from "../declarations/declaration.model.js";
import { normalizeGtipCode } from "../declarations/customerGtip.service.js";
import { MaterialRecordModel } from "./materialRecord.model.js";

export type ImportMaterialGtipLine = {
  productCode?: string | null;
  hsCode?: string | null;
  description?: string | null;
  [key: string]: unknown;
};

export type ImportMaterialGtipRecord = {
  _id?: unknown;
  materialNo?: string | null;
  gtipNo?: string | null;
  status?: string | null;
  transactionTypes?: string[] | null;
};

export type ImportMaterialGtipFillHit = {
  lineIndex: number;
  productCode: string;
  gtipNo: string;
  materialRecordId: string | null;
};

export type ImportMaterialGtipFillResult = {
  lines: ImportMaterialGtipLine[];
  filled: ImportMaterialGtipFillHit[];
  skippedAmbiguous: Array<{ lineIndex: number; productCode: string; gtipNos: string[] }>;
  skippedMismatch: Array<{ lineIndex: number; productCode: string; invoiceGtip: string; catalogGtip: string }>;
  skippedNoMatch: Array<{ lineIndex: number; productCode: string }>;
};

function folded(value: unknown): string {
  return String(value ?? "").trim().toLocaleLowerCase("tr-TR");
}

function materialLookupKeys(productCode: unknown): string[] {
  const raw = folded(productCode);
  if (!raw) return [];
  const stripped = raw.replace(/^0+/, "") || raw;
  return [...new Set([raw, stripped])];
}

function allowsIthalat(record: ImportMaterialGtipRecord): boolean {
  const types = Array.isArray(record.transactionTypes) ? record.transactionTypes : [];
  if (types.length === 0) return true;
  return types.some((type) => String(type).trim().toLowerCase() === "ithalat");
}

function isVerified(record: ImportMaterialGtipRecord): boolean {
  return String(record.status ?? "").trim().toLowerCase() === "verified";
}

export function isIthalatOperationType(operationType: string | null | undefined): boolean {
  const raw = String(operationType ?? "").trim().toLowerCase();
  return raw === "ithalat" || raw === "import";
}

/**
 * Pure fill: productCode → verified ithalat MaterialRecord.gtipNo into empty hsCode.
 */
export function applyVerifiedMaterialGtipFill(params: {
  operationType: string | null | undefined;
  lines: ImportMaterialGtipLine[];
  records: ImportMaterialGtipRecord[];
}): ImportMaterialGtipFillResult {
  const lines = params.lines.map((line) => ({ ...line }));
  const filled: ImportMaterialGtipFillHit[] = [];
  const skippedAmbiguous: ImportMaterialGtipFillResult["skippedAmbiguous"] = [];
  const skippedMismatch: ImportMaterialGtipFillResult["skippedMismatch"] = [];
  const skippedNoMatch: ImportMaterialGtipFillResult["skippedNoMatch"] = [];

  if (!isIthalatOperationType(params.operationType)) {
    return { lines, filled, skippedAmbiguous, skippedMismatch, skippedNoMatch };
  }

  const byMaterial = new Map<string, ImportMaterialGtipRecord[]>();
  for (const record of params.records) {
    if (!isVerified(record) || !allowsIthalat(record)) continue;
    const gtip = String(record.gtipNo ?? "").trim();
    if (normalizeGtipCode(gtip).length < 4) continue;
    for (const key of materialLookupKeys(record.materialNo)) {
      const bucket = byMaterial.get(key) ?? [];
      bucket.push(record);
      byMaterial.set(key, bucket);
    }
  }

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex]!;
    const productCode = String(line.productCode ?? "").trim();
    if (!productCode) continue;

    const matches: ImportMaterialGtipRecord[] = [];
    const seen = new Set<string>();
    for (const key of materialLookupKeys(productCode)) {
      for (const record of byMaterial.get(key) ?? []) {
        const id = String(record._id ?? `${folded(record.materialNo)}:${normalizeGtipCode(record.gtipNo)}`);
        if (seen.has(id)) continue;
        seen.add(id);
        matches.push(record);
      }
    }
    if (matches.length === 0) {
      skippedNoMatch.push({ lineIndex, productCode });
      continue;
    }

    const uniqueGtips = [...new Set(matches.map((record) => normalizeGtipCode(record.gtipNo)))];
    if (uniqueGtips.length > 1) {
      skippedAmbiguous.push({
        lineIndex,
        productCode,
        gtipNos: matches.map((record) => String(record.gtipNo ?? "").trim()),
      });
      continue;
    }

    const chosen = matches[0]!;
    const catalogGtip = String(chosen.gtipNo ?? "").trim();
    const invoiceGtip = String(line.hsCode ?? "").trim();
    if (invoiceGtip && normalizeGtipCode(invoiceGtip).length >= 4) {
      if (normalizeGtipCode(invoiceGtip) !== normalizeGtipCode(catalogGtip)) {
        skippedMismatch.push({
          lineIndex,
          productCode,
          invoiceGtip,
          catalogGtip,
        });
      }
      continue;
    }

    line.hsCode = catalogGtip;
    filled.push({
      lineIndex,
      productCode,
      gtipNo: catalogGtip,
      materialRecordId: chosen._id != null ? String(chosen._id) : null,
    });
  }

  return { lines, filled, skippedAmbiguous, skippedMismatch, skippedNoMatch };
}

export async function fillImportMaterialGtipOnDeclaration(params: {
  companyId: mongoose.Types.ObjectId | string;
  declarationId: mongoose.Types.ObjectId | string;
}): Promise<ImportMaterialGtipFillResult | null> {
  const companyId = new mongoose.Types.ObjectId(String(params.companyId));
  const declarationId = new mongoose.Types.ObjectId(String(params.declarationId));
  const declaration = await DeclarationModel.findOne({ _id: declarationId, companyId });
  if (!declaration) return null;

  const operationType = declaration.operation?.operationType;
  if (!isIthalatOperationType(operationType)) return null;

  const customerId = String(declaration.operation?.customerId ?? "").trim();
  if (!customerId) return null;

  const normalized = (declaration.normalizedData ?? {}) as {
    goodsLines?: ImportMaterialGtipLine[];
  };
  const goodsLines = Array.isArray(normalized.goodsLines) ? normalized.goodsLines : [];
  if (goodsLines.length === 0) {
    return {
      lines: [],
      filled: [],
      skippedAmbiguous: [],
      skippedMismatch: [],
      skippedNoMatch: [],
    };
  }

  const records = await MaterialRecordModel.find({ companyId, customerId })
    .select({ materialNo: 1, gtipNo: 1, status: 1, transactionTypes: 1 })
    .lean<ImportMaterialGtipRecord[]>();

  const result = applyVerifiedMaterialGtipFill({
    operationType,
    lines: goodsLines,
    records,
  });

  if (result.filled.length === 0) return result;

  normalized.goodsLines = result.lines;
  declaration.normalizedData = normalized as typeof declaration.normalizedData;

  const sourceTrace = {
    ...((declaration.sourceTrace ?? {}) as Record<string, unknown>),
  };
  for (const hit of result.filled) {
    sourceTrace[`goodsLines.${hit.lineIndex}.hsCode`] = {
      value: hit.gtipNo,
      source: "MATERIAL_RECORD",
      provenance: "IMPORT_MATERIAL_GTIP_FILL",
      materialRecordId: hit.materialRecordId,
      productCode: hit.productCode,
    };
  }
  declaration.sourceTrace = sourceTrace as typeof declaration.sourceTrace;
  declaration.markModified("normalizedData");
  declaration.markModified("sourceTrace");
  await declaration.save();

  console.log(JSON.stringify({
    event: "idp.import.material_gtip.filled",
    declarationId: String(declarationId),
    filled: result.filled.length,
    skippedAmbiguous: result.skippedAmbiguous.length,
    skippedMismatch: result.skippedMismatch.length,
    skippedNoMatch: result.skippedNoMatch.length,
  }));

  return result;
}
