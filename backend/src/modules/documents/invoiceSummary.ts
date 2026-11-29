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

  const summary: InvoiceSummary = {
    invoiceNo: text(header.invoiceNo) ?? invoiceNoFromFileName(fileName),
    invoiceDate: text(header.invoiceDate),
    currency: text(header.currency),
    totalAmount: num(header.totalAmount),
    deliveryTerm: text(trade.deliveryTerm),
    transportMode: text(transport.mode),
    packageType: text(pkg.packageType),
    totalPackage: num(pkg.totalPackage),
    grossKg: num(pkg.grossKg),
    netKg: num(pkg.netKg),
    sellerName: text(seller.name),
    sellerTaxId: text(seller.taxId) ?? text(seller.vkn) ?? text(seller.vatNo),
    buyerName: text(buyer.name),
    buyerAddress: text(buyer.address) ?? text(buyer.fullAddress),
    invoiceNotes: notes?.length ? notes : undefined,
    lineCount: goods.length || undefined,
  };

  const hasAny = Object.values(summary).some((v) =>
    v != null && v !== "" && !(Array.isArray(v) && v.length === 0)
  );
  return hasAny ? summary : null;
}
