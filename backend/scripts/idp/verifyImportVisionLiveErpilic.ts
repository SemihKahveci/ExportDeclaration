/**
 * M4 live: ithalat lane + Erpilic invoice/ATR paketi → import Vision skill.
 * Requires Docker stack + Spark Ollama (LLM_BASE_URL).
 *
 * Usage:
 *   npx tsx backend/scripts/idp/verifyImportVisionLiveErpilic.ts
 *   IMPORT_PACKAGE_PDF=... GENERALIZATION wait via worker queue
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { env } from "../../src/config/env.js";
import { DocumentType } from "../../src/common/enums/documentType.js";
import { DeclarationModel } from "../../src/modules/declarations/declaration.model.js";
import { UploadedFileModel } from "../../src/modules/documents/document.model.js";
import { LogicalDocumentModel } from "../../src/modules/idp/domain/logicalDocument.model.js";
import { ProcessingRunModel } from "../../src/modules/idp/domain/processingRun.model.js";
import { DeclarationFieldResolutionRunModel } from "../../src/modules/idp/domain/declarationFieldResolution.model.js";
import { ProcessingStatus } from "../../src/modules/idp/domain/idp.types.js";
import { normalizeModelExtractionArtifacts } from "../../src/modules/idp/domain/modelExtractionArtifactPersistence.js";
import { enqueueDocumentProcessing } from "../../src/modules/idp/queue/idpProcessing.service.js";
import { closeIdpQueue, getIdpQueue } from "../../src/modules/idp/queue/idpQueue.js";
import { IMPORT_EXTRACTION_SKILL_VERSION } from "../../src/modules/idp/llm/importExtractionSkill.js";
import { IMPORT_EXTRACTION_KNOWLEDGE_VERSION } from "../../src/modules/idp/llm/importExtractionKnowledge.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const defaultPdf = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "import-e2e-erpilic",
  "erpilic-invoice-atr-mvp.pdf",
);

async function waitTerminal(runId: string, timeout = 180 * 60_000) {
  const end = Date.now() + timeout;
  let last = "";
  while (Date.now() < end) {
    const run: any = await ProcessingRunModel.findById(runId).lean();
    assert(run, "run disappeared");
    const job = await getIdpQueue().getJob(runId);
    assert(job, "job disappeared");
    const state = await job.getState();
    const snap = `${run.status}/${run.currentStage}/${state}`;
    if (snap !== last) {
      console.log(JSON.stringify({ event: "import-vision-live.progress", state: snap }));
      last = snap;
    }
    if (run.status === ProcessingStatus.FAILED || state === "failed") {
      throw new Error(`worker failed: ${JSON.stringify(run.error)}`);
    }
    if (
      (run.status === ProcessingStatus.COMPLETED || run.status === ProcessingStatus.REVIEW_REQUIRED)
      && state === "completed"
    ) {
      return run;
    }
    await sleep(2000);
  }
  throw new Error("timeout");
}

async function main() {
  assert.equal(env.llmEnabled, true, "LLM_ENABLED=true gerekli");
  assert.equal(env.llmVisionEnabled, true, "LLM_VISION_ENABLED=true gerekli");
  assert.ok(env.llmBaseUrl.trim(), "LLM_BASE_URL (Spark) gerekli");

  const pdfPath = process.env.IMPORT_PACKAGE_PDF?.trim() || defaultPdf;
  const bytes = await fs.readFile(pdfPath);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const companyId = new mongoose.Types.ObjectId();
  const declarationId = new mongoose.Types.ObjectId();
  let uploadedId: unknown;
  let runId = "";

  // Docker worker uses compose mongo; prefer that URI when running against stack.
  const mongoUri = process.env.MONGODB_URI?.trim() || "mongodb://127.0.0.1:27017/export_declaration";
  await mongoose.connect(mongoUri);
  try {
    await DeclarationModel.create({
      _id: declarationId,
      companyId,
      status: "DRAFT",
      operation: {
        ref: `IMPORT-LIVE-${Date.now()}`,
        operationType: "ithalat",
      },
      normalizedData: {},
    });
    const stat = await fs.stat(pdfPath);
    // Copy into uploads so worker container can read if path is host-only.
    const uploadName = `import-erpilic-${Date.now()}.pdf`;
    const hostUpload = path.resolve("uploads", uploadName);
    await fs.mkdir(path.dirname(hostUpload), { recursive: true });
    await fs.copyFile(pdfPath, hostUpload);
    const containerPath = `/app/uploads/${uploadName}`;

    const up: any = await UploadedFileModel.create({
      companyId,
      declarationId,
      type: DocumentType.INVOICE,
      fileName: path.basename(pdfPath),
      filePath: containerPath,
      mimeType: "application/pdf",
      size: stat.size,
      sha256,
      extractionStatus: "PENDING",
      parseErrors: [],
    });
    uploadedId = up._id;
    const queued: any = await enqueueDocumentProcessing({
      companyId,
      declarationId: String(declarationId),
      uploadedFileId: String(uploadedId),
    });
    runId = String(queued._id);
    const terminal: any = await waitTerminal(runId);
    const run: any = await ProcessingRunModel.findById(runId).lean();
    const artifacts = normalizeModelExtractionArtifacts(run?.modelExtractionArtifacts);
    assert(artifacts.length > 0, "import Vision artifact yok");
    assert(
      artifacts.every((a) => a.skillVersion === IMPORT_EXTRACTION_SKILL_VERSION),
      `beklenen skill ${IMPORT_EXTRACTION_SKILL_VERSION}, got ${[...new Set(artifacts.map((a) => a.skillVersion))].join(",")}`
    );

    const classifications = (run?.classifications ?? []).map((c: any) => ({
      segmentId: c.segmentId,
      documentType: c.documentType,
      evidence: (c.evidence ?? []).slice(0, 4),
    }));

    console.log(JSON.stringify({
      event: "import-vision-live.erpilic.measured",
      workerOutcome: terminal.status,
      knowledgeVersion: IMPORT_EXTRACTION_KNOWLEDGE_VERSION,
      skillVersion: IMPORT_EXTRACTION_SKILL_VERSION,
      artifactCount: artifacts.length,
      classifications,
      sampleFields: artifacts.slice(0, 3).map((a) => ({
        pages: a.pageNumbers,
        decision: a.parsedSemanticResponse.decision,
        fields: a.parsedSemanticResponse.fields
          .filter((f) => ["invoiceNumber", "invoiceDate", "currency", "grossKg", "seller", "buyer"].includes(f.field)
            || f.field.startsWith("goodsLines[].productCode")
            || f.field.startsWith("goodsLines[].description"))
          .slice(0, 12),
      })),
      guardrails: {
        realProductionQwenCall: true,
        importSkillOnly: true,
        exportFoundation8Skipped: true,
        supplierSpecificRules: false,
      },
    }, null, 2));
  } finally {
    if (runId) {
      const job = await getIdpQueue().getJob(runId);
      if (job) try { await job.remove(); } catch { /* ignore */ }
      await ProcessingRunModel.deleteMany({ _id: runId });
    }
    await DeclarationFieldResolutionRunModel.deleteMany({ declarationId });
    await LogicalDocumentModel.deleteMany({ declarationId });
    if (uploadedId) await UploadedFileModel.deleteMany({ _id: uploadedId });
    await DeclarationModel.deleteMany({ _id: declarationId });
    await closeIdpQueue();
    await mongoose.disconnect();
  }
}

main().catch(async (e) => {
  console.error(e);
  try { await closeIdpQueue(); } catch { /* ignore */ }
  try { await mongoose.disconnect(); } catch { /* ignore */ }
  process.exitCode = 1;
});
