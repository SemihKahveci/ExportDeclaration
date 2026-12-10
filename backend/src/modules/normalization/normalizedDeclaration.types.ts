import type { DocumentTypeValue } from "../../common/enums/documentType.js";

export interface Party {
  name?: string;
  taxNo?: string;
  address?: string;
  country?: string;
}

export interface GoodsLine {
  lineNo: number;
  hsCode?: string;
  /** Invoice Item / Pos / Line No (ithalat); not the material/article code. */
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
  /** Kalem bazlı fatura no (çoklu fatura) */
  invoiceNo?: string;
  /** UBL ActualPackage / PackagingTypeCode */
  packageType?: string;
  /** Evrim imalatçı kart no */
  manufacturerNo?: number;
  /** T; boş = tarafımızca imal. "I" artık üretilmez (eski kayıtlar çıktıda T). */
  manufacturerType?: "I" | "T" | string;
  /** Evrim Firma unvanı (okuma hydrate; UI flash olmasın) */
  manufacturerName?: string;
}

/** Evrim şeması netleşince doldurulacak başlık alanları (doküman §2: beyan tipi, rejim, gümrük idaresi vb.). */
export interface EvrimHeaderDraft {
  declarationType?: string;
  exportType?: string;
  customsOffice?: string;
  regimeCode?: string;
  fileReference?: string;
  declarationDate?: string;
  [key: string]: unknown;
}

export interface NormalizedDeclaration {
  header: {
    invoiceNo?: string;
    invoiceDate?: string;
    currency?: string;
    totalAmount?: number;
  };
  evrimHeader?: EvrimHeaderDraft;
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
  /** UBL / fatura Note blokları — yazımda “Fatura açıklaması” */
  invoiceNotes?: string[];
}

export interface ExtractedSource {
  type: DocumentTypeValue;
  data: Record<string, unknown>;
}

export interface FieldResolution<T = unknown> {
  value: T | null;
  sourceType: DocumentTypeValue | null;
}
