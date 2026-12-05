/**
 * Evrim ithalat Excel aktarımı (MVP).
 * Kolon sırası ihracat A–AC ile aynı tutulur; golden ithalat XLSX gelince kilitlenir.
 * İmalatçı I/T yazılmaz; A.TR / fatura ref lineNote'a konabilir.
 */
import * as XLSX from "xlsx";
import { mapEvrimCountryNo } from "../export-code-tables/evrimCountryCodes.js";
import { mapEvrimIhracatQuantityUnit, mapEvrimPackageType } from "../export-code-tables/exportCodeTables.js";
import type { GoodsLine, NormalizedDeclaration } from "../normalization/normalizedDeclaration.types.js";

export const EVRIM_ITHALAT_EXCEL_COLUMNS = {
  partNo: 0,
  description: 1,
  quantity: 2,
  unit: 3,
  fobUnitPrice: 4,
  fobTotal: 5,
  cifUnitPrice: 6,
  cifTotal: 7,
  origin: 8,
  packageCount: 9,
  packageType: 10,
  hsCode: 11,
  grossKg: 12,
  netKg: 13,
  exemption: 14,
  manufacturerNo: 15,
  productCode: 16,
  engDescription: 17,
  styleOrder: 18,
  manufacturerType: 19,
  packageNo: 20,
  exportInvoiceNo: 21,
  packageBrand: 22,
  invoiceCurrency: 23,
  invoiceTotal: 24,
  referenceNo: 25,
  invoiceDate: 26,
  invoiceNo: 27,
  lineNote: 28,
} as const;

export interface IthalatDeclarationWorkbook {
  buffer: Buffer;
  rowCount: number;
}

type PriceLane = "fob" | "cif";

function deliveryLane(deliveryTerm: string | undefined): PriceLane {
  const first = (deliveryTerm ?? "").trim().charAt(0).toLocaleUpperCase("tr-TR");
  if (first === "E" || first === "F") return "fob";
  // İthalatta CIP/CIF/DAP vb. CIF kolonlarına düşer.
  return "cif";
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function gtipValue(hsCode: string | undefined): string {
  const digits = (hsCode ?? "").replace(/\D/g, "");
  if (digits) return digits;
  return (hsCode ?? "").trim();
}

function originCode(line: GoodsLine, fallback?: string): string {
  return mapEvrimCountryNo(line.origin) ?? mapEvrimCountryNo(fallback) ?? (line.origin?.trim() || "");
}

function linePackageType(line: GoodsLine, packageInfoType?: string): string {
  const raw = (line as GoodsLine & { packageType?: string }).packageType ?? packageInfoType ?? "";
  return raw ? mapEvrimPackageType(raw) : "";
}

function buildRow(
  line: GoodsLine,
  index: number,
  normalized: NormalizedDeclaration
): Array<string | number> {
  const lane = deliveryLane(normalized.trade?.deliveryTerm);
  const unitPrice = asNumber(line.unitPrice);
  const lineTotal = asNumber(line.lineTotal);
  const quantity = asNumber(line.quantity);
  const unit = line.unit?.trim() ? mapEvrimIhracatQuantityUnit(line.unit) : "";
  const origin = originCode(line, normalized.trade?.origin);
  const netFromLine = asNumber(line.netKg);
  const netKg = netFromLine ?? (unit.toUpperCase() === "KGM" && quantity != null ? quantity : undefined);
  const grossKg = asNumber(line.grossKg) ?? asNumber(normalized.packageInfo?.grossKg);
  const invoiceNo = (line as GoodsLine & { invoiceNo?: string }).invoiceNo?.trim()
    || normalized.header?.invoiceNo?.trim()
    || "";
  const atrOrCirculation = [
    normalized.documents?.circulationDocumentNo,
    normalized.documents?.originDocumentNo,
    normalized.documents?.previousDocumentNo,
  ].map((value) => String(value ?? "").trim()).filter(Boolean)[0] ?? "";

  const row: Array<string | number> = Array.from({ length: 29 }, () => "");
  row[EVRIM_ITHALAT_EXCEL_COLUMNS.partNo] = ".";
  row[EVRIM_ITHALAT_EXCEL_COLUMNS.description] = line.description?.trim() || "";
  if (quantity != null) row[EVRIM_ITHALAT_EXCEL_COLUMNS.quantity] = quantity;
  row[EVRIM_ITHALAT_EXCEL_COLUMNS.unit] = unit;
  if (lane === "fob") {
    if (unitPrice != null) row[EVRIM_ITHALAT_EXCEL_COLUMNS.fobUnitPrice] = unitPrice;
    if (lineTotal != null) row[EVRIM_ITHALAT_EXCEL_COLUMNS.fobTotal] = lineTotal;
  } else {
    if (unitPrice != null) row[EVRIM_ITHALAT_EXCEL_COLUMNS.cifUnitPrice] = unitPrice;
    if (lineTotal != null) row[EVRIM_ITHALAT_EXCEL_COLUMNS.cifTotal] = lineTotal;
  }
  row[EVRIM_ITHALAT_EXCEL_COLUMNS.origin] = origin;
  row[EVRIM_ITHALAT_EXCEL_COLUMNS.packageType] = linePackageType(line, normalized.packageInfo?.packageType);
  row[EVRIM_ITHALAT_EXCEL_COLUMNS.hsCode] = gtipValue(line.hsCode);
  if (grossKg != null && index === 0) row[EVRIM_ITHALAT_EXCEL_COLUMNS.grossKg] = grossKg;
  if (netKg != null) row[EVRIM_ITHALAT_EXCEL_COLUMNS.netKg] = netKg;
  row[EVRIM_ITHALAT_EXCEL_COLUMNS.productCode] = line.productCode?.trim() || "";
  row[EVRIM_ITHALAT_EXCEL_COLUMNS.exportInvoiceNo] = invoiceNo;
  row[EVRIM_ITHALAT_EXCEL_COLUMNS.invoiceNo] = invoiceNo;
  if (atrOrCirculation) row[EVRIM_ITHALAT_EXCEL_COLUMNS.lineNote] = atrOrCirculation;

  if (index === 0) {
    row[EVRIM_ITHALAT_EXCEL_COLUMNS.invoiceCurrency] = normalized.header?.currency?.trim().toUpperCase() || "";
    const total = asNumber(normalized.header?.totalAmount);
    if (total != null) row[EVRIM_ITHALAT_EXCEL_COLUMNS.invoiceTotal] = total;
    const invoiceDate = normalized.header?.invoiceDate?.trim();
    if (invoiceDate) row[EVRIM_ITHALAT_EXCEL_COLUMNS.invoiceDate] = invoiceDate;
  }

  return row;
}

export function buildIthalatDeclarationWorkbook(
  normalized: NormalizedDeclaration
): IthalatDeclarationWorkbook {
  const lines = normalized.goodsLines ?? [];
  const rows = lines.map((line, index) => buildRow(line, index, normalized));
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  for (let r = 0; r < rows.length; r++) {
    for (const col of [EVRIM_ITHALAT_EXCEL_COLUMNS.origin, EVRIM_ITHALAT_EXCEL_COLUMNS.hsCode] as const) {
      const addr = XLSX.utils.encode_cell({ c: col, r });
      const cell = sheet[addr];
      if (!cell || cell.v === undefined || cell.v === "") continue;
      cell.t = "s";
      cell.v = String(cell.v);
      cell.z = "@";
    }
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Sayfa1");
  return {
    buffer: Buffer.from(XLSX.write(workbook, { type: "buffer", bookType: "xlsx" })),
    rowCount: lines.length,
  };
}
