/**
 * Import packaging Box/HANDL.U is not a goods row; bank label scaffolds are not bankInfo.
 * Usage: npx tsx backend/scripts/idp/verifyImportPackagingBoxAndBankInfoSanitize.ts
 */
import assert from "node:assert/strict";
import {
  canonicalizeVisionCountry,
  isNonCommercialGoodsLine,
  sanitizeVisionBankInfo,
} from "../../src/modules/idp/llm/qwenVisionInvoiceProvider.js";

assert.equal(isNonCommercialGoodsLine({ description: "Box", unit: "HANDL.U" } as never), true);
assert.equal(isNonCommercialGoodsLine({ description: "Box" } as never), true);
assert.equal(
  isNonCommercialGoodsLine({
    description: "Box",
    productCode: "090100651",
    quantity: 1,
    unitPrice: 12,
    lineTotal: 12,
  } as never),
  false
);
assert.equal(
  isNonCommercialGoodsLine({
    description: "Ball joint rod end 16 X M",
    itemNo: "00630",
    productCode: "090100651",
    quantity: 2,
    unit: "EA",
    unitPrice: 48,
    lineTotal: 96,
    origin: "DE",
  } as never),
  false
);

assert.equal(sanitizeVisionBankInfo("Bank | Accountno. | IBAN"), undefined);
assert.ok(sanitizeVisionBankInfo("Rabobank Utrecht IBAN NL93 RABO 0300 0241 34"));
assert.equal(canonicalizeVisionCountry("Philippines"), "PH");
assert.equal(canonicalizeVisionCountry("Malaysia"), "MY");

console.log(JSON.stringify({
  event: "import-packaging-box-and-bankinfo-sanitize.passed",
  boxHandlDropped: true,
  bankScaffoldRejected: true,
  philippinesIso: true,
}));
