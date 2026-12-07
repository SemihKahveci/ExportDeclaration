/**
 * Scanned A.TR pages often have empty OCR; PAGE_IMAGE Vision values must not be
 * fail-closed solely because role labels are missing from OCR text.
 * Usage: npx tsx backend/scripts/idp/verifyImportAtrSparseOcrRoleAuthority.ts
 */
import assert from "node:assert/strict";
import { enforceVisionDocumentRoleAuthority } from "../../src/modules/idp/llm/invoiceProductionWorkerFusion.js";

const candidate = (field: string, value: unknown, pageNumber: number) => ({
  candidateId: `test:${field}:${pageNumber}:${String(value)}`,
  field,
  value,
  confidence: 1,
  extractor: "invoice-qwen-vision-v1",
  evidence: [{ segmentId: "segment-atr", pageNumber, contentSource: "PAGE_IMAGE" as const }],
});

const sparseAtrPage = {
  version: "1",
  pages: [{
    pageNumber: 1,
    width: 1,
    height: 1,
    lines: [],
    nativeText: "",
    ocrText: "",
    words: [],
  }],
} as any;

const guarded = enforceVisionDocumentRoleAuthority({
  version: "1",
  fields: {
    circulationDocumentNo: [candidate("circulationDocumentNo", "AN04867138", 1)],
    "parties.seller.name": [candidate("parties.seller.name", "Marel Poultry B.V.", 1)],
    "parties.buyer.name": [candidate("parties.buyer.name", "ER PILIC ENTEGRE TAVUKCULUK URETIM PAZARLAMA VE TIC. A.S.", 1)],
    // Dense-invoice pollution must still fail closed on sparse OCR for transport slots.
    containerNo: [candidate("containerNo", "2", 1)],
  },
}, sparseAtrPage);

assert.equal(guarded.fields.circulationDocumentNo?.[0]?.value, "AN04867138");
assert.equal(guarded.fields["parties.seller.name"]?.[0]?.value, "Marel Poultry B.V.");
assert.equal(guarded.fields["parties.buyer.name"]?.[0]?.value, "ER PILIC ENTEGRE TAVUKCULUK URETIM PAZARLAMA VE TIC. A.S.");
assert.equal(guarded.fields.containerNo, undefined);

const polluted = enforceVisionDocumentRoleAuthority({
  version: "1",
  fields: {
    circulationDocumentNo: [candidate("circulationDocumentNo", "10226332", 1)],
  },
}, sparseAtrPage);
assert.equal(polluted.fields.circulationDocumentNo, undefined, "invoice number must not pass ATR serial shape on sparse OCR");

console.log(JSON.stringify({
  event: "import-atr-sparse-ocr-role-authority.passed",
  atrSerialKept: true,
  partiesKept: true,
  transportStillFailClosed: true,
}, null, 2));
