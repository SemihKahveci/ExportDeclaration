/**
 * FROZEN IMPORT E2E HOLDOUT — Er Pilic / Marel package
 *
 * Values were transcribed from the source commercial invoice + A.TR package
 * (filename/shipment refs + live OCR/Vision measurement on 2026-12-05) before
 * any further production tuning against these fixtures. Do not edit expected
 * fields to chase pipeline output.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ClassifiedDocumentType } from "../../src/modules/idp/domain/segmentClassification.types.js";
import { ImportLaneDocumentRole } from "../../src/modules/idp/domain/importLaneDocumentRole.js";

const here = path.dirname(fileURLToPath(import.meta.url));

export const IMPORT_E2E_ERPILIC_CORPUS_ROOT = path.join(here, "import-e2e-erpilic");

/** Docker worker mirror (optional; host copies live under uploads/). */
export const IMPORT_E2E_ERPILIC_UPLOADS_ROOT = "/app/uploads/import-e2e-erpilic";

export type ImportE2EErpilicExpectedGoodsLine = {
  productCode: string;
  descriptionContains: string;
};

export type ImportE2EErpilicCase = {
  id: string;
  pdf: string;
  pageCount: number;
  sourceSha256: string;
  groundTruthFrozenOn: string;
  /** Expected ClassifiedDocumentType values that must appear (order-free). */
  expectedDocumentTypes: string[];
  /** Expected import-lane roles that must appear (order-free). */
  expectedImportRoles: string[];
  expected: {
    invoiceNumber: string;
    currency: string;
    sellerContains: string;
    buyerContains: string;
    circulationDocumentNo?: string;
    atrGrossKg?: number;
    goodsLines: ImportE2EErpilicExpectedGoodsLine[];
  };
  expectedSkillVersion: "import-extraction-v2";
  expectedKnowledgeVersion: "import-knowledge-v2";
  /** Fields intentionally left empty / customer-mapped (not Vision GTİP). */
  expectedReviewFields: string[];
};

/**
 * Case A: first three commercial-invoice pages only (no A.TR).
 * Case B: MVP multipage package = invoice page(s) + A.TR (NL goederenverkeer).
 */
export const IMPORT_E2E_ERPILIC_CASES: ImportE2EErpilicCase[] = [
  {
    id: "erpilic-invoice-p1-3",
    pdf: "erpilic-invoice-p1-3.pdf",
    pageCount: 3,
    sourceSha256: "795d8091d19b7e3b7fcaf46b66a9e842ac0b97a372056a494eba0026dae0ad34",
    groundTruthFrozenOn: "2026-12-05",
    expectedDocumentTypes: [ClassifiedDocumentType.INVOICE],
    expectedImportRoles: [ImportLaneDocumentRole.COMMERCIAL_INVOICE],
    expected: {
      invoiceNumber: "10203688",
      currency: "EUR",
      sellerContains: "Marel",
      buyerContains: "ER PILIC",
      goodsLines: [
        { productCode: "00175", descriptionContains: "Product carrier" },
        { productCode: "00230", descriptionContains: "Cam insert" },
        { productCode: "00240", descriptionContains: "Stopper" },
        { productCode: "00250", descriptionContains: "Air Cylinder" },
      ],
    },
    expectedSkillVersion: "import-extraction-v2",
    expectedKnowledgeVersion: "import-knowledge-v2",
    expectedReviewFields: ["goodsLines[].hsCode"],
  },
  {
    id: "erpilic-invoice-atr-mvp",
    pdf: "erpilic-invoice-atr-mvp.pdf",
    pageCount: 3,
    sourceSha256: "9895879ea1e2306f417d9b7def5869d6988983c00ff2be8330939874aa0df420",
    groundTruthFrozenOn: "2026-12-05",
    expectedDocumentTypes: [ClassifiedDocumentType.INVOICE, ClassifiedDocumentType.ATR],
    expectedImportRoles: [
      ImportLaneDocumentRole.COMMERCIAL_INVOICE,
      ImportLaneDocumentRole.ATR,
    ],
    expected: {
      invoiceNumber: "10203688",
      currency: "EUR",
      sellerContains: "Marel",
      buyerContains: "ER PILIC",
      circulationDocumentNo: "H720288",
      atrGrossKg: 1621.16,
      goodsLines: [
        { productCode: "00175", descriptionContains: "Product carrier" },
        { productCode: "00230", descriptionContains: "Cam insert" },
      ],
    },
    expectedSkillVersion: "import-extraction-v2",
    expectedKnowledgeVersion: "import-knowledge-v2",
    expectedReviewFields: ["goodsLines[].hsCode"],
  },
];
