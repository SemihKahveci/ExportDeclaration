/**
 * İthalat ana→ikincil kaynak önceliği (ihracat global kurallarına dokunmaz).
 * Usage: npx tsx backend/scripts/idp/verifyIthalatFieldSourcePriority.ts
 */
import assert from "node:assert/strict";
import { DocumentType } from "../../src/common/enums/documentType.js";
import {
  buildIthalatGoodsLinePriority,
  buildIthalatPathPriorities,
  mapIthalatSourceLabelToDocumentType,
} from "../../src/modules/normalization/ithalatFieldSourcePriority.js";
import { resolveField, buildNormalizedDeclaration } from "../../src/modules/normalization/fieldResolver.service.js";
import { sourcePriorityRules } from "../../src/modules/normalization/sourcePriority.rules.js";
import type { ExtractedSource } from "../../src/modules/normalization/normalizedDeclaration.types.js";

assert.equal(mapIthalatSourceLabelToDocumentType("Fatura"), DocumentType.INVOICE);
assert.equal(mapIthalatSourceLabelToDocumentType("ATR"), DocumentType.ATR);
assert.equal(mapIthalatSourceLabelToDocumentType("Invoice"), DocumentType.INVOICE);

const priorities = buildIthalatPathPriorities([
  {
    fieldName: "Fatura numarası",
    primarySource: "ATR",
    fallbackSource: "Fatura",
    status: "Aktif",
  },
  {
    fieldName: "Gönderici",
    primarySource: "Fatura",
    fallbackSource: "ATR",
    status: "Aktif",
  },
  {
    fieldName: "Malzeme numarası",
    primarySource: "Fatura",
    fallbackSource: "Çeki Listesi",
    status: "Aktif",
  },
  {
    fieldName: "Eşya numarası",
    primarySource: "Fatura",
    fallbackSource: "Manuel Giriş",
    status: "Aktif",
  },
]);

assert.deepEqual(priorities["header.invoiceNo"], [DocumentType.ATR, DocumentType.INVOICE]);
assert.deepEqual(priorities["parties.seller.name"], [DocumentType.INVOICE, DocumentType.ATR]);
assert.deepEqual(priorities["goodsLines.itemNo"], [DocumentType.INVOICE]);

const goodsPri = buildIthalatGoodsLinePriority(priorities);
assert.ok(goodsPri?.includes(DocumentType.INVOICE));
assert.ok(goodsPri?.includes(DocumentType.PACKING_LIST));

const sources: ExtractedSource[] = [
  { type: DocumentType.INVOICE, data: { header: { invoiceNo: "INV-1" }, parties: { seller: { name: "Seller Inv" } } } },
  { type: DocumentType.ATR, data: { header: { invoiceNo: "ATR-REF" }, parties: { seller: { name: "Seller Atr" } } } },
];

// Ana=ATR → invoice no ATR'dan gelir
const inv = resolveField("header.invoiceNo", sources, priorities["header.invoiceNo"]);
assert.equal(inv.value, "ATR-REF");
assert.equal(inv.sourceType, DocumentType.ATR);

// İhracat default (override yok) hâlâ XML/INVOICE sırası — ATR önce değil
assert.ok(sourcePriorityRules["header.invoiceNo"]?.includes(DocumentType.INVOICE));
assert.ok(!sourcePriorityRules["header.invoiceNo"]?.includes(DocumentType.ATR));
const exportDefault = resolveField("header.invoiceNo", sources);
assert.equal(exportDefault.value, "INV-1");
assert.equal(exportDefault.sourceType, DocumentType.INVOICE);

const built = buildNormalizedDeclaration(sources, { pathPriorities: priorities });
assert.equal(built.normalized.header.invoiceNo, "ATR-REF");
assert.equal(built.normalized.parties.seller?.name, "Seller Inv");
assert.equal(built.sourceTrace["header.invoiceNo"]?.source, DocumentType.ATR);

console.log(JSON.stringify({
  event: "ithalat-field-source-priority.passed",
  primaryThenFallback: true,
  exportGlobalUnchanged: true,
}, null, 2));
