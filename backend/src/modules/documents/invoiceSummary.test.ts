import assert from "node:assert/strict";
import { buildInvoiceSummary, isInvoiceDocumentType } from "./invoiceSummary.js";

assert.equal(isInvoiceDocumentType("E_INVOICE_XML"), true);
assert.equal(isInvoiceDocumentType("INVOICE"), true);
assert.equal(isInvoiceDocumentType("CMR"), false);

const ubl = buildInvoiceSummary(
  {
    header: {
      invoiceNo: "CLK2026000002140",
      invoiceDate: "2026-08-28",
      currency: "EUR",
      totalAmount: 59877.17,
    },
    parties: {
      seller: { name: "ÇELİKEL", taxId: "2410053479" },
      buyer: { name: "BUYER", address: "Sofia" },
    },
    trade: { deliveryTerm: "DAP" },
    transport: { mode: "karayolu" },
    packageInfo: {
      packageType: "PALET",
      totalPackage: 28,
      grossKg: 4088.72,
      netKg: 3290.9,
    },
    goodsLines: [{ lineNo: 1 }, { lineNo: 2 }],
    invoiceNotes: ["NOT 1"],
  },
  "E_INVOICE_XML"
);

assert.ok(ubl);
assert.equal(ubl!.invoiceNo, "CLK2026000002140");
assert.equal(ubl!.deliveryTerm, "DAP");
assert.equal(ubl!.packageType, "PALET");
assert.equal(ubl!.totalPackage, 28);
assert.equal(ubl!.lineCount, 2);
assert.deepEqual(ubl!.invoiceNotes, ["NOT 1"]);

assert.equal(buildInvoiceSummary(null, "INVOICE"), null);
assert.equal(buildInvoiceSummary({ header: { invoiceNo: "X" } }, "CMR"), null);

const nested = buildInvoiceSummary(
  { data: { header: { invoiceNo: "NEST-1", currency: "USD", totalAmount: 10 } } },
  "INVOICE"
);
assert.equal(nested?.invoiceNo, "NEST-1");
assert.equal(nested?.currency, "USD");

const pdfSparse = buildInvoiceSummary(
  {
    candidateExtraction: {
      segments: [{
        data: {
          header: { currency: "EUR" },
          trade: { deliveryTerm: "DAP" },
          goodsLines: [{ lineNo: 1 }, { lineNo: 2 }, { lineNo: 3 }, { lineNo: 4 }],
        },
      }],
    },
  },
  "INVOICE",
  "CLK2026000002140.pdf"
);
assert.equal(pdfSparse?.invoiceNo, "CLK2026000002140");
assert.equal(pdfSparse?.currency, "EUR");
assert.equal(pdfSparse?.deliveryTerm, "DAP");
assert.equal(pdfSparse?.lineCount, 4);

// PDF nested boş olsa da fieldCandidates / audit doluysa summary dolar
const pdfFromCandidates = buildInvoiceSummary(
  {
    candidateExtraction: {
      segments: [{
        data: {
          header: { currency: null },
          parties: {},
          packageInfo: {},
          trade: { deliveryTerm: "FCA" },
          transport: { mode: "Karayolu" },
          goodsLines: [{ lineNo: 1 }, { lineNo: 2 }],
          fieldCandidates: {
            version: "1",
            fields: {
              invoiceNo: [{ value: "TR1.2", confidence: 1, extractor: "invoice-qwen-vision-v1" }],
              "parties.buyer.name": [{
                value: "EXP ORELEC ELECTRICALS AND INVESMENT OOD",
                confidence: 0.96,
                extractor: "invoice-header-party-generic-v7",
              }],
              totalAmount: [{ value: 3984.92, confidence: 0.98, extractor: "invoice-qwen-vision-v1" }],
              currency: [{ value: "EUR", confidence: 0.99, extractor: "invoice-qwen-vision-v1" }],
              grossWeight: [{ value: 58, confidence: 1, extractor: "invoice-qwen-vision-v1" }],
              netWeight: [{ value: 48, confidence: 1, extractor: "invoice-qwen-vision-v1" }],
              totalPackage: [{ value: 1, confidence: 0.98, extractor: "invoice-shipment-generic-v2" }],
              packageType: [{ value: "Bin", confidence: 0.96, extractor: "invoice-shipment-generic-v2" }],
              invoiceDate: [{ value: "2026-10-01", confidence: 0.99, extractor: "invoice-qwen-vision-v1" }],
              "parties.seller.name": [{
                value: "Vekmar Elektrik",
                confidence: 1,
                extractor: "invoice-qwen-vision-v1",
              }],
              "parties.seller.taxNo": [{
                value: "9240241537",
                confidence: 0.99,
                extractor: "invoice-header-party-generic-v7",
              }],
            },
          },
          genericCandidateAudit: {
            headerPartyCandidates: {
              fields: {
                "header.invoiceNo": [{
                  value: "VED2026000000275",
                  confidence: 0.99,
                  extractor: "invoice-header-party-generic-v7",
                }],
              },
            },
          },
        },
      }],
    },
  },
  "INVOICE",
  "VED2026000000275.pdf"
);
assert.equal(pdfFromCandidates?.invoiceNo, "VED2026000000275");
assert.equal(pdfFromCandidates?.buyerName, "EXP ORELEC ELECTRICALS AND INVESMENT OOD");
assert.equal(pdfFromCandidates?.totalAmount, 3984.92);
assert.equal(pdfFromCandidates?.grossKg, 58);
assert.equal(pdfFromCandidates?.netKg, 48);
assert.equal(pdfFromCandidates?.totalPackage, 1);
assert.equal(pdfFromCandidates?.packageType, "Bin");
assert.equal(pdfFromCandidates?.sellerTaxId, "9240241537");
assert.equal(pdfFromCandidates?.currency, "EUR");
assert.equal(pdfFromCandidates?.deliveryTerm, "FCA");

// Vision "KAP ADET" (kolon başlığı) yerine native "PALET" seçilmeli
const pdfKapCinsi = buildInvoiceSummary(
  {
    candidateExtraction: {
      segments: [{
        data: {
          header: {},
          parties: {},
          packageInfo: {},
          goodsLines: [{ lineNo: 1 }],
          fieldCandidates: {
            fields: {
              packageType: [
                {
                  value: "KAP ADET",
                  confidence: 1,
                  extractor: "invoice-qwen-vision-v1",
                },
                {
                  value: "PALET",
                  confidence: 0.99,
                  extractor: "invoice-shipment-generic-v2",
                  evidence: [{ text: "TOPLAM KAP 28 PALET", contentSource: "NATIVE_TEXT" }],
                },
              ],
              totalPackage: [
                { value: 28, confidence: 1, extractor: "invoice-qwen-vision-v1" },
              ],
            },
          },
        },
      }],
    },
  },
  "INVOICE",
  "CLK2026000002140.pdf"
);
assert.equal(pdfKapCinsi?.packageType, "PALET");
assert.equal(pdfKapCinsi?.totalPackage, 28);
assert.notEqual(pdfKapCinsi?.packageType, "KAP ADET");

console.log("invoiceSummary.test.ts OK");
