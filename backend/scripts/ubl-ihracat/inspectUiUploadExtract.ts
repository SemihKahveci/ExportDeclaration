/**
 * Inspect extractedData vs normalizedData after live UI-path upload.
 * Usage: npx tsx backend/scripts/ubl-ihracat/inspectUiUploadExtract.ts <declarationId>
 */
import mongoose from "mongoose";
import { env } from "../../src/config/env.js";
import { DeclarationModel } from "../../src/modules/declarations/declaration.model.js";
import { UploadedDocumentModel } from "../../src/modules/documents/document.model.js";

async function main() {
  const declarationId = process.argv[2];
  if (!declarationId) throw new Error("declarationId required");

  await mongoose.connect(env.mongoUri);
  try {
    const decl = await DeclarationModel.findById(declarationId).lean();
    const docs = await UploadedDocumentModel.find({ declarationId }).lean();
    console.log("declaration", declarationId, "status", decl?.status);
    const normLines = (decl?.normalizedData as { goodsLines?: Array<Record<string, unknown>> } | undefined)?.goodsLines ?? [];
    console.log("normalized goodsLines", normLines.length);
    for (const l of normLines.filter((x) => [1, 2, 5, 9].includes(Number(x.lineNo)) || x.manufacturerType === "I")) {
      console.log(" NORM", { lineNo: l.lineNo, mfr: l.manufacturerNo, mfrType: l.manufacturerType, origin: l.origin, invoiceNo: l.invoiceNo });
    }
    const normNotes = (decl?.normalizedData as { invoiceNotes?: unknown } | undefined)?.invoiceNotes;
    console.log("normalized invoiceNotes", JSON.stringify(normNotes));

    for (const d of docs) {
      console.log("\nDOC", d.fileName, "extractionStatus", d.extractionStatus, "type", d.type);
      const data = (d as { extractedData?: Record<string, unknown> }).extractedData ?? {};
      const goods = (data.goodsLines as Array<Record<string, unknown>> | undefined)
        ?? ((data.data as Record<string, unknown> | undefined)?.goodsLines as Array<Record<string, unknown>> | undefined)
        ?? [];
      console.log(" extracted goodsLines", goods.length);
      for (const l of goods.filter((x) => [1, 2, 5, 9].includes(Number(x.lineNo)))) {
        console.log("  EXT", { lineNo: l.lineNo, mfr: l.manufacturerNo, mfrType: l.manufacturerType, origin: l.origin });
      }
      const notes = data.invoiceNotes ?? (data.data as Record<string, unknown> | undefined)?.invoiceNotes;
      console.log(" extracted invoiceNotes", JSON.stringify(notes));
      const fc = data.fieldCandidates as Record<string, unknown> | undefined;
      const mfrKeys = fc
        ? Object.keys(fc).filter((k) => k.includes("manufacturer")).slice(0, 12)
        : [];
      console.log(" fieldCandidates manufacturer keys", mfrKeys);
      for (const k of mfrKeys.slice(0, 6)) {
        console.log("  ", k, JSON.stringify(fc?.[k]).slice(0, 200));
      }
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
