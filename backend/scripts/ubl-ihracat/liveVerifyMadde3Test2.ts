/**
 * Live Docker: TEST-2 — çok satırlı note LF + #DOVIZ + OK saklanır.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseUblIhracatInvoiceXml } from "../../src/modules/extraction/ubl/ublIhracatInvoice.parser.js";

const fixtures = path.resolve(process.cwd(), "backend/scripts/ubl-ihracat/fixtures");
const xml = fs.readFileSync(path.join(fixtures, "TEST-2-cok-satirli-not.xml"), "utf8");
const parsed = parseUblIhracatInvoiceXml(xml);

const multi = parsed.invoiceNotes.find((n) => /TEST SATIR/i.test(n));
assert.ok(multi, "TEST SATIR notu olmalı");
assert.ok(multi!.includes("\n"), `LF beklenirdi, got ${JSON.stringify(multi)}`);
assert.match(multi!, /TEST SATIR BİR\nTEST SATIR İKİ/);
assert.ok(parsed.invoiceNotes.some((n) => n.includes("#DOVIZ")), "#DOVIZ saklanmalı");
assert.ok(parsed.invoiceNotes.some((n) => n.trim() === "OK"), "OK saklanmalı");

console.log("multiline", JSON.stringify(multi));
console.log("liveVerifyMadde3Test2 OK");
