export type DocumentType =
  | "INVOICE"
  | "E_INVOICE_XML"
  | "EXPORT_INVOICE"
  | "PACKING_LIST"
  | "ATR"
  | "EUR1"
  | "CERTIFICATE_OF_ORIGIN"
  | "BILL_OF_LADING"
  | "CMR"
  | "AWB"
  | "BOOKING"
  | "INSURANCE_POLICY"
  | "SUMMARY_DECLARATION"
  | "PROFORMA"
  | "BILL_OF_LADING_INSTRUCTION"
  | "OTHER";

export type ExtractionStatus = "PENDING" | "SUCCESS" | "FAILED" | "MANUAL_REQUIRED";

export interface Party {
  name?: string;
  taxNo?: string;
  address?: string;
  country?: string;
}

export interface GoodsLine {
  lineNo: number;
  hsCode?: string;
  itemNo?: string;
  productCode?: string;
  description?: string;
  quantity?: number;
  unit?: string;
  unitPrice?: number;
  lineTotal?: number;
  origin?: string;
  grossKg?: number;
  netKg?: number;
  invoiceNo?: string;
  packageType?: string;
  manufacturerNo?: number;
  manufacturerType?: string;
  manufacturerName?: string;
}

export interface NormalizedDeclaration {
  header: {
    invoiceNo?: string;
    invoiceDate?: string;
    currency?: string;
    totalAmount?: number;
  };
  evrimHeader?: Record<string, unknown>;
  parties: {
    seller?: Party;
    buyer?: Party;
    notify?: Party;
  };
  trade: {
    deliveryTerm?: string;
    paymentType?: string;
    origin?: string;
    exitCountry?: string;
    arrivalCountry?: string;
    destinationCountry?: string;
    tradeCountry?: string;
  };
  transport: {
    mode?: string;
    carrier?: string;
    departureVehicleId?: string;
    borderVehicleId?: string;
    vehiclePlate?: string;
    containerNo?: string;
    billOfLadingNo?: string;
    cmrNo?: string;
    awbNo?: string;
    transportDocumentNo?: string;
  };
  finance?: {
    exchangeRate?: number;
    freight?: number;
    insurance?: number;
    bankInfo?: string;
  };
  documents?: {
    previousDocumentNo?: string;
    circulationDocumentNo?: string;
    originDocumentNo?: string;
  };
  packageInfo: {
    totalPackage?: number;
    packageType?: string;
    grossKg?: number;
    netKg?: number;
  };
  goodsLines: GoodsLine[];
  invoiceNotes?: string[];
}

export function emptyNormalized(): NormalizedDeclaration {
  return {
    header: {},
    parties: {},
    trade: {},
    transport: {},
    packageInfo: {},
    goodsLines: []
  };
}

/** API'den gelen kısmi / eski şekil veriyi forma güvenle aktarır. */
export function mergeNormalizedFromApi(raw: unknown): NormalizedDeclaration {
  const e = emptyNormalized();
  if (!raw || typeof raw !== "object") return e;
  const n = raw as Partial<NormalizedDeclaration>;
  const gl = Array.isArray(n.goodsLines)
    ? n.goodsLines.map((row, idx) => ({
        lineNo: typeof row.lineNo === "number" ? row.lineNo : idx + 1,
        hsCode: row.hsCode,
        itemNo: row.itemNo,
        productCode: row.productCode,
        description: row.description,
        quantity: row.quantity,
        unit: row.unit,
        unitPrice: row.unitPrice,
        lineTotal: row.lineTotal,
        origin: row.origin,
        grossKg: row.grossKg,
        netKg: row.netKg,
        invoiceNo: row.invoiceNo,
        packageType: row.packageType,
        manufacturerNo: row.manufacturerNo,
        manufacturerType: row.manufacturerType,
        manufacturerName: row.manufacturerName,
      }))
    : e.goodsLines;
  const invoiceNotes = Array.isArray(n.invoiceNotes)
    ? n.invoiceNotes.map((item) => String(item ?? "").trim()).filter(Boolean)
    : undefined;
  return {
    header: { ...e.header, ...n.header },
    evrimHeader: n.evrimHeader ?? e.evrimHeader,
    parties: {
      seller: { ...e.parties.seller, ...n.parties?.seller },
      buyer: { ...e.parties.buyer, ...n.parties?.buyer },
      notify: { ...e.parties.notify, ...n.parties?.notify }
    },
    trade: { ...e.trade, ...n.trade },
    transport: { ...e.transport, ...n.transport },
    finance: n.finance ? { ...n.finance } : undefined,
    documents: n.documents ? { ...n.documents } : undefined,
    packageInfo: { ...e.packageInfo, ...n.packageInfo },
    goodsLines: gl,
    ...(invoiceNotes && invoiceNotes.length ? { invoiceNotes } : {}),
  };
}

/** listDocuments ile gelen ince fatura özeti (extractedData yok). */
export interface InvoiceDocumentSummary {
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
}

export interface UploadedDocument {
  _id: string;
  companyId: string;
  declarationId: string;
  type: DocumentType;
  fileName?: string;
  filePath?: string;
  mimeType?: string;
  extractionStatus: ExtractionStatus;
  extractedData?: unknown;
  /** Fatura PDF/XML için liste cevabında gelir */
  invoiceSummary?: InvoiceDocumentSummary | null;
  parseErrors?: string[];
  createdAt?: string;
  updatedAt?: string;
}
