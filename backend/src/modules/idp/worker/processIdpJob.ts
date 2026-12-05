import { env } from "../../../config/env.js";
import { ProcessingRunModel } from "../domain/processingRun.model.js";
import { ProcessingStage, ProcessingStatus } from "../domain/idp.types.js";
import { UploadedDocumentModel } from "../../documents/document.model.js";
import { extractFromUploaded } from "../../extraction/extraction.service.js";
import { extractInvoiceXml } from "../../extraction/extractors/invoiceXml.extractor.js";
import { LogicalDocumentModel } from "../domain/logicalDocument.model.js";
import { analyzeUploadedPdf } from "../analyzer/pdfAnalyzer.js";
import { enrichCanonicalDocumentWithOcr } from "../analyzer/ocrEnricher.js";
import type { CanonicalDocument } from "../domain/canonicalDocument.types.js";
import { segmentCanonicalDocument } from "../segmenter/documentSegmenter.js";
import type { DocumentSegment } from "../domain/documentSegment.types.js";
import type { SegmentClassification } from "../domain/segmentClassification.types.js";
import { classifyDocumentSegments } from "../classifier/segmentClassifier.js";
import { DocumentType } from "../../../common/enums/documentType.js";
import { extractCandidatesBySegment } from "../candidates/candidateExtractorRegistry.js";
import { resolveCandidatesWithLlm } from "../llm/resolveCandidatesWithLlm.js";
import { CandidateResolutionStatus } from "../domain/candidateResolution.types.js";
import { shouldDeferResolutionReviewToDeclarationAuthority } from "../llm/declarationAuthorityResolutionGate.js";
import { validateResolvedCandidate } from "../validator/documentValidatorRegistry.js";
import { ValidationStatus } from "../domain/validation.types.js";
import { shouldDeferValidationReviewToDeclarationAuthority } from "../validator/declarationAuthorityValidationGate.js";
import { materializeLogicalDocuments } from "../domain/logicalDocumentMaterializer.js";
import { tryOrchestrateDeclarationAfterProcessing } from "../domain/declarationFieldLifecycle.service.js";
import { persistWorkerCandidateExtraction } from "../domain/workerCandidatePersistence.js";
import { upsertModelExtractionArtifact } from "../domain/modelExtractionArtifactPersistence.js";
import { tryOrchestrateDeclarationIntelligenceAfterProcessing } from "../domain/declarationIntelligenceLifecycle.service.js";
import { tryOrchestrateDeclarationLlmAssistAfterProcessing } from "../llm/declarationLlmAssistLifecycle.service.js";
import { tryAssessDeclarationExceptionsAfterProcessing } from "../domain/declarationExceptionLifecycle.service.js";
import { fuseInvoiceVisionIntoWorkerCandidates } from "../llm/invoiceProductionWorkerFusion.js";
import { advanceNewRequestAfterParse } from "../../declarations/newRequestAdvance.service.js";
import { DeclarationModel } from "../../declarations/declaration.model.js";
import {
  CandidateExtractionStatus,
  type CandidateExtractionEnvelope,
} from "../domain/candidateExtraction.types.js";
import { ClassifiedDocumentType } from "../domain/segmentClassification.types.js";
import {
  isIthalatProcessingLane,
  resolveDeclarationProcessingLane,
  type DeclarationProcessingLaneValue,
} from "../domain/declarationProcessingLane.js";
import { summarizeImportLaneRoles } from "../domain/importLaneDocumentRole.js";

function log(event: string, fields: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ event, ...fields }));
}

