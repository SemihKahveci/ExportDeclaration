/**
 * İthalat lane belge rolleri — ClassifiedDocumentType → pipeline rolü.
 * DocumentType enum’una yeni değer eklemeden ATR / ticari fatura ayrımı.
 */
import {
  ClassifiedDocumentType,
  type ClassifiedDocumentTypeValue,
} from "./segmentClassification.types.js";

export const ImportLaneDocumentRole = {
  ATR: "ATR",
  COMMERCIAL_INVOICE: "COMMERCIAL_INVOICE",
  SUPPORTING: "SUPPORTING",
  UNKNOWN: "UNKNOWN",
} as const;

export type ImportLaneDocumentRoleValue =
  (typeof ImportLaneDocumentRole)[keyof typeof ImportLaneDocumentRole];

export function importLaneDocumentRole(
  documentType: ClassifiedDocumentTypeValue
): ImportLaneDocumentRoleValue {
  switch (documentType) {
    case ClassifiedDocumentType.ATR:
      return ImportLaneDocumentRole.ATR;
    case ClassifiedDocumentType.INVOICE:
      return ImportLaneDocumentRole.COMMERCIAL_INVOICE;
    case ClassifiedDocumentType.UNKNOWN:
      return ImportLaneDocumentRole.UNKNOWN;
    default:
      return ImportLaneDocumentRole.SUPPORTING;
  }
}

export function summarizeImportLaneRoles(
  classifications: Array<{ segmentId: string; documentType: ClassifiedDocumentTypeValue }>
): Array<{ segmentId: string; documentType: ClassifiedDocumentTypeValue; role: ImportLaneDocumentRoleValue }> {
  return classifications.map((row) => ({
    segmentId: row.segmentId,
    documentType: row.documentType,
    role: importLaneDocumentRole(row.documentType),
  }));
}
