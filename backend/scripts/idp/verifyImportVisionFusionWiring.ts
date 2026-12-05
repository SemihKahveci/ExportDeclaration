/**
 * M4 wiring: ithalat Vision fusion açık; import skill + ATR/INVOICE filtre.
 * Usage: npx tsx backend/scripts/idp/verifyImportVisionFusionWiring.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ClassifiedDocumentType } from "../../src/modules/idp/domain/segmentClassification.types.js";
import { DeclarationProcessingLane } from "../../src/modules/idp/domain/declarationProcessingLane.js";
import { IMPORT_EXTRACTION_FIELDS, IMPORT_EXTRACTION_SKILL_VERSION } from "../../src/modules/idp/llm/importExtractionSkill.js";
import { resolveExtractionSkillByLane } from "../../src/modules/idp/llm/extractionSkillByLane.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

const job = read("src/modules/idp/worker/processIdpJob.ts");
const fusion = read("src/modules/idp/llm/invoiceProductionWorkerFusion.ts");

assert.ok(!/export_vision_fusion_skipped/.test(job), "ithalat Vision skip kaldırılmış olmalı");
assert.ok(/import_vision_fusion/.test(job), "ithalat import vision log olmalı");
assert.ok(/visionDocumentTypes:\s*\[\s*ClassifiedDocumentType\.INVOICE\s*,\s*ClassifiedDocumentType\.ATR\s*\]/.test(job));
assert.ok(/forceInvoiceExecution:\s*false/.test(job), "ithalat blanket force kapalı");
assert.ok(/isIthalatPdfDocument/.test(job));

assert.ok(/IMPORT_EXTRACTION_FIELDS/.test(fusion));
assert.ok(/visionDocumentTypes\?/.test(fusion));
assert.ok(/import-vision-v1/.test(fusion));
assert.ok(/foundation8Active/.test(fusion));
assert.ok(/!isIthalatLane/.test(fusion) || /&& !isIthalatLane/.test(fusion));

const ithalatSkill = resolveExtractionSkillByLane(DeclarationProcessingLane.ITHALAT);
assert.equal(ithalatSkill.skillVersion, IMPORT_EXTRACTION_SKILL_VERSION);
assert.ok(IMPORT_EXTRACTION_FIELDS.includes("goodsLines[].productCode"));
assert.equal(ClassifiedDocumentType.ATR, "ATR");
assert.equal(ClassifiedDocumentType.INVOICE, "INVOICE");

console.log("verifyImportVisionFusionWiring OK", {
  importSkill: IMPORT_EXTRACTION_SKILL_VERSION,
  importFieldCount: IMPORT_EXTRACTION_FIELDS.length,
  atrInvoiceFilter: true,
  foundation8OffOnIthalat: true,
});