async function advanceSettledNewRequest(
  companyId: unknown,
  declarationId: unknown,
  jobId: string
): Promise<void> {
  try {
    const moved = await advanceNewRequestAfterParse({
      companyId: String(companyId),
      declarationId: String(declarationId)
    });
    if (moved) log("idp.new-request.advanced", { jobId });
  } catch (error) {
    log("idp.new-request.advance.failed", {
      jobId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

/**
 * canonicalDocument is stored as Schema.Types.Mixed.
 * Mongoose does not reliably detect deep mutations inside Mixed fields,
 * so every canonical-document persistence explicitly marks the field modified.
 */
async function persistCanonicalDocument(
  run: InstanceType<typeof ProcessingRunModel>,
  canonicalDocument: CanonicalDocument
): Promise<void> {
  run.canonicalDocument = canonicalDocument;
  run.markModified("canonicalDocument");
  await run.save();
}

export async function processIdpJob(processingRunId: string, options: { allowCompletedReplay?: boolean } = {}): Promise<void> {
  const jobStartedAt = Date.now();
  const run = await ProcessingRunModel.findById(processingRunId);
  if (!run) throw new Error(`ProcessingRun bulunamadı: ${processingRunId}`);

  // At-least-once delivery may replay a terminal BullMQ job. A completed or
  // cancelled ProcessingRun is immutable from the worker perspective: do not
  // increment attempts, re-extract, or re-run declaration authority lifecycles.
  if (
    run.status === ProcessingStatus.CANCELLED ||
    (run.status === ProcessingStatus.COMPLETED && !options.allowCompletedReplay)
  ) {
    log("idp.job.terminal_replay_skipped", {
      jobId: processingRunId,
      status: run.status,
      attempt: run.attempt
    });
    return;
  }

  run.status = ProcessingStatus.PROCESSING;
  run.currentStage = ProcessingStage.INGEST;
  run.attempt += 1;
  run.startedAt ??= new Date();
  run.completedAt = undefined;
  run.error = undefined;
  await run.save();
  log("idp.job.started", { jobId: processingRunId, attempt: run.attempt });

  const stage = async <T>(name: string, currentStage: string, fn: () => Promise<T>): Promise<T> => {
    const startedAt = Date.now();
    run.currentStage = currentStage;
    await run.save();
    log("idp.stage.started", { jobId: processingRunId, stage: name });

    try {
      const value = await fn();
      log("idp.stage.completed", {
        jobId: processingRunId,
        stage: name,
        durationMs: Date.now() - startedAt
      });
      return value;
    } catch (error) {
      log("idp.stage.failed", {
        jobId: processingRunId,
        stage: name,
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  };

  try {
    const file = await UploadedDocumentModel.findById(run.uploadedFileId);
    if (!file) throw new Error(`UploadedFile bulunamadı: ${run.uploadedFileId}`);

    let canonicalDocument = run.canonicalDocument as CanonicalDocument | undefined;

    if (canonicalDocument?.pages?.length) {
      log("idp.analyze.resumed_from_checkpoint", {
        jobId: processingRunId,
        pageCount: canonicalDocument.pages.length,
        ocrPageCount: canonicalDocument.analysis?.ocrPageCount ?? 0
      });
    } else {
      canonicalDocument = await stage(
        "ANALYZE",
        ProcessingStage.ANALYZE,
        async () => (await analyzeUploadedPdf(file)) ?? undefined
      );

      if (canonicalDocument) await persistCanonicalDocument(run, canonicalDocument);
    }

    let segments = run.segments as DocumentSegment[] | undefined;
    let classifications = run.classifications as SegmentClassification[] | undefined;

    if (canonicalDocument) {

      try {
        canonicalDocument = await stage(
          "OCR_ENRICH",
          ProcessingStage.EXTRACT_CONTENT,
          () =>
            enrichCanonicalDocumentWithOcr(
              file.filePath!,
              canonicalDocument!,
              async (checkpointDocument, completedPages) => {
                await persistCanonicalDocument(run, checkpointDocument);
                log("idp.ocr.checkpoint.persisted", {
                  jobId: processingRunId,
                  completedPages,
                  ocrPageCount: checkpointDocument.analysis.ocrPageCount,
                  ocrWordCount: checkpointDocument.analysis.ocrWordCount
                });
              }
            )
        );
      } catch (error) {
        const visionCanContinue = env.llmEnabled && env.llmVisionEnabled && Boolean(env.llmVisionModel.trim()) && Boolean(file.filePath);
        if (!visionCanContinue) throw error;
        log("idp.ocr.degraded_to_vision", {
          jobId: processingRunId,
          error: error instanceof Error ? error.message : String(error)
        });
      }

      // Persist once more for the zero-target and final-state cases.
      await persistCanonicalDocument(run, canonicalDocument);

      segments = await stage(
        "SEGMENT",
        ProcessingStage.SEGMENT,
        async () => segmentCanonicalDocument(canonicalDocument!)
      );

      run.segments = segments;
      run.markModified("segments");
      await run.save();

      log("idp.segmentation.completed", {
        jobId: processingRunId,
        segmentCount: segments.length,
        segments: segments.map((segment) => ({
          segmentId: segment.segmentId,
          startPage: segment.startPage,
          endPage: segment.endPage,
          boundaryReason: segment.boundaryReason,
          anchor: segment.boundarySignals.anchor
        }))
      });

      classifications = await stage(
        "CLASSIFY",
        ProcessingStage.CLASSIFY,
        async () => classifyDocumentSegments(canonicalDocument!, segments!)
      );
      run.classifications = classifications;
      run.markModified("classifications");
      await run.save();

      const logicalDocuments = await materializeLogicalDocuments({
        companyId: run.companyId,
        declarationId: run.declarationId,
        uploadedFileId: run.uploadedFileId,
        processingRunId: run._id,
        segments,
        classifications
      });
      log("idp.logical_documents.materialized", { jobId: processingRunId, logicalDocumentCount: logicalDocuments.length });

      log("idp.classification.completed", {
        jobId: processingRunId,
        classificationCount: classifications.length,
        classifications: classifications.map((classification) => ({
          segmentId: classification.segmentId,
          documentType: classification.documentType,
          confidence: classification.confidence,
          method: classification.method,
          evidence: classification.evidence
        }))
      });
    }

    const isInvoiceDocument = file.type === DocumentType.INVOICE;
    const isEInvoiceXml = file.type === DocumentType.E_INVOICE_XML;

    const declarationMeta = await DeclarationModel.findById(run.declarationId)
      .select({ "operation.operationType": 1 })
      .lean();
    const processingLane: DeclarationProcessingLaneValue = resolveDeclarationProcessingLane(
      (declarationMeta as { operation?: { operationType?: string } } | null)?.operation?.operationType
    );
    // İthalat paketleri ATR olarak da yüklenebilir; Vision extract yolu açılsın.
    const isIthalatPdfDocument = isIthalatProcessingLane(processingLane)
      && (file.type === DocumentType.INVOICE || file.type === DocumentType.ATR);
    log("idp.lane.resolved", {
      jobId: processingRunId,
      lane: processingLane,
      operationType: (declarationMeta as { operation?: { operationType?: string } } | null)?.operation?.operationType ?? null,
      fileType: file.type,
    });

    if (isIthalatProcessingLane(processingLane) && classifications?.length) {
      log("idp.lane.ithalat.document_roles", {
        jobId: processingRunId,
        roles: summarizeImportLaneRoles(classifications),
      });
    }

    let extractedData: Record<string, unknown>;

    if (isEInvoiceXml) {
      if (isIthalatProcessingLane(processingLane)) {
        // M1: ithalat asla ubl-ihracat-xml-v1 yoluna girmez (XML gelse bile).
        log("idp.lane.ithalat.ubl_ihracat_blocked", { jobId: processingRunId });
        const stubExtraction = ithalatLaneXmlStubExtraction();
        await persistWorkerCandidateExtraction(run, stubExtraction.candidateExtraction);
        extractedData = stubExtraction.data;
        file.extractionStatus = "SUCCESS";
        file.extractedData = extractedData;
        file.parseErrors = [];
        await file.save();
        run.status = ProcessingStatus.COMPLETED;
        run.currentStage = ProcessingStage.EXTRACT_CANDIDATES;
        run.completedAt = new Date();
        await run.save();
        await advanceSettledNewRequest(run.companyId, run.declarationId, processingRunId);
        log("idp.lane.ithalat.ubl_stub_completed", {
          jobId: processingRunId,
          durationMs: Date.now() - jobStartedAt,
        });
        return;
      }
      // UBL e-ihracat: Vision/OCR yok. Deterministik parse + Foundation 6 adayları.
      const xmlExtraction = await stage(
        "CANDIDATE_EXTRACT",
        ProcessingStage.EXTRACT_CANDIDATES,
        () => extractInvoiceXml(file.filePath ?? "")
      );
      // Upload anında pageEnd’siz logical doc oluşmuş olabilir; aynı dosya için tek kayda bağla.
      const logical = await LogicalDocumentModel.findOneAndUpdate(
        {
          companyId: run.companyId,
          declarationId: run.declarationId,
          uploadedFileId: run.uploadedFileId,
          pageStart: 1,
        },
        {
          $set: {
            type: DocumentType.E_INVOICE_XML,
            pageStart: 1,
            pageEnd: 1,
            classificationConfidence: 1,
            classificationMethod: "UPLOAD_DECLARED",
            classificationEvidence: ["e-invoice-xml"],
            sourceProcessingRunId: run._id,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true, sort: { createdAt: 1 } }
      );
      if (logical?._id) {
        await LogicalDocumentModel.deleteMany({
          uploadedFileId: run.uploadedFileId,
          _id: { $ne: logical._id },
        });
      }
      await persistWorkerCandidateExtraction(run, xmlExtraction.candidateExtraction);
      extractedData = xmlExtraction.data;
      log("idp.e_invoice_xml.extracted", {
        jobId: processingRunId,
        lineCount: Array.isArray((xmlExtraction.data as { goodsLines?: unknown[] }).goodsLines)
          ? (xmlExtraction.data as { goodsLines: unknown[] }).goodsLines.length
          : 0,
        invoiceNo: (xmlExtraction.data as { header?: { invoiceNo?: string } }).header?.invoiceNo,
      });
    } else if ((isInvoiceDocument || isIthalatPdfDocument) && canonicalDocument && segments?.length && classifications?.length) {
      let candidateEnvelope = await stage(
        "CANDIDATE_EXTRACT",
        ProcessingStage.EXTRACT_CANDIDATES,
        () => extractCandidatesBySegment(file, canonicalDocument!, segments!, classifications!)
      );

      if (isIthalatProcessingLane(processingLane)) {
        // M4: ithalat Vision — import skill; yalnız INVOICE + ATR segmentleri.
        log("idp.lane.ithalat.import_vision_fusion", { jobId: processingRunId });
        candidateEnvelope = await stage(
          "VISION_CANDIDATE_FUSION",
          ProcessingStage.EXTRACT_CANDIDATES,
          () => fuseInvoiceVisionIntoWorkerCandidates({
            pdfPath: file.filePath!,
            canonicalDocument: canonicalDocument!,
            segments: segments!,
            classifications: classifications!,
            candidateEnvelope,
            forceInvoiceExecution: false,
            processingLane,
            visionDocumentTypes: [ClassifiedDocumentType.INVOICE, ClassifiedDocumentType.ATR],
            visionCheckpoint: run.visionCandidateCheckpoint,
            persistVisionCheckpoint: async (checkpoint) => {
              run.visionCandidateCheckpoint = checkpoint;
              run.markModified("visionCandidateCheckpoint");
              await run.save();
            },
            persistModelExtractionArtifact: async (artifact) => {
              run.modelExtractionArtifacts = upsertModelExtractionArtifact(run.modelExtractionArtifacts, artifact);
              run.markModified("modelExtractionArtifacts");
              await run.save();
            }
          })
        );
      } else {
        candidateEnvelope = await stage(
          "VISION_CANDIDATE_FUSION",
          ProcessingStage.EXTRACT_CANDIDATES,
          () => fuseInvoiceVisionIntoWorkerCandidates({
            pdfPath: file.filePath!,
            canonicalDocument: canonicalDocument!,
            segments: segments!,
            classifications: classifications!,
            candidateEnvelope,
            forceInvoiceExecution: true,
            processingLane,
            visionCheckpoint: run.visionCandidateCheckpoint,
            persistVisionCheckpoint: async (checkpoint) => {
              run.visionCandidateCheckpoint = checkpoint;
              run.markModified("visionCandidateCheckpoint");
              await run.save();
            },
            persistModelExtractionArtifact: async (artifact) => {
              run.modelExtractionArtifacts = upsertModelExtractionArtifact(run.modelExtractionArtifacts, artifact);
              run.markModified("modelExtractionArtifacts");
              await run.save();
            }
          })
        );
      }

      await persistWorkerCandidateExtraction(run, candidateEnvelope);

      log("idp.candidate_extract.completed", {
        jobId: processingRunId,
        results: candidateEnvelope.segments.map((result) => ({
          segmentId: result.segmentId,
          documentType: result.documentType,
          status: result.status,
          extractor: result.extractor,
          pageNumbers: result.pageNumbers,
          genericCandidateAudit: (() => {
            const audit = result.data?.genericCandidateAudit as
              | { mode?: string; validation?: { status?: string; summary?: unknown } }
              | undefined;
            return audit
              ? {
                  mode: audit.mode,
                  status: audit.validation?.status,
                  summary: audit.validation?.summary
                }
              : undefined;
          })()
        }))
      });

      const resolution = await stage(
        "RESOLVE",
        ProcessingStage.RESOLVE,
        async () => resolveCandidatesWithLlm(candidateEnvelope)
      );

      run.resolvedResult = resolution;
      run.markModified("resolvedResult");
      await run.save();

      log("idp.resolve.completed", {
        jobId: processingRunId,
        status: resolution.status,
        strategy: resolution.strategy,
        documentType: resolution.documentType,
        sourceSegmentIds: resolution.sourceSegmentIds,
        issues: resolution.issues.map((issue) => issue.code),
        llmAudit: resolution.llmAudit
      });

      if (resolution.status !== CandidateResolutionStatus.RESOLVED || !resolution.data) {
        const deferredToDeclarationAuthority = shouldDeferResolutionReviewToDeclarationAuthority({
          resolution,
          declarationCandidates: run.declarationCandidates
        });

        if (!deferredToDeclarationAuthority) {
          run.status = ProcessingStatus.REVIEW_REQUIRED;
          run.currentStage = ProcessingStage.RESOLVE;
          run.completedAt = new Date();
          await run.save();

          file.extractionStatus = "MANUAL_REQUIRED";
          file.parseErrors = resolution.issues.map((issue) => issue.message);
          await file.save();
          await advanceSettledNewRequest(run.companyId, run.declarationId, processingRunId);

          log("idp.resolve.review_required", {
            jobId: processingRunId,
            issues: resolution.issues.map((issue) => ({
              code: issue.code,
              segmentIds: issue.segmentIds
            }))
          });
          return;
        }

        log("idp.resolve.deferred_to_declaration_authority", {
          jobId: processingRunId,
          issues: resolution.issues.map((issue) => issue.code)
        });
        extractedData = { candidateExtraction: candidateEnvelope };
      } else {

      const validation = await stage(
        "VALIDATE",
        ProcessingStage.VALIDATE,
        async () => validateResolvedCandidate(resolution)
      );

      run.validationResult = validation;
      run.markModified("validationResult");
      await run.save();

      log("idp.validation.completed", {
        jobId: processingRunId,
        status: validation.status,
        validator: validation.validator,
        errorCount: validation.summary.errorCount,
        warningCount: validation.summary.warningCount,
        issues: validation.issues.map((issue) => ({ code: issue.code, severity: issue.severity, path: issue.path, lineNo: issue.lineNo }))
      });

      if (validation.status !== ValidationStatus.VALID) {
        const deferredToDeclarationAuthority = shouldDeferValidationReviewToDeclarationAuthority({
          validation,
          declarationCandidates: run.declarationCandidates
        });

        if (!deferredToDeclarationAuthority) {
          run.status = ProcessingStatus.REVIEW_REQUIRED;
          run.currentStage = ProcessingStage.VALIDATE;
          run.completedAt = new Date();
          await run.save();
          file.extractionStatus = "MANUAL_REQUIRED";
          file.parseErrors = validation.issues.filter((issue) => issue.severity === "ERROR").map((issue) => issue.message);
          await file.save();
          await advanceSettledNewRequest(run.companyId, run.declarationId, processingRunId);
          log("idp.validation.review_required", { jobId: processingRunId, issues: validation.issues.map((issue) => issue.code) });
          return;
        }

        log("idp.validation.deferred_to_declaration_authority", {
          jobId: processingRunId,
          issues: validation.issues.map((issue) => issue.code)
        });
      }

      extractedData = resolution.data;
      }
    } else if (canonicalDocument && segments?.length && classifications?.length) {
      // Foundation 7.7 allows non-INVOICE document roles with registered segment
      // extractors to contribute declaration-facing evidence without pretending
      // they have an invoice resolver/validator. Unsupported roles persist an
      // empty declaration snapshot and remain available for coverage assessment.
      const candidateEnvelope = await stage(
        "CANDIDATE_EXTRACT",
        ProcessingStage.EXTRACT_CANDIDATES,
        () => extractCandidatesBySegment(file, canonicalDocument!, segments!, classifications!)
      );
      await persistWorkerCandidateExtraction(run, candidateEnvelope);
      log("idp.candidate_extract.completed", {
        jobId: processingRunId,
        results: candidateEnvelope.segments.map((result) => ({
          segmentId: result.segmentId,
          documentType: result.documentType,
          status: result.status,
          extractor: result.extractor,
          pageNumbers: result.pageNumbers,
          reason: result.reason
        }))
      });
      extractedData = { candidateExtraction: candidateEnvelope };
    } else {
      const extracted = await stage(
        "CANDIDATE_EXTRACT",
        ProcessingStage.EXTRACT_CANDIDATES,
        () => extractFromUploaded(file, { canonicalDocument })
      );
      extractedData = extracted.data;
    }

    run.rawExtraction = extractedData;
    run.currentStage = ProcessingStage.FINALIZE;
    run.finalResult = extractedData;
    run.status = ProcessingStatus.COMPLETED;
    run.completedAt = new Date();
    await run.save();

    file.extractedData = extractedData;
    file.extractionStatus = "SUCCESS";
    file.parseErrors = [];
    await file.save();

    log("idp.completed", {
      jobId: processingRunId,
      durationMs: Date.now() - jobStartedAt
    });

    // A completed file may make the whole declaration ready for cross-document
    // resolution. Readiness is evaluated from persisted logical documents/runs;
    // duplicate worker completion is safe because Foundation 6.8 is idempotent.
    try {
      const lifecycle = await tryOrchestrateDeclarationAfterProcessing({
        companyId: run.companyId,
        declarationId: run.declarationId
      });
      log("idp.declaration.lifecycle", { jobId: processingRunId, ...lifecycle });
    } catch (lifecycleError) {
      // File extraction is already durably COMPLETED. Declaration orchestration
      // fails closed independently and must never rewrite that run as FAILED.
      log("idp.declaration.lifecycle.failed", {
        jobId: processingRunId,
        error: lifecycleError instanceof Error ? lifecycleError.message : String(lifecycleError)
      });
    }

    // Foundation 7 intelligence is independently gated by an explicit policy
    // persisted on the declaration. Absence of policy is an intentional skip.
    try {
      const intelligence = await tryOrchestrateDeclarationIntelligenceAfterProcessing({
        companyId: run.companyId,
        declarationId: run.declarationId
      });
      log("idp.declaration.intelligence", { jobId: processingRunId, ...intelligence });
    } catch (intelligenceError) {
      // The file is already COMPLETED and Foundation 6 resolution is independent.
      // Intelligence failures therefore fail closed without rewriting file state.
      log("idp.declaration.intelligence.failed", {
        jobId: processingRunId,
        error: intelligenceError instanceof Error ? intelligenceError.message : String(intelligenceError)
      });
    }

    // Foundation 8 LLM assistance is a separate, explicit opt-in lifecycle.
    // Provider or authority failures never rewrite an already completed file run.
    try {
      const llmAssist = await tryOrchestrateDeclarationLlmAssistAfterProcessing({
        companyId: run.companyId,
        declarationId: run.declarationId
      });
      log("idp.declaration.llm_assist", { jobId: processingRunId, ...llmAssist });
    } catch (llmAssistError) {
      log("idp.declaration.llm_assist.failed", {
        jobId: processingRunId,
        error: llmAssistError instanceof Error ? llmAssistError.message : String(llmAssistError)
      });
    }

    // Foundation 9 exception state runs last because Foundation 8 LLM assistance
    // may legitimately create a newer Foundation 6 authority resolution. This
    // bridge therefore assesses only the final current resolution/intelligence
    // snapshots and never rewrites an already completed file run.
    try {
      const exceptions = await tryAssessDeclarationExceptionsAfterProcessing({
        companyId: run.companyId,
        declarationId: run.declarationId
      });
      log("idp.declaration.exceptions", { jobId: processingRunId, ...exceptions });
    } catch (exceptionError) {
      log("idp.declaration.exceptions.failed", {
        jobId: processingRunId,
        error: exceptionError instanceof Error ? exceptionError.message : String(exceptionError)
      });
    }
    await advanceSettledNewRequest(run.companyId, run.declarationId, processingRunId);
  } catch (error) {
    run.status = ProcessingStatus.FAILED;
    run.error = {
      message: error instanceof Error ? error.message : "IDP processing hatası",
      stack: error instanceof Error ? error.stack : undefined
    };
    run.completedAt = new Date();
    await run.save();
    const failedFile = await UploadedDocumentModel.findById(run.uploadedFileId);
    if (failedFile?.extractionStatus === "PENDING") {
      failedFile.extractionStatus = "FAILED";
      failedFile.parseErrors = [error instanceof Error ? error.message : "IDP processing hatası"];
      await failedFile.save();
    }
    await advanceSettledNewRequest(run.companyId, run.declarationId, processingRunId);
    throw error;
  }
}

/** İthalat + XML: ubl-ihracat parse edilmez; M2+ import XML lane gelene kadar stub. */
function ithalatLaneXmlStubExtraction(): {
  data: Record<string, unknown>;
  candidateExtraction: CandidateExtractionEnvelope;
} {
  const data = {
    header: {},
    parties: {},
    trade: {},
    transport: {},
    packageInfo: {},
    goodsLines: [],
    processingLane: "ithalat",
    importLaneStatus: "xml_extract_pending",
  };
  const candidateExtraction: CandidateExtractionEnvelope = {
    version: "1",
    segments: [{
      segmentId: "ithalat-xml-stub-1",
      documentType: ClassifiedDocumentType.INVOICE,
      status: CandidateExtractionStatus.SKIPPED,
      extractor: "ithalat-lane-stub-v1",
      pageNumbers: [1],
      reason: "ithalat-lane-blocks-ubl-ihracat-xml",
      data,
    }],
  };
  return { data, candidateExtraction };
}
