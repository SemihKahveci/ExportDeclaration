/**
 * Live Docker: TEST-10 + gerçek Evrim VKN lookup.
 * Kural 2.2: tedarikçi = gönderen → T + gönderen (satır 2).
 * Kural 2.3: "tarafımızca imal edilmiştir" → tip boş + gönderen (satır 9).
 * Diğer TR tedarikçi → I + tedarikçi (satır 5); yabancı menşe → T + gönderen.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseUblIhracatInvoiceXml } from "../../src/modules/extraction/ubl/ublIhracatInvoice.parser.js";
import { ublParsedToExtractedData } from "../../src/modules/extraction/ubl/ublIhracatFieldCandidates.js";
import { lookupEvrimFirmaNoByVkn } from "../../src/modules/export-code-tables/evrimVeriTables.js";

const fixtures = path.resolve(process.cwd(), "backend/scripts/ubl-ihracat/fixtures");
const parsed = parseUblIhracatInvoiceXml(fs.readFileSync(path.join(fixtures, "TEST-10-tedarik-imal.xml"), "utf8"));

const bartek = lookupEvrimFirmaNoByVkn("1421422185", "BARTEK");
const sender = lookupEvrimFirmaNoByVkn(parsed.seller?.taxNo, parsed.seller?.name);
assert.ok(bartek != null, "BARTEK VKN Evrim tablosunda bulunmalı");
assert.ok(sender != null, "Gönderen VKN Evrim tablosunda bulunmalı");

const data = ublParsedToExtractedData(parsed, {
  senderEvrimId: sender,
  lookupManufacturer: (taxNo, nameHint) => lookupEvrimFirmaNoByVkn(taxNo, nameHint),
});
const lines = data.goodsLines as Array<{ lineNo: number; origin?: string; manufacturerNo?: number; manufacturerType?: string }>;
const line = (n: number) => lines.find((l) => l.lineNo === n);
console.log({ sender, bartek, rows: lines.map((l) => [l.lineNo, l.origin, l.manufacturerType ?? "", l.manufacturerNo ?? ""]) });

assert.equal(line(2)?.manufacturerType, "T");
assert.equal(line(2)?.manufacturerNo, sender);
assert.equal(line(5)?.manufacturerType, "T");
assert.equal(line(5)?.manufacturerNo, bartek);
assert.equal(line(9)?.manufacturerType, undefined);
assert.equal(line(9)?.manufacturerNo, sender);
const foreign = lines.find((l) => l.lineNo !== 2 && l.lineNo !== 5 && l.lineNo !== 9);
assert.equal(foreign?.manufacturerType, "T");
assert.equal(foreign?.manufacturerNo, sender);

console.log("liveVerifyKural22Kural23Test10 OK");
