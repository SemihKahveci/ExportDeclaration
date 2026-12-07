import { DocumentType, type DocumentTypeValue } from "../../common/enums/documentType.js";

/**
 * İthalat Beyanname Kuralları (UI etiketleri) → normalize path.
 * Yalnız ithalat lane; ihracat sourcePriority.rules dokunulmaz.
 */
export const ITHALAT_UI_FIELD_TO_PATH: Record<string, string> = {
  "A.TR numarası": "documents.circulationDocumentNo",
  Gönderici: "parties.seller.name",
  Alıcı: "parties.buyer.name",
  "Fatura numarası": "header.invoiceNo",
  "Teslim şekli": "trade.deliveryTerm",
  "Toplam kap": "packageInfo.totalPackage",
  "Toplam kilo": "packageInfo.grossKg",
  "Net kilo": "packageInfo.netKg",
  "Mal toplamı": "header.totalAmount",
  "Navlun bedeli": "finance.freight",
  "Sigorta bedeli": "finance.insurance",
  "Fatura toplamı": "header.totalAmount",
  "Eşya numarası": "goodsLines.itemNo",
  "Malzeme numarası": "goodsLines.productCode",
  Tanım: "goodsLines.description",
  Miktar: "goodsLines.quantity",
  Birim: "goodsLines.unit",
  "Birim fiyat": "goodsLines.unitPrice",
  "Toplam fiyat": "goodsLines.lineTotal",
  Menşe: "goodsLines.origin",
  "Satır kilosu": "goodsLines.netKg",
};

/** UI kaynak etiketi → DocumentType (ithalat). */
export function mapIthalatSourceLabelToDocumentType(label: string): DocumentTypeValue | null {
  const key = String(label ?? "").trim().toLocaleLowerCase("tr-TR");
  if (!key) return null;
  const table: Record<string, DocumentTypeValue> = {
    fatura: DocumentType.INVOICE,
    invoice: DocumentType.INVOICE,
    // tr-TR: Latin "I" → "ı" (Invoice → ınvoice)
    "ınvoice": DocumentType.INVOICE,
    "e-fatura xml": DocumentType.E_INVOICE_XML,
    "çeki listesi": DocumentType.PACKING_LIST,
    "ceki listesi": DocumentType.PACKING_LIST,
    packing: DocumentType.PACKING_LIST,
    cmr: DocumentType.CMR,
    konşimento: DocumentType.BILL_OF_LADING,
    konsimento: DocumentType.BILL_OF_LADING,
    awb: DocumentType.AWB,
    booking: DocumentType.BOOKING,
    "dolaşım belgesi": DocumentType.ATR,
    "dolasim belgesi": DocumentType.ATR,
    atr: DocumentType.ATR,
    "eur.1": DocumentType.EUR1,
    eur1: DocumentType.EUR1,
    "menşe şahadetnamesi": DocumentType.CERTIFICATE_OF_ORIGIN,
    "mense sahadetnamesi": DocumentType.CERTIFICATE_OF_ORIGIN,
    "sigorta poliçesi": DocumentType.INSURANCE_POLICY,
    "sigorta policeleri": DocumentType.INSURANCE_POLICY,
    "özet beyan bilgisi": DocumentType.SUMMARY_DECLARATION,
    "ozet beyan bilgisi": DocumentType.SUMMARY_DECLARATION,
  };
  return table[key] ?? null;
}

export type IthalatFieldSourceRuleInput = {
  fieldName: string;
  primarySource?: string;
  fallbackSource?: string;
  status?: "Aktif" | "Pasif";
};

/**
 * Aktif kurallardan path → [ana, ikincil] DocumentType listesi üretir.
 * Ana doluysa önce o; ikincil varsa sonra o. Boş kurallar atlanır.
 */
export function buildIthalatPathPriorities(
  rules: IthalatFieldSourceRuleInput[]
): Record<string, DocumentTypeValue[]> {
  const out: Record<string, DocumentTypeValue[]> = {};
  for (const rule of rules) {
    if (rule.status === "Pasif") continue;
    const path = ITHALAT_UI_FIELD_TO_PATH[String(rule.fieldName ?? "").trim()];
    if (!path) continue;
    const ordered: DocumentTypeValue[] = [];
    const primary = mapIthalatSourceLabelToDocumentType(rule.primarySource ?? "");
    const fallback = mapIthalatSourceLabelToDocumentType(rule.fallbackSource ?? "");
    if (primary) ordered.push(primary);
    if (fallback && fallback !== primary) ordered.push(fallback);
    if (ordered.length === 0) continue;
    // Aynı path birden fazla UI alanından gelebilir (Mal toplamı / Fatura toplamı) — ilk dolu kazanır, sonra birleşik sıra.
    const prev = out[path] ?? [];
    const merged = [...prev];
    for (const t of ordered) {
      if (!merged.includes(t)) merged.push(t);
    }
    out[path] = merged;
  }
  return out;
}

/** goodsLines.* kurallarından satır kaynağı önceliği (ürün satırı seçimi). */
export function buildIthalatGoodsLinePriority(
  pathPriorities: Record<string, DocumentTypeValue[]>
): DocumentTypeValue[] | null {
  const ordered: DocumentTypeValue[] = [];
  for (const [path, types] of Object.entries(pathPriorities)) {
    if (!path.startsWith("goodsLines.")) continue;
    for (const t of types) {
      if (!ordered.includes(t)) ordered.push(t);
    }
  }
  return ordered.length > 0 ? ordered : null;
}
