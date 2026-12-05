/**
 * İthalat lane eklentileri ihracat regress sözleşmesini bozmamalı.
 * Frozen generalization hashes + export skill isolation + F8 corpus size.
 *
 * Usage: npx tsx backend/scripts/idp/verifyIhracatRegressUntouchedByImportLane.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PRODUCT_E2E_GENERALIZATION_CASES,
} from "./productE2EGeneralizationGroundTruth.js";
import { loadAllGoldenCases } from "./foundation8/goldenCorpus.js";
import {
  INVOICE_EXTRACTION_SKILL_VERSION,
} from "../../src/modules/idp/llm/invoiceExtractionSkill.js";
import {
  IMPORT_EXTRACTION_SKILL_VERSION,
} from "../../src/modules/idp/llm/importExtractionSkill.js";
import { resolveExtractionSkillByLane } from "../../src/modules/idp/llm/extractionSkillByLane.js";
import { DeclarationProcessingLane } from "../../src/modules/idp/domain/declarationProcessingLane.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

/** Frozen holdout SHAs from productE2EGeneralizationGroundTruth — must not drift. */
const FROZEN_GENERALIZATION_SHA: Record<string, string> = {
  "volta-vxa-0035": "38ccdae88231df83a828809c4d9c1dcceea70b4c796e7f2fe8c2f4d09619edf7",
  "eryem-yem-0037": "c281bbb9ee1a61928ad6502ba646cbb3fdc16c6cbc17a1b1822974e34fac2a87",
  "pml-p0087": "5b14c067d0a389aba63fee8690b23a47a10a700ea05ae4085694cdb9a391cd2d",
  "dermeternal-2026-0001": "c5583d0c71dded8ae6130dc6a270b625a968f09ee9199dcca16b77b0285d6b54",
  "ningbo-wyl-2026060501": "54aa7dcbc5f632938f20ba4c9e04ea098cb63689a2e0a6db488de3522ed4b27f",
  "mekar-ear-0068": "90cd7761e8ada68cf9486fbb33d216b1698e4a2c9328eca3f6572d513944b098",
};

const generalizationSrc = read("scripts/idp/productE2EGeneralizationGroundTruth.ts");
const exportKnowledge = read("src/modules/idp/llm/invoiceExtractionKnowledge.ts");
const exportSkill = read("src/modules/idp/llm/invoiceExtractionSkill.ts");
const exportFusion = read("src/modules/idp/llm/invoiceProductionWorkerFusion.ts");
const exportWb = read("src/modules/evrim-excel/declarationWorkbook.ts");
const exportPanel = read("../frontend/src/pages/BeyannameYazim/ExportWritingPanel.tsx");
const processJob = read("src/modules/idp/worker/processIdpJob.ts");

assert.equal(PRODUCT_E2E_GENERALIZATION_CASES.length, 6);
assert.equal(Object.keys(FROZEN_GENERALIZATION_SHA).length, 6);
for (const [id, sha] of Object.entries(FROZEN_GENERALIZATION_SHA)) {
  const row = PRODUCT_E2E_GENERALIZATION_CASES.find((c) => c.id === id);
  assert.ok(row, `missing generalization case ${id}`);
  assert.equal(row!.sourceSha256, sha, `${id}: ihracat generalization SHA drifted`);
}

const f8 = loadAllGoldenCases();
assert.equal(f8.length, 7, "foundation-8 golden corpus size must stay 7");
assert.deepEqual(
  f8.map((c) => c.id).sort(),
  ["celikel", "dermeternal", "ningbo", "pml", "ved146", "volta", "yem"],
);

// Export modules must not pull import skill/knowledge.
assert.ok(!/importExtraction(?:Knowledge|Skill)/.test(exportKnowledge));
assert.ok(!/importExtraction(?:Knowledge|Skill)/.test(exportSkill));
assert.ok(!/from\s+["'][^"']*importExtraction/.test(exportWb));
assert.ok(!/ImportWritingPanel|ithalat-excel|buildIthalat/.test(exportPanel));

// Fusion: ithalat turns foundation8 off; export path still references foundation8.
assert.ok(/foundation8Active\s*=\s*env\.foundation8ShadowModelEnabled\s*&&\s*!isIthalatLane/.test(exportFusion));
assert.ok(/isIthalatProcessingLane/.test(processJob));
assert.ok(/ubl-ihracat|UBL|ihracat/.test(processJob) || /isIthalatProcessingLane\(processingLane\)/.test(processJob));

// Lane resolver still returns distinct skills.
assert.notEqual(IMPORT_EXTRACTION_SKILL_VERSION, INVOICE_EXTRACTION_SKILL_VERSION);
assert.equal(
  resolveExtractionSkillByLane(DeclarationProcessingLane.IHRACAT).skillVersion,
  INVOICE_EXTRACTION_SKILL_VERSION,
);
assert.equal(
  resolveExtractionSkillByLane(DeclarationProcessingLane.ITHALAT).skillVersion,
  IMPORT_EXTRACTION_SKILL_VERSION,
);

// Import Erpilic GT must not be spliced into ihracat generalization corpus.
assert.ok(!/erpilic-invoice|import-e2e-erpilic|H720288/.test(generalizationSrc));
assert.ok(!PRODUCT_E2E_GENERALIZATION_CASES.some((c) => /erpilic/i.test(c.id) || /erpilic/i.test(c.pdf)));

console.log(JSON.stringify({
  event: "ihracat-regress.untouched-by-import-lane.passed",
  generalizationCases: PRODUCT_E2E_GENERALIZATION_CASES.length,
  frozenGeneralizationShaChecks: Object.keys(FROZEN_GENERALIZATION_SHA).length,
  foundation8Cases: f8.length,
  exportSkill: INVOICE_EXTRACTION_SKILL_VERSION,
  importSkill: IMPORT_EXTRACTION_SKILL_VERSION,
  exportImportCrossReadBlocked: true,
  foundation8DisabledOnIthalat: true,
}, null, 2));
