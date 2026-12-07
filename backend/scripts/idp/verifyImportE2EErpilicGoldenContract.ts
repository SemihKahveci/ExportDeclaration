/**
 * Frozen Erpilic import golden: SHA256 + holdout shape + PDF presence.
 * Does not call OCR/LLM (fixture integrity only).
 *
 * Usage: npx tsx backend/scripts/idp/verifyImportE2EErpilicGoldenContract.ts
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  IMPORT_E2E_ERPILIC_CASES as CASES,
  IMPORT_E2E_ERPILIC_CORPUS_ROOT as ROOT,
} from "./importE2EErpilicGroundTruth.js";
import { ClassifiedDocumentType } from "../../src/modules/idp/domain/segmentClassification.types.js";
import { ImportLaneDocumentRole } from "../../src/modules/idp/domain/importLaneDocumentRole.js";
import { IMPORT_EXTRACTION_SKILL_VERSION } from "../../src/modules/idp/llm/importExtractionSkill.js";
import { IMPORT_EXTRACTION_KNOWLEDGE_VERSION } from "../../src/modules/idp/llm/importExtractionKnowledge.js";

function countPdfPages(bytes: Buffer): number {
  // Lightweight page counter: PDF page object markers (good enough for frozen fixtures).
  const text = bytes.toString("latin1");
  const matches = text.match(/\/Type\s*\/Page(?=[^s])/g);
  if (matches && matches.length > 0) return matches.length;
  const kids = text.match(/\/Count\s+(\d+)/);
  if (kids?.[1]) return Number(kids[1]);
  throw new Error("unable to count PDF pages");
}

async function main(): Promise<void> {
  assert.equal(CASES.length, 2, "Erpilic golden corpus must freeze exactly two holdout PDFs");
  assert.equal(new Set(CASES.map((c) => c.id)).size, CASES.length);
  assert.equal(new Set(CASES.map((c) => c.pdf)).size, CASES.length);
  assert.equal(IMPORT_EXTRACTION_SKILL_VERSION, "import-extraction-v2");
  assert.equal(IMPORT_EXTRACTION_KNOWLEDGE_VERSION, "import-knowledge-v2");

  const measured: Array<{ id: string; sha256: string; pageCount: number }> = [];

  for (const testCase of CASES) {
    assert.match(testCase.sourceSha256, /^[a-f0-9]{64}$/);
    assert.match(testCase.expected.invoiceNumber, /^[0-9A-Z-]+$/i);
    assert.match(testCase.expected.currency, /^[A-Z]{3}$/);
    assert.ok(testCase.expected.goodsLines.length >= 1);
    assert.ok(testCase.expectedReviewFields.includes("goodsLines[].hsCode"));
    assert.equal(testCase.expectedSkillVersion, IMPORT_EXTRACTION_SKILL_VERSION);
    assert.equal(testCase.expectedKnowledgeVersion, IMPORT_EXTRACTION_KNOWLEDGE_VERSION);

    for (const dt of testCase.expectedDocumentTypes) {
      assert.ok(Object.values(ClassifiedDocumentType).includes(dt as any), `unknown documentType ${dt}`);
    }
    for (const role of testCase.expectedImportRoles) {
      assert.ok(Object.values(ImportLaneDocumentRole).includes(role as any), `unknown role ${role}`);
    }

    if (testCase.id === "erpilic-invoice-atr-mvp") {
      assert.ok(testCase.expectedDocumentTypes.includes(ClassifiedDocumentType.ATR));
      assert.ok(testCase.expectedImportRoles.includes(ImportLaneDocumentRole.ATR));
      assert.equal(testCase.expected.circulationDocumentNo, "H720288");
      assert.equal(testCase.expected.atrGrossKg, 1621.16);
    } else {
      assert.ok(!testCase.expectedDocumentTypes.includes(ClassifiedDocumentType.ATR));
      assert.equal(testCase.expected.circulationDocumentNo, undefined);
    }

    const pdfPath = path.join(ROOT, testCase.pdf);
    const bytes = await fs.readFile(pdfPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    assert.equal(
      sha256,
      testCase.sourceSha256,
      `${testCase.id}: source bytes changed after ground-truth freeze`,
    );
    const pageCount = countPdfPages(bytes);
    assert.equal(pageCount, testCase.pageCount, `${testCase.id}: pageCount drift`);
    measured.push({ id: testCase.id, sha256, pageCount });
  }

  // Holdout must never bake supplier names into production import knowledge.
  const knowledge = await fs.readFile(
    path.resolve(ROOT, "../../../src/modules/idp/llm/importExtractionKnowledge.ts"),
    "utf8",
  );
  assert.ok(!/Er\s*Pilic|Erpilic|Marel Poultry|H720288|10203688/i.test(knowledge));

  console.log(JSON.stringify({
    event: "import-e2e.erpilic.golden-contract.passed",
    corpusRoot: ROOT,
    cases: measured,
    fixedGroundTruth: true,
    supplierSpecificProductionRules: false,
    modelOrOcrRequired: false,
    customerPdfsCommitted: true,
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
