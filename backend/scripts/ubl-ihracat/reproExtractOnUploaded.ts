import mongoose from "mongoose";
import { env } from "../../src/config/env.js";
import { UploadedDocumentModel } from "../../src/modules/documents/document.model.js";
import { extractInvoiceXml } from "../../src/modules/extraction/extractors/invoiceXml.extractor.js";
import { lookupEvrimFirmaNoByVkn } from "../../src/modules/export-code-tables/evrimVeriTables.js";

async function main() {
  const declarationId = process.argv[2]!;
  await mongoose.connect(env.mongoUri);
  try {
    const docs = await UploadedDocumentModel.find({ declarationId }).lean();
    for (const d of docs) {
      const path = (d as { filePath?: string }).filePath;
      console.log("re-extract", d.fileName, path);
      if (!path) continue;
      const result = await extractInvoiceXml(path);
      const goods = (result.data as { goodsLines?: Array<Record<string, unknown>> }).goodsLines ?? [];
      for (const l of goods.filter((x) => [1, 2, 5, 9].includes(Number(x.lineNo)))) {
        console.log(" fresh EXT", { lineNo: l.lineNo, mfr: l.manufacturerNo, mfrType: l.manufacturerType, origin: l.origin });
      }
      const notes = (result.data as { invoiceNotes?: string[] }).invoiceNotes ?? [];
      const multi = notes.find((n) => /TEST SATIR/i.test(n));
      if (multi) console.log(" multi note JSON", JSON.stringify(multi));
      console.log(" seller lookup sample", lookupEvrimFirmaNoByVkn("9240241537"), "bartek", lookupEvrimFirmaNoByVkn("1421422185", "BARTEK"));
      const fc = (result.data as { fieldCandidates?: Record<string, unknown> }).fieldCandidates;
      const keys = fc ? Object.keys(fc).filter((k) => k.includes("manufacturer")).slice(0, 8) : [];
      console.log(" fresh fc mfr keys", keys);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
