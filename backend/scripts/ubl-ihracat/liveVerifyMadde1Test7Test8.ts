/**
 * Live Docker: TEST-8 + TEST-7 — belge-yerel imalatçı.
 * Extract her XML için ayrı; satırlar kaydırılınca manufacturerNo korunmalı.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { extractInvoiceXml } from "../../src/modules/extraction/extractors/invoiceXml.extractor.js";
import { lookupEvrimFirmaNoByVkn } from "../../src/modules/export-code-tables/evrimVeriTables.js";

const fixtures = path.resolve(process.cwd(), "backend/scripts/ubl-ihracat/fixtures");

async function extractFile(name: string) {
  const src = path.join(fixtures, name);
  const tmp = path.join(os.tmpdir(), `ubl-${name}`);
  fs.copyFileSync(src, tmp);
  try {
    return await extractInvoiceXml(tmp);
  } finally {
    fs.unlinkSync(tmp);
  }
}

function linesOf(data: Record<string, unknown>) {
  const goods = data.goodsLines;
  assert.ok(Array.isArray(goods));
  return goods as Array<{
    lineNo?: number;
    origin?: string;
    manufacturerNo?: number;
    invoiceNo?: string;
  }>;
}

async function main() {
  const eltas = lookupEvrimFirmaNoByVkn("3330031641", "ELTAŞ");
  const astor = lookupEvrimFirmaNoByVkn("8590055899", "ASTOR");
  console.log("Evrim lookup", { eltas, astor });
  assert.ok(eltas != null, "ELTAŞ VKN bulunmalı");
  assert.ok(astor != null, "ASTOR VKN bulunmalı");

  const doc8 = await extractFile("TEST-8-astor.xml");
  const doc7 = await extractFile("TEST-7-eltas.xml");
  const lines8 = linesOf(doc8.data as Record<string, unknown>);
  const lines7 = linesOf(doc7.data as Record<string, unknown>);

  assert.equal(lines8.find((l) => l.lineNo === 1)?.manufacturerNo, astor, "TEST-8 satır1 ASTOR");
  assert.equal(lines7.find((l) => l.lineNo === 1)?.manufacturerNo, eltas, "TEST-7 satır1 ELTAŞ tek başına");

  // Multi-invoice stack simülasyonu: index kaydır, manufacturer koru (yeniden note kuralı yok)
  const stacked = [
    ...lines8.map((l, i) => ({ ...l, lineNo: i + 1 })),
    ...lines7.map((l, i) => ({ ...l, lineNo: lines8.length + i + 1 })),
  ];
  const eltasGlobal = lines8.length + 1;
  assert.equal(stacked.find((l) => l.lineNo === 1)?.manufacturerNo, astor);
  assert.equal(stacked.find((l) => l.lineNo === eltasGlobal)?.manufacturerNo, eltas);

  console.log("stacked check", {
    line1: stacked.find((l) => l.lineNo === 1)?.manufacturerNo,
    eltasLine: eltasGlobal,
    eltasMfr: stacked.find((l) => l.lineNo === eltasGlobal)?.manufacturerNo,
  });
  console.log("liveVerifyMadde1Test7Test8 OK");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
