/**
 * İthalat müşteri↔gönderici CSV resource contract.
 * Usage: npx tsx backend/scripts/idp/verifyIthalatMusteriGondericiTables.ts
 */
import assert from "node:assert/strict";
import {
  listIthalatGondericiByMusteriAdi,
  loadIthalatMusteriGondericiTables,
  normalizeIthalatMusteriAdi,
  resetIthalatMusteriGondericiCache,
  resolveIthalatMusteriGondericiCsvPath,
} from "../../src/modules/export-code-tables/ithalatMusteriGondericiTables.js";

resetIthalatMusteriGondericiCache();
const csvPath = resolveIthalatMusteriGondericiCsvPath();
assert.ok(csvPath, "ithalat-musteri-gonderici.csv bulunamadı (backend/data/evrim)");

const tables = loadIthalatMusteriGondericiTables();
assert.ok(tables);
assert.ok(tables!.rows.length >= 800, `beklenen ~863 satır, got ${tables!.rows.length}`);
assert.ok(tables!.byMusteriAdi.size >= 150, `beklenen ~180 müşteri, got ${tables!.byMusteriAdi.size}`);
assert.ok(tables!.byMusteriNo.size >= 150);

const adin = listIthalatGondericiByMusteriAdi("ADİN YAPIŞKANLI BANT VE AMBALAJ SAN VE TİC A.Ş");
assert.ok(adin.length >= 20, `ADİN gönderici sayısı düşük: ${adin.length}`);
assert.ok(adin.every((r) => r.musteriNo === 17));
assert.ok(adin.some((r) => r.gondericiNo === 3002 && /AEMME/i.test(r.gondericiAdi)));

const adinPunct = listIthalatGondericiByMusteriAdi("ADİN YAPIŞKANLI BANT VE AMBALAJ SAN. VE TİC. A.Ş.");
assert.equal(adinPunct.length, adin.length, "noktalama farkı aynı listeyi vermeli");

const missing = listIthalatGondericiByMusteriAdi("Bu Musteri CSV Degil XYZ");
assert.equal(missing.length, 0);

assert.ok(normalizeIthalatMusteriAdi("San. ve Tic. A.Ş.").includes("SAN"));
assert.ok(normalizeIthalatMusteriAdi("San. ve Tic. A.Ş.").includes("TIC"));

// Dedup: aynı musteri+gonderici tek satır
const keys = new Set(tables!.rows.map((r) => `${r.musteriNo}|${r.gondericiNo}`));
assert.equal(keys.size, tables!.rows.length);

console.log(JSON.stringify({
  event: "ithalat-musteri-gonderici.tables.contract.passed",
  sourcePath: tables!.sourcePath,
  rows: tables!.rows.length,
  customersByAdi: tables!.byMusteriAdi.size,
  customersByNo: tables!.byMusteriNo.size,
  sampleAdinSenders: adin.length,
  nameMatchOnly: true,
}, null, 2));
