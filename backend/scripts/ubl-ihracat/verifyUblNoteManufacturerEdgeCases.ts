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
  assert.equal(lines.find((l) => l.lineNo === 9)?.manufacturerType, "T");
  // Satır 9 TR ama listede yok → firma no boş (gönderen/BARTEK çıkarımı yok)
  assert.equal(lines.find((l) => l.lineNo === 9)?.manufacturerNo, undefined);
  console.log("Madde 2 OK");
}

// --- Kural 2.2 / 2.3: tedarikçi = gönderen → T; "tarafımızca imal" → tip boş + gönderen ---
if (runPhase === "2" || runPhase === "all" || runPhase === "1") {
  const SENDER = 3206;
  const senderLookup = (taxNo: string) => (taxNo === "9990001112" ? SENDER : lookup(taxNo));
  const base = (notes: string[], lines: Array<Partial<UblParsedInvoice["goodsLines"][number]>>): UblParsedInvoice => ({
    invoiceNotes: notes,
    seller: { name: "GÖNDEREN A.Ş.", taxNo: "9990001112" },
    goodsLines: lines.map((l, i) => ({ lineNo: i + 1, origin: "TÜRKİYE", ...l })),
  });
  const run = (inv: UblParsedInvoice) =>
    applyManufacturerRules(inv, { senderEvrimId: SENDER, lookupManufacturer: senderLookup });

  // 2.2 — satır listesi, tedarikçi VKN = gönderen VKN
  const r22 = run(base(
    ["1. SATIRDAKİ ÜRÜNLER GÖNDEREN A.Ş.'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 9990001112",
     "2. SATIRDAKİ ÜRÜNLER BARTEK ELEKTRİK A.Ş.'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 1421422185"],
    [{}, {}, {}],
  ));
  assert.equal(r22[0]?.manufacturerType, "T");
  assert.equal(r22[0]?.manufacturerNo, SENDER);
  assert.equal(r22[1]?.manufacturerType, "T");
  assert.equal(r22[1]?.manufacturerNo, 3212);
  assert.equal(r22[2]?.manufacturerType, "T");
  assert.equal(r22[2]?.manufacturerNo, undefined);

  // 2.3 — genel ifade → tüm TR satırlar tip boş + gönderen; yabancı menşe T + gönderen değişmez
  const r23 = run(base(["ÜRÜNLER TARAFIMIZCA İMAL EDİLMİŞTİR."], [{}, { origin: "ALMANYA" }]));
  assert.equal(r23[0]?.manufacturerType, undefined);
  assert.equal(r23[0]?.manufacturerNo, SENDER);
  assert.equal(r23[1]?.manufacturerType, "T");
  assert.equal(r23[1]?.manufacturerNo, SENDER);

  // 2.3 — satıra özel ifade; diğer satır tedarikçi kuralında kalır
  const r23s = run(base(
    ["1. SATIRDAKİ ÜRÜNLER FİRMAMIZCA ÜRETİLMİŞTİR. 2. SATIRDAKİ ÜRÜNLER BARTEK ELEKTRİK A.Ş.'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 1421422185"],
    [{}, {}],
  ));
  assert.equal(r23s[0]?.manufacturerType, undefined);
  assert.equal(r23s[0]?.manufacturerNo, SENDER);
  assert.equal(r23s[1]?.manufacturerType, "T");
  assert.equal(r23s[1]?.manufacturerNo, 3212);

  // 2.3 — kalem notunda
  const r23l = run(base([], [{ lineNote: "Tarafımızca imal edilmiştir" }, {}]));
  assert.equal(r23l[0]?.manufacturerType, undefined);
  assert.equal(r23l[0]?.manufacturerNo, SENDER);
  assert.equal(r23l[1]?.manufacturerType, "T");
  assert.equal(r23l[1]?.manufacturerNo, undefined);
  // 2.2 — VKN yazmadan gönderen tedarikçi (vekmar-1/2/3 fixture’ları)
  const vk = (name: string) => {
    const parsed = parseUblIhracatInvoiceXml(load(name));
    return applyManufacturerRules(parsed, { senderEvrimId: SENDER, lookupManufacturer: lookup })
      .map((l) => [l.manufacturerType ?? "", l.manufacturerNo ?? ""]);
  };
  assert.deepEqual(vk("vekmar-1-tarafimizca-tedarik.xml"), [["T", SENDER], ["T", ""]]);
  assert.deepEqual(vk("vekmar-2-urunlerde-tedarikciyiz.xml"), [["T", SENDER], ["T", SENDER]]);
  assert.deepEqual(vk("vekmar-3-tedarikci-unvan.xml"), [["T", SENDER], ["T", SENDER]]);

  // Başka firma tedarikçi (VKN yok) → gönderen yazılmaz
  const other = run(base(["TEDARİKÇİ: BARTEK ELEKTRİK SİSTEMLERİ A.Ş."], [{}]));
  assert.equal(other[0]?.manufacturerNo, undefined);
  // Benzer ama farklı unvan → gönderen değil
  const similar = run(base(["TEDARİKÇİ: GÖNDERENLER PLASTİK A.Ş."], [{}]));
  assert.equal(similar[0]?.manufacturerNo, undefined);
  // Satıra özel VKN, genel "tedarikçiyiz"den önceliklidir
  const mixed = run(base(
    ["2. SATIRDAKİ ÜRÜNLER BARTEK ELEKTRİK A.Ş.'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 1421422185", "ÜRÜNLERDE TEDARİKÇİYİZ."],
    [{}, {}],
  ));
  assert.equal(mixed[0]?.manufacturerNo, SENDER);
  assert.equal(mixed[1]?.manufacturerNo, 3212);
  // "… 'DEN TEDARİK" + satıcı unvanı, satıra özel
  const byName = run(base(["1. SATIRDAKİ ÜRÜNLER GÖNDEREN A.Ş.'DEN TEDARİK EDİLMİŞTİR."], [{}, {}]));
  assert.equal(byName[0]?.manufacturerNo, SENDER);
  assert.equal(byName[1]?.manufacturerNo, undefined);
  console.log("Kural 2.2/2.3 OK");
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
