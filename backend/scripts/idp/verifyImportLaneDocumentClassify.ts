/**
 * M2: ithalat paketi classify — NL A.TR + EN commercial invoice (generic titles).
 * Usage: npx tsx backend/scripts/idp/verifyImportLaneDocumentClassify.ts
 */
import assert from "node:assert/strict";
import { classifyDocumentSegment } from "../../src/modules/idp/classifier/segmentClassifier.js";
import type { CanonicalDocument } from "../../src/modules/idp/domain/canonicalDocument.types.js";
import type { DocumentSegment } from "../../src/modules/idp/domain/documentSegment.types.js";
import { ClassifiedDocumentType } from "../../src/modules/idp/domain/segmentClassification.types.js";
import {
  ImportLaneDocumentRole,
  importLaneDocumentRole,
} from "../../src/modules/idp/domain/importLaneDocumentRole.js";

function doc(text: string): CanonicalDocument {
  return {
    documentId: "import-classify-doc",
    pageCount: 1,
    pages: [{
      pageNumber: 1,
      width: 1000,
      height: 1400,
      contentKind: "SCANNED",
      ocrApplied: true,
      ocrText: text,
      words: [],
    }],
  } as CanonicalDocument;
}

function segment(): DocumentSegment {
  return {
    segmentId: "seg-1",
    startPage: 1,
    endPage: 1,
    pageNumbers: [1],
    boundaryReason: "test",
    boundarySignals: {},
  } as DocumentSegment;
}

// Synthetic OCR shaped like EU–TR A.TR forms (NL/DE/EN titles) — no supplier ground truth.
const dutchAtr = `
CERTIFICAAT INZAKE GOEDERENVERKEER A.TR.
1. Exporteur
3. Geadresseerde
5. Land van uitvoer
8. Opmerkingen
Vereenvoudigde regeling
Invoice 10224865
11. Bruto-gewicht 199,52 KG
`;

const germanAtr = `
WARENVERKEHRSBESCHEINIGUNG A.TR.
Ausführer
Bestimmungsland
Bemerkungen Invoice 998877
`;

const englishInvoice = `
INVOICE
Invoice nr. 10224865
Date 4 November 2026
Delivery Terms CIP ISTANBUL
Item Material Description Quantity Unit Unit price Price in EUR
00070 3908195 Machine drive pin 1.0 EA 69.00 69.00
Country of origin: Netherlands
`;

const atrNl = classifyDocumentSegment(doc(dutchAtr), segment());
assert.equal(atrNl.documentType, ClassifiedDocumentType.ATR, `NL ATR got ${atrNl.documentType}`);
assert.equal(importLaneDocumentRole(atrNl.documentType), ImportLaneDocumentRole.ATR);

const atrDe = classifyDocumentSegment(doc(germanAtr), segment());
assert.equal(atrDe.documentType, ClassifiedDocumentType.ATR, `DE ATR got ${atrDe.documentType}`);

const inv = classifyDocumentSegment(doc(englishInvoice), segment());
assert.equal(inv.documentType, ClassifiedDocumentType.INVOICE, `Invoice got ${inv.documentType}`);
assert.equal(importLaneDocumentRole(inv.documentType), ImportLaneDocumentRole.COMMERCIAL_INVOICE);

// Packing regress still holds (invoice field on packing cover).
const packing = classifyDocumentSegment(doc(`
PACKING COVER LIST
INVOICE NO REF-1
N.W (KGS) G.W (KGS)
`), segment());
assert.equal(packing.documentType, ClassifiedDocumentType.PACKING_LIST);

console.log("verifyImportLaneDocumentClassify OK", {
  atrNl: atrNl.evidence.slice(0, 3),
  atrDe: atrDe.evidence.slice(0, 3),
  inv: inv.evidence.slice(0, 3),
});
