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

console.log("invoiceSummary.test.ts OK");
