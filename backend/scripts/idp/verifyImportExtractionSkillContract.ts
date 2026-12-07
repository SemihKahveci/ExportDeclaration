/**
 * M3: ithalat Vision knowledge/skill — ihracat knowledge ile çapraz import yok.
 * Usage: npx tsx backend/scripts/idp/verifyImportExtractionSkillContract.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DeclarationProcessingLane } from "../../src/modules/idp/domain/declarationProcessingLane.js";
import { resolveExtractionSkillByLane } from "../../src/modules/idp/llm/extractionSkillByLane.js";
import {
  IMPORT_EXTRACTION_KNOWLEDGE_VERSION,
  IMPORT_EXTRACTION_VERIFIED_KNOWLEDGE,
} from "../../src/modules/idp/llm/importExtractionKnowledge.js";
import {
  IMPORT_EXTRACTION_FIELDS,
  IMPORT_EXTRACTION_SKILL_VERSION,
  IMPORT_EXTRACTION_SYSTEM_PROMPT,
} from "../../src/modules/idp/llm/importExtractionSkill.js";
import {
  INVOICE_EXTRACTION_SKILL_VERSION,
  INVOICE_EXTRACTION_SYSTEM_PROMPT,
} from "../../src/modules/idp/llm/invoiceExtractionSkill.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const llmDir = path.resolve(here, "../../src/modules/idp/llm");

function readLlm(name: string): string {
  return fs.readFileSync(path.join(llmDir, name), "utf8");
}

const importKnowledgeSrc = readLlm("importExtractionKnowledge.ts");
const importSkillSrc = readLlm("importExtractionSkill.ts");
const exportKnowledgeSrc = readLlm("invoiceExtractionKnowledge.ts");
const exportSkillSrc = readLlm("invoiceExtractionSkill.ts");
const laneResolverSrc = readLlm("extractionSkillByLane.ts");
const visionProviderSrc = readLlm("qwenVisionInvoiceProvider.ts");

assert.equal(IMPORT_EXTRACTION_KNOWLEDGE_VERSION, "import-knowledge-v2");
assert.equal(IMPORT_EXTRACTION_SKILL_VERSION, "import-extraction-v2");
assert.ok(IMPORT_EXTRACTION_SYSTEM_PROMPT.includes(IMPORT_EXTRACTION_VERIFIED_KNOWLEDGE));
assert.ok(IMPORT_EXTRACTION_FIELDS.includes("goodsLines[].itemNo"));
assert.ok(IMPORT_EXTRACTION_FIELDS.includes("goodsLines[].productCode"));
assert.ok(IMPORT_EXTRACTION_FIELDS.includes("circulationDocumentNo"));

// Import-specific semantic anchors (no supplier ground truth).
assert.ok(/A\.TR|movement certificate/i.test(IMPORT_EXTRACTION_VERIFIED_KNOWLEDGE));
assert.ok(/material|article|catalog|part/i.test(IMPORT_EXTRACTION_VERIFIED_KNOWLEDGE));
assert.ok(/Item.*itemNo|itemNo.*Item/i.test(IMPORT_EXTRACTION_VERIFIED_KNOWLEDGE));
assert.ok(/not HS|not.*GTIP|hsCode only|leave hsCode null/i.test(IMPORT_EXTRACTION_VERIFIED_KNOWLEDGE));
assert.ok(!/Mekar|Volta|Ningbo|Erpilic|Marel|EAR2026/i.test(IMPORT_EXTRACTION_VERIFIED_KNOWLEDGE));
assert.ok(!/Mekar|Volta|Ningbo|Erpilic|Marel|EAR2026/i.test(IMPORT_EXTRACTION_SYSTEM_PROMPT));
assert.ok(/import-lane only|import customs-document/i.test(IMPORT_EXTRACTION_SYSTEM_PROMPT));

// Cross-import ban: no runtime import of the opposite lane's modules.
assert.ok(!/from\s+["'][^"']*invoiceExtraction(?:Knowledge|Skill)/i.test(importKnowledgeSrc));
assert.ok(!/from\s+["'][^"']*invoiceExtraction(?:Knowledge|Skill)/i.test(importSkillSrc));
assert.ok(!/require\(\s*["'][^"']*invoiceExtraction(?:Knowledge|Skill)/i.test(importSkillSrc));

assert.ok(!/from\s+["'][^"']*importExtraction(?:Knowledge|Skill)/i.test(exportKnowledgeSrc));
assert.ok(!/from\s+["'][^"']*importExtraction(?:Knowledge|Skill)/i.test(exportSkillSrc));

// Lane resolver is the only fan-out; provider must use it.
assert.ok(/resolveExtractionSkillByLane/i.test(laneResolverSrc));
assert.ok(/importExtractionSkill/i.test(laneResolverSrc));
assert.ok(/invoiceExtractionSkill/i.test(laneResolverSrc));
assert.ok(/resolveExtractionSkillByLane/i.test(visionProviderSrc));
assert.ok(!/INVOICE_EXTRACTION_SYSTEM_PROMPT/i.test(visionProviderSrc));

const ithalat = resolveExtractionSkillByLane(DeclarationProcessingLane.ITHALAT);
assert.equal(ithalat.lane, DeclarationProcessingLane.ITHALAT);
assert.equal(ithalat.skillVersion, IMPORT_EXTRACTION_SKILL_VERSION);
assert.equal(ithalat.systemPrompt, IMPORT_EXTRACTION_SYSTEM_PROMPT);

const ihracat = resolveExtractionSkillByLane(DeclarationProcessingLane.IHRACAT);
assert.equal(ihracat.lane, DeclarationProcessingLane.IHRACAT);
assert.equal(ihracat.skillVersion, INVOICE_EXTRACTION_SKILL_VERSION);
assert.equal(ihracat.systemPrompt, INVOICE_EXTRACTION_SYSTEM_PROMPT);

const omitted = resolveExtractionSkillByLane(undefined);
assert.equal(omitted.skillVersion, INVOICE_EXTRACTION_SKILL_VERSION);

const other = resolveExtractionSkillByLane(DeclarationProcessingLane.OTHER);
assert.equal(other.skillVersion, INVOICE_EXTRACTION_SKILL_VERSION);

assert.notEqual(ithalat.skillVersion, ihracat.skillVersion);
assert.notEqual(ithalat.systemPrompt, ihracat.systemPrompt);

console.log("verifyImportExtractionSkillContract OK", {
  importKnowledge: IMPORT_EXTRACTION_KNOWLEDGE_VERSION,
  importSkill: IMPORT_EXTRACTION_SKILL_VERSION,
  exportSkill: INVOICE_EXTRACTION_SKILL_VERSION,
  crossImportBlocked: true,
  providerUsesLaneResolver: true,
});
