import assert from "node:assert/strict";
import {
  collapseSpacedLetters,
  discoverInvoiceShipmentFieldCandidates,
  parseShipmentNumber,
} from "./invoiceShipmentCandidateDiscovery.js";
import type { CanonicalDocument } from "../domain/canonicalDocument.types.js";

assert.equal(collapseSpacedLetters("T OPLAM KAP:1"), "TOPLAM KAP:1");
assert.equal(collapseSpacedLetters("T OPLAM NET AGIRLIK:146,00 KG"), "TOPLAM NET AGIRLIK:146,00 KG");
assert.equal(collapseSpacedLetters("TOPLAM BRUT AGIRLIK:161,00 KG"), "TOPLAM BRUT AGIRLIK:161,00 KG");
assert.equal(parseShipmentNumber("1"), 1);

const canonical = {
  pages: [
    {
      pageNumber: 1,
      words: [],
      lines: [{ text: "T OPLAM KAP:1" }],
      nativeText: "T OPLAM KAP:1\nTOPLAM BRÜT AĞIRLIK:161,00 KG\nT OPLAM NET AĞIRLIK:146,00 KG",
    },
  ],
} as unknown as CanonicalDocument;

const found = discoverInvoiceShipmentFieldCandidates(canonical, "segment-001");
assert.equal(found.fields["packageInfo.totalPackage"]?.[0]?.value, 1);
assert.equal(found.fields["packageInfo.grossKg"]?.[0]?.value, 161);
assert.equal(found.fields["packageInfo.netKg"]?.[0]?.value, 146);

console.log("invoiceShipmentCandidateDiscovery.spacedTopLam.test.ts OK");
