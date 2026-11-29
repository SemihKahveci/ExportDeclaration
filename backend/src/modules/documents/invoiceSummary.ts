/** Liste API için ince fatura özeti — full extractedData dönmez. */

export type InvoiceSummary = {
  invoiceNo?: string;
  invoiceDate?: string;
  currency?: string;
  totalAmount?: number;
  deliveryTerm?: string;
  transportMode?: string;
  packageType?: string;
  totalPackage?: number;
  grossKg?: number;
  netKg?: number;
  sellerName?: string;
  sellerTaxId?: string;
  buyerName?: string;
  buyerAddress?: string;
  invoiceNotes?: string[];
  lineCount?: number;
};

const INVOICE_TYPES = new Set(["INVOICE", "E_INVOICE_XML", "EXPORT_INVOICE"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string | undefined {
  if (value == null) return undefined;
  const s = String(value).trim();
  return s || undefined;
}

function num(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function invoiceNoFromFileName(fileName?: string): string | undefined {
  if (!fileName) return undefined;
  // CLK2026000002140.pdf / ORN….xml
  const base = fileName.replace(/\.[^.]+$/, "");
  const cleaned = base.replace(/-[0-9a-f]{8}-[0-9a-f-]{27}$/i, "");
  return cleaned.trim() || undefined;
}

function unwrapExtracted(raw: unknown): Record<string, unknown> | null {
  const root = asRecord(raw);
  if (!root) return null;
  const candidate = asRecord(root.candidateExtraction);
  const segments = Array.isArray(candidate?.segments) ? candidate!.segments : [];
  const firstSeg = segments.length ? asRecord(segments[0]) : null;
  const segData = firstSeg ? asRecord(firstSeg.data) : null;
  // UBL düz; PDF/IDP çoğu zaman candidateExtraction.segments[0].data
  return (
    asRecord(root.normalizedDeclaration)
    ?? asRecord(root.normalized)
    ?? segData
    ?? asRecord(root.data)
    ?? (root.header || root.goodsLines || root.packageInfo ? root : null)
  );
}

/** Vision bazen kolon başlığını ("KAP ADET") kap cinsi sanıyor. */
function isBogusPackageType(value: unknown): boolean {
  const s = String(value ?? "").trim().toLocaleUpperCase("tr-TR");
  if (!s) return true;
  return /^(KAP\s*ADET(?:I|İ)?|ADET|PACKAGE\s*COUNT|TOPLAM\s*KAP|KAP\s*SAYISI)$/i.test(s);
}

function extractorRank(extractor: unknown): number {
  const e = String(extractor ?? "").toLowerCase();
  if (e.includes("ubl") || e.includes("shipment")) return 40;
  if (e.includes("header-party") || e.includes("commercial")) return 25;
  if (e.includes("generic") && !e.includes("vision")) return 15;
  if (e.includes("vision") || e.includes("qwen")) return 0;
  return 8;
}

/** fieldCandidates / genericCandidateAudit içinden en iyi aday değeri. */
function bestCandidateValue(
  fields: Record<string, unknown> | null,
  keys: string[],
  opts?: { rejectValue?: (value: unknown) => boolean }
): unknown {
  if (!fields) return undefined;
  let best: { value: unknown; score: number } | null = null;
  for (const key of keys) {
    const list = fields[key];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const row = asRecord(item);
      if (!row || row.value == null || row.value === "") continue;
      if (opts?.rejectValue?.(row.value)) continue;
      const confidence = typeof row.confidence === "number" ? row.confidence : 0;
      // Extractor kalitesi > ham confidence (vision 1.0, native 0.99 gibi durumlarda)
      const score = extractorRank(row.extractor) * 10 + confidence;
      if (!best || score > best.score) {
        best = { value: row.value, score };
      }
    }
  }
  return best?.value;
}

function candidateFieldsFromData(data: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!data) return null;
  const merged: Record<string, unknown> = {};
  const fc = asRecord(data.fieldCandidates);
  const fcFields = fc ? asRecord(fc.fields) : null;
  if (fcFields) Object.assign(merged, fcFields);

  const audit = asRecord(data.genericCandidateAudit);
  if (audit) {
    for (const bagName of [
      "shipmentCandidates",
      "headerPartyCandidates",
      "commercialTermsCandidates",
    ]) {
      const bag = asRecord(audit[bagName]);
      const bagFields = bag ? asRecord(bag.fields) : null;
      if (!bagFields) continue;
      for (const [key, list] of Object.entries(bagFields)) {
        if (merged[key] == null) merged[key] = list;
      }
    }
  }
  return Object.keys(merged).length ? merged : null;
}

function pickText(
  primary: string | undefined,
  fields: Record<string, unknown> | null,
  keys: string[]
): string | undefined {
  return primary ?? text(bestCandidateValue(fields, keys));
}

function pickNum(
  primary: number | undefined,
  fields: Record<string, unknown> | null,
  keys: string[]
): number | undefined {
  return primary ?? num(bestCandidateValue(fields, keys));
}

/** Vision bazen yanlış kısa fatura no üretir; dosya adı (VED…/CLK…) güvenilirken onu tercih et. */
function resolveInvoiceNo(
  nested: string | undefined,
  fromCandidates: string | undefined,
  fileName?: string
): string | undefined {
  const fromFile = invoiceNoFromFileName(fileName);
  if (nested) return nested;
  // CLK2026… / VED2026… gibi dosya adları fatura no ile aynıdır
  if (fromFile && /^[A-Z]{2,}\d{6,}/i.test(fromFile)) return fromFile;
  return fromCandidates ?? fromFile;
}

export function isInvoiceDocumentType(type: string | undefined): boolean {
  return Boolean(type && INVOICE_TYPES.has(type));
}

export function buildInvoiceSummary(
  extractedData: unknown,
  type?: string,
  fileName?: string
): InvoiceSummary | null {
  if (!isInvoiceDocumentType(type)) return null;
  const data = unwrapExtracted(extractedData);
  const header = asRecord(data?.header) ?? {};
  const parties = asRecord(data?.parties) ?? {};
  const seller = asRecord(parties.seller) ?? {};
  const buyer = asRecord(parties.buyer) ?? {};
  const trade = asRecord(data?.trade) ?? {};
  const transport = asRecord(data?.transport) ?? {};
  const pkg = asRecord(data?.packageInfo) ?? {};
  const goods = Array.isArray(data?.goodsLines) ? data!.goodsLines : [];
  const notes = Array.isArray(data?.invoiceNotes)
    ? data!.invoiceNotes.map((item) => String(item ?? "").trim()).filter(Boolean)
    : undefined;
  const cand = candidateFieldsFromData(data);

  const invoiceNo = resolveInvoiceNo(
    text(header.invoiceNo),
    text(bestCandidateValue(cand, ["header.invoiceNo", "invoiceNo"])),
    fileName
  );

  const summary: InvoiceSummary = {
    invoiceNo,
    invoiceDate: pickText(text(header.invoiceDate), cand, ["header.invoiceDate", "invoiceDate"]),
    currency: pickText(text(header.currency), cand, ["header.currency", "currency"]),
    totalAmount: pickNum(num(header.totalAmount), cand, ["header.totalAmount", "totalAmount"]),
    deliveryTerm: pickText(text(trade.deliveryTerm), cand, ["trade.deliveryTerm", "deliveryTerm"]),
    transportMode: pickText(text(transport.mode), cand, ["transport.mode", "transportMode"]),
    packageType: text(pkg.packageType) && !isBogusPackageType(pkg.packageType)
      ? text(pkg.packageType)
      : text(bestCandidateValue(cand, ["packageInfo.packageType", "packageType"], {
        rejectValue: isBogusPackageType,
      })),
    totalPackage: pickNum(num(pkg.totalPackage), cand, ["packageInfo.totalPackage", "totalPackage"]),
    grossKg: pickNum(num(pkg.grossKg), cand, ["packageInfo.grossKg", "grossKg", "grossWeight"]),
    netKg: pickNum(num(pkg.netKg), cand, ["packageInfo.netKg", "netKg", "netWeight"]),
    sellerName: pickText(text(seller.name), cand, ["parties.seller.name", "sellerName"]),
    sellerTaxId:
      pickText(
        text(seller.taxId) ?? text(seller.vkn) ?? text(seller.vatNo) ?? text(seller.taxNo),
        cand,
        ["parties.seller.taxNo", "parties.seller.taxId", "sellerTaxId"]
      ),
    buyerName: pickText(text(buyer.name), cand, ["parties.buyer.name", "buyerName"]),
    buyerAddress: pickText(
      text(buyer.address) ?? text(buyer.fullAddress),
      cand,
      ["parties.buyer.address", "buyerAddress"]
    ),
    invoiceNotes: notes?.length ? notes : undefined,
    lineCount: goods.length || undefined,
  };

  const hasAny = Object.values(summary).some((v) =>
    v != null && v !== "" && !(Array.isArray(v) && v.length === 0)
  );
  return hasAny ? summary : null;
}
