/**
 * R1: Item/Material glue must not become hsCode (Vision + OCR fill + fused strip).
 * Usage: npx tsx backend/scripts/idp/verifyImportHsGlueSanitize.ts
 */
import assert from "node:assert/strict";
import { isGluedOrSpuriousImportHsCode } from "../../src/modules/idp/llm/qwenVisionInvoiceProvider.js";
import { stripGluedImportHsCodeCandidates } from "../../src/modules/idp/llm/invoiceProductionWorkerFusion.js";
import type { FieldCandidateEnvelope } from "../../src/modules/idp/domain/fieldCandidate.types.js";

const cases: Array<{
  hs: string;
  itemNo?: string;
  productCode?: string;
  glued: boolean;
}> = [
  { hs: "000403993975", itemNo: "00040", productCode: "3993975", glued: true },
  { hs: "005203922221", itemNo: "00520", productCode: "3922221", glued: true },
  { hs: "005203922221", itemNo: "00530", productCode: "3922221", glued: true },
  { hs: "002503801240", itemNo: "00250", productCode: "3801240", glued: true },
  { hs: "007603969091", itemNo: "00760", productCode: "3969091", glued: true },
  { hs: "015003956064", itemNo: "01500", productCode: "3956064", glued: true },
  // Neighbor Item prefix 01xxx (not only 00xxx)
  { hs: "010703975931", itemNo: "00990", productCode: "003431967", glued: true },
  { hs: "012103906590", itemNo: "01250", productCode: "3974362", glued: true },
  { hs: "848210900011", itemNo: "00010", productCode: "3905101", glued: false },
];

for (const c of cases) {
  assert.equal(
    isGluedOrSpuriousImportHsCode(c.hs, c.itemNo, c.productCode),
    c.glued,
    JSON.stringify(c)
  );
}

const envelope: FieldCandidateEnvelope = {
  version: "1",
  fields: {
    "goodsLines.0.itemNo": [{
      candidateId: "i0",
      field: "goodsLines.0.itemNo",
      value: "00040",
      confidence: 1,
      extractor: "test",
      evidence: [],
    }],
    "goodsLines.0.productCode": [{
      candidateId: "p0",
      field: "goodsLines.0.productCode",
      value: "3993975",
      confidence: 1,
      extractor: "test",
      evidence: [],
    }],
    "goodsLines.0.hsCode": [{
      candidateId: "h0",
      field: "goodsLines.0.hsCode",
      value: "000403993975",
      confidence: 1,
      extractor: "test",
      evidence: [],
    }],
    "goodsLines.1.itemNo": [{
      candidateId: "i1",
      field: "goodsLines.1.itemNo",
      value: "00010",
      confidence: 1,
      extractor: "test",
      evidence: [],
    }],
    "goodsLines.1.productCode": [{
      candidateId: "p1",
      field: "goodsLines.1.productCode",
      value: "3905101",
      confidence: 1,
      extractor: "test",
      evidence: [],
    }],
    "goodsLines.1.hsCode": [{
      candidateId: "h1",
      field: "goodsLines.1.hsCode",
      value: "848210900011",
      confidence: 1,
      extractor: "test",
      evidence: [],
    }],
  },
};

const stripped = stripGluedImportHsCodeCandidates(envelope);
assert.equal(stripped.fields["goodsLines.0.hsCode"], undefined, "glue hs dropped");
assert.equal(stripped.fields["goodsLines.1.hsCode"]?.[0]?.value, "848210900011", "real hs kept");

console.log(JSON.stringify({
  event: "import-hs-glue-sanitize.passed",
  cases: cases.length,
  stripGlued: true,
  keepRealHs: true,
}));
