/**
 * Live Docker: TEST-9 + gerçek Evrim VKN lookup.
 * Beklenen: satır 2 ve 5 → BARTEK Evrim no; satır 9 → BARTEK değil.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseUblIhracatInvoiceXml } from "../../src/modules/extraction/ubl/ublIhracatInvoice.parser.js";
import { applyManufacturerRules } from "../../src/modules/extraction/ubl/ublIhracatNoteRules.js";
import { lookupEvrimFirmaNoByVkn } from "../../src/modules/export-code-tables/evrimVeriTables.js";

const fixtures = path.resolve(process.cwd(), "backend/scripts/ubl-ihracat/fixtures");
const xml = fs.readFileSync(path.join(fixtures, "TEST-9-liste.xml"), "utf8");
const parsed = parseUblIhracatInvoiceXml(xml);

const bartek = lookupEvrimFirmaNoByVkn("1421422185", "BARTEK");
const sender = lookupEvrimFirmaNoByVkn(
  parsed.seller?.taxNo,
  parsed.seller?.name
) ?? 3206;

console.log("lookup BARTEK", bartek, "sender", sender, parsed.seller?.taxNo, parsed.seller?.name);

const lines = applyManufacturerRules(parsed, {
  senderEvrimId: sender,
  lookupManufacturer: (taxNo, nameHint) => lookupEvrimFirmaNoByVkn(taxNo, nameHint),
});

const l2 = lines.find((l) => l.lineNo === 2);
const l5 = lines.find((l) => l.lineNo === 5);
const l9 = lines.find((l) => l.lineNo === 9);
console.log({
  l2: { origin: l2?.origin, mfr: l2?.manufacturerNo },
  l5: { origin: l5?.origin, mfr: l5?.manufacturerNo },
  l9: { origin: l9?.origin, mfr: l9?.manufacturerNo },
});

assert.ok(bartek != null, "BARTEK VKN Evrim tablosunda bulunmalı");
assert.equal(l2?.manufacturerNo, bartek);
assert.equal(l5?.manufacturerNo, bartek);
assert.equal(l9?.manufacturerType, "I");
assert.equal(l9?.manufacturerNo, undefined, "TR satır 9: note’ta yok → firma no boş (gönderen çıkarımı yok)");
assert.notEqual(l9?.manufacturerNo, bartek);
assert.notEqual(l9?.manufacturerNo, sender);

console.log("liveVerifyMadde2Test9 OK");
