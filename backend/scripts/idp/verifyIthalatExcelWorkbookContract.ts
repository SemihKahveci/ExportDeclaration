/**
 * İthalat Excel ayrı modül; ihracat workbook'a dokunmaz.
 * Usage: npx tsx backend/scripts/idp/verifyIthalatExcelWorkbookContract.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as XLSX from "xlsx";
import {
  buildIthalatDeclarationWorkbook,
  EVRIM_ITHALAT_EXCEL_COLUMNS,
} from "../../src/modules/ithalat-excel/declarationWorkbook.js";
import type { NormalizedDeclaration } from "../../src/modules/normalization/normalizedDeclaration.types.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

const exportWb = read("src/modules/evrim-excel/declarationWorkbook.ts");
const importWb = read("src/modules/ithalat-excel/declarationWorkbook.ts");
const exportSvc = read("src/modules/declaration-exports/declarationExport.service.ts");
const routes = read("src/modules/declarations/declaration.routes.ts");

assert.ok(!/buildIthalatDeclarationWorkbook|ithalat-excel/.test(exportWb), "ihracat workbook ithalat import etmemeli");
assert.ok(/EVRIM_ITHALAT_EXCEL_COLUMNS/.test(importWb));
assert.ok(/isIthalatOperationType/.test(exportSvc));
assert.ok(/ithalat-declaration-excel/.test(routes));
assert.ok(/İthalat dosyası için ihracat Excel kullanılamaz/.test(exportSvc));

const normalized = {
  header: { invoiceNo: "10203688", invoiceDate: "2026-05-19", currency: "EUR", totalAmount: 1234.5 },
  trade: { deliveryTerm: "CIP", origin: "NL" },
  documents: { circulationDocumentNo: "H720288" },
  packageInfo: { packageType: "CT", grossKg: 199.52 },
  goodsLines: [
    {
      lineNo: 1,
      productCode: "00175",
      hsCode: "843890000000",
      description: "Product carrier",
      quantity: 2,
      unit: "EA",
      unitPrice: 10,
      lineTotal: 20,
      origin: "NL",
    },
  ],
} as NormalizedDeclaration;

const wb = buildIthalatDeclarationWorkbook(normalized);
assert.ok(wb.rowCount === 1);
assert.ok(wb.buffer.length > 100);

const parsed = XLSX.read(wb.buffer, { type: "buffer" });
const sheet = parsed.Sheets.Sayfa1;
assert.ok(sheet);
const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false }) as string[][];
const row = rows[0] ?? [];
assert.equal(row[EVRIM_ITHALAT_EXCEL_COLUMNS.productCode], "00175");
assert.equal(String(row[EVRIM_ITHALAT_EXCEL_COLUMNS.hsCode]), "843890000000");
assert.equal(row[EVRIM_ITHALAT_EXCEL_COLUMNS.invoiceNo], "10203688");
assert.equal(row[EVRIM_ITHALAT_EXCEL_COLUMNS.lineNote], "H720288");
assert.ok(row[EVRIM_ITHALAT_EXCEL_COLUMNS.cifUnitPrice] || row[EVRIM_ITHALAT_EXCEL_COLUMNS.cifTotal]);

console.log("verifyIthalatExcelWorkbookContract OK", {
  separateModule: true,
  exportRouteBlockedForIthalat: true,
  atrNoteInLineNote: true,
});
