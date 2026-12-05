/**
 * M4 smoke (Spark yok): Erpilic invoice+ATR paketinde segment classify.
 * Usage:
 *   npx tsx backend/scripts/idp/verifyImportPackageClassifySmoke.ts
 *   IMPORT_PACKAGE_PDF="C:\\path\\to\\package.pdf" npx tsx ...
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { analyzePdfPath } from "../../src/modules/idp/analyzer/pdfAnalyzer.js";
import { segmentCanonicalDocument } from "../../src/modules/idp/segmenter/documentSegmenter.js";
import { classifyDocumentSegments } from "../../src/modules/idp/classifier/segmentClassifier.js";
import { ClassifiedDocumentType } from "../../src/modules/idp/domain/segmentClassification.types.js";
import {
  ImportLaneDocumentRole,
  importLaneDocumentRole,
} from "../../src/modules/idp/domain/importLaneDocumentRole.js";

async function main() {
  const defaultPdf = path.resolve(
    "C:\\Users\\Semih\\Desktop\\ExportDeclaration\\Faturalar\\set invoice atr 10203688 - 3708759 - sh 32814 - er pilic (1).pdf"
  );
  const pdfPath = process.env.IMPORT_PACKAGE_PDF?.trim() || defaultPdf;

  assert.ok(fs.existsSync(pdfPath), `PDF yok: ${pdfPath}`);

  const canonical = await analyzePdfPath(pdfPath, { fileName: path.basename(pdfPath) });
  const textChars = canonical.pages.reduce(
    (sum, page) => sum + String(page.nativeText || page.ocrText || "").trim().length,
    0
  );

  // Scanned packages (Erpilic) have no native text until OCR; without OCR classify is UNKNOWN.
  if (textChars < 80) {
    console.log("verifyImportPackageClassifySmoke DEFERRED_NEEDS_OCR", {
      pdf: path.basename(pdfPath),
      pageCount: canonical.pageCount,
      textChars,
      note: "Spark+worker OCR sonrası ATR/INVOICE classify + Vision live verify",
    });
    return;
  }

  const segments = segmentCanonicalDocument(canonical);
  const classifications = classifyDocumentSegments(canonical, segments);

  const roles = classifications.map((c) => ({
    segmentId: c.segmentId,
    documentType: c.documentType,
    role: importLaneDocumentRole(c.documentType),
    confidence: c.confidence,
    evidence: c.evidence.slice(0, 5),
    pages: segments.find((s) => s.segmentId === c.segmentId)?.pageNumbers ?? [],
  }));

  const hasInvoice = roles.some((r) => r.role === ImportLaneDocumentRole.COMMERCIAL_INVOICE);
  const hasAtr = roles.some((r) => r.role === ImportLaneDocumentRole.ATR);

  assert.ok(hasInvoice, `commercial invoice segment beklenirdi: ${JSON.stringify(roles)}`);
  assert.ok(hasAtr, `ATR segment beklenirdi: ${JSON.stringify(roles)}`);
  assert.ok(
    roles.some((r) => r.documentType !== ClassifiedDocumentType.UNKNOWN),
    "classify totally unknown package"
  );

  console.log("verifyImportPackageClassifySmoke OK", {
    pdf: path.basename(pdfPath),
    pageCount: canonical.pageCount,
    segmentCount: segments.length,
    roles,
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
