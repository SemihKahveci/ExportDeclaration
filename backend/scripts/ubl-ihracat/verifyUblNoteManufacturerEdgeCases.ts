import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseUblIhracatInvoiceXml } from "../../src/modules/extraction/ubl/ublIhracatInvoice.parser.js";
import {
  applyManufacturerRules,
  extractSatirManufacturerAssignments,
  parseSatirNumberList,
} from "../../src/modules/extraction/ubl/ublIhracatNoteRules.js";
import { ublParsedToExtractedData } from "../../src/modules/extraction/ubl/ublIhracatFieldCandidates.js";
import type { UblParsedInvoice } from "../../src/modules/extraction/ubl/ublIhracatInvoice.types.js";

const fixtures = path.resolve(process.cwd(), "backend/scripts/ubl-ihracat/fixtures");

const VKN_TO_EVRIM: Record<string, number> = {
  "3330031641": 3401,
  "8590055899": 3501,
  "1421422185": 3212,
};

function lookup(taxNo: string): number | undefined {
  return VKN_TO_EVRIM[taxNo];
}

function load(name: string): string {
  return fs.readFileSync(path.join(fixtures, name), "utf8");
}

function extract(name: string, senderEvrimId = 3206) {
  const parsed = parseUblIhracatInvoiceXml(load(name));
  const lines = applyManufacturerRules(parsed, { senderEvrimId, lookupManufacturer: lookup });
  const data = ublParsedToExtractedData(parsed, { senderEvrimId, lookupManufacturer: lookup });
  return { parsed, lines, data };
}

// --- helpers ---
assert.deepEqual(parseSatirNumberList("2 VE 5"), [2, 5]);
assert.deepEqual(parseSatirNumberList("1.2.3"), [1, 2, 3]);
{
  const map = extractSatirManufacturerAssignments(
    "2 VE 5. SATIRDAKİ ÜRÜNLER BARTEK ELEKTRİK SİSTEMLERİ SAN. VE TİC. A.Ş.'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 1421422185"
  );
  assert.equal(map.get(2)?.taxNo, "1421422185");
  assert.equal(map.get(5)?.taxNo, "1421422185");
  assert.equal(map.has(9), false);
}

const runPhase = String(process.env.UBL_NOTE_PHASE ?? "2").toLowerCase();

// --- Madde 2: TEST-9 ---
if (runPhase === "2" || runPhase === "all" || runPhase === "1") {
  const { lines } = extract("TEST-9-liste.xml");
  assert.equal(lines.find((l) => l.lineNo === 2)?.manufacturerNo, 3212);
  assert.equal(lines.find((l) => l.lineNo === 5)?.manufacturerNo, 3212);
  assert.equal(lines.find((l) => l.lineNo === 9)?.manufacturerType, "I");
  // Satır 9 TR ama listede yok → firma no boş (gönderen/BARTEK çıkarımı yok)
  assert.equal(lines.find((l) => l.lineNo === 9)?.manufacturerNo, undefined);
  console.log("Madde 2 OK");
}

// --- Madde 1: tek başına + birleşik yanlış yol vs korunan extract ---
if (runPhase === "1" || runPhase === "all") {
  const alone = extract("TEST-7-eltas.xml");
  assert.equal(alone.lines.find((l) => l.lineNo === 1)?.manufacturerNo, 3401);

  const a8 = extract("TEST-8-astor.xml");
  const a7 = extract("TEST-7-eltas.xml");
  assert.equal(a8.lines.find((l) => l.lineNo === 1)?.manufacturerNo, 3501);
  assert.equal(a7.lines.find((l) => l.lineNo === 1)?.manufacturerNo, 3401);

  // Korunan yol: extract manufacturerNo satırla birlikte kaydırılır (yeniden kural yok)
  const preserved = [
    ...a8.lines.map((l, i) => ({ ...l, lineNo: i + 1 })),
    ...a7.lines.map((l, i) => ({ ...l, lineNo: a8.lines.length + i + 1 })),
  ];
  const eltasLine = a8.lines.length + 1;
  assert.equal(preserved.find((l) => l.lineNo === eltasLine)?.manufacturerNo, 3401);
  assert.equal(preserved.find((l) => l.lineNo === 1)?.manufacturerNo, 3501);

  // Yanlış yol: birleşik not + global satır → ELTAŞ satırı sender'a düşer (regresyon alarmı)
  const mergedNotes = [...a8.parsed.invoiceNotes, ...a7.parsed.invoiceNotes];
  const fakeInvoice: UblParsedInvoice = {
    ...a8.parsed,
    invoiceNotes: mergedNotes,
    goodsLines: preserved.map(({ manufacturerNo: _a, manufacturerType: _b, ...rest }) => rest),
  };
  const reapplied = applyManufacturerRules(fakeInvoice, {
    senderEvrimId: 3206,
    lookupManufacturer: lookup,
  });
  assert.notEqual(
    reapplied.find((l) => l.lineNo === eltasLine)?.manufacturerNo,
    3401,
    "birleşik not + global satır ELTAŞ'ı bozar — production bu yolu kullanmamalı"
  );
  console.log("Madde 1 OK");
}

// --- Madde 3: note sadakati ---
if (runPhase === "3" || runPhase === "all") {
  const { parsed } = extract("TEST-2-cok-satirli-not.xml");
  const multi = parsed.invoiceNotes.find((n) => /TEST SATIR/i.test(n));
  assert.ok(multi, "çok satırlı not olmalı");
  assert.ok(multi!.includes("\n"), "LF korunmalı");
  assert.ok(parsed.invoiceNotes.some((n) => n.includes("#DOVIZ")), "#DOVIZ saklanmalı");
  assert.ok(parsed.invoiceNotes.some((n) => n.trim() === "OK"), "kısa OK notu saklanmalı");
  console.log("Madde 3 OK");
}

console.log(`verifyUblNoteManufacturerEdgeCases OK (phase=${runPhase})`);
