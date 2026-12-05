/**
 * İthalat material/article → onaylı müşteri GTİP fill contract.
 * Usage: npx tsx backend/scripts/idp/verifyImportMaterialGtipResolver.ts
 */
import assert from "node:assert/strict";
import {
  applyVerifiedMaterialGtipFill,
  isIthalatOperationType,
} from "../../src/modules/material-records/importMaterialGtipResolver.js";

assert.equal(isIthalatOperationType("ithalat"), true);
assert.equal(isIthalatOperationType("IMPORT"), true);
assert.equal(isIthalatOperationType("ihracat"), false);

const records = [
  {
    _id: "r1",
    materialNo: "00175",
    gtipNo: "8438.90.00.00.00",
    status: "verified",
    transactionTypes: ["ithalat"],
  },
  {
    _id: "r2",
    materialNo: "99999",
    gtipNo: "1234.56.78.90.00",
    status: "pending",
    transactionTypes: ["ithalat"],
  },
  {
    _id: "r3",
    materialNo: "00230",
    gtipNo: "7318.15.00.00.00",
    status: "verified",
    transactionTypes: ["ihracat"],
  },
];

// Empty hsCode filled from verified ithalat record (leading-zero tolerant).
const filled = applyVerifiedMaterialGtipFill({
  operationType: "ithalat",
  lines: [
    { productCode: "175", hsCode: null, description: "Product carrier" },
    { productCode: "99999", hsCode: null, description: "pending only" },
    { productCode: "00230", hsCode: null, description: "export-only catalog" },
  ],
  records,
});
assert.equal(filled.filled.length, 1);
assert.equal(filled.lines[0]?.hsCode, "8438.90.00.00.00");
assert.equal(filled.skippedNoMatch.some((x) => x.productCode === "99999"), true);
assert.equal(filled.skippedNoMatch.some((x) => x.productCode === "00230"), true);

// Existing different hsCode is not overwritten.
const mismatch = applyVerifiedMaterialGtipFill({
  operationType: "ithalat",
  lines: [{ productCode: "00175", hsCode: "9999.99.99.99.99" }],
  records,
});
assert.equal(mismatch.filled.length, 0);
assert.equal(mismatch.skippedMismatch.length, 1);
assert.equal(mismatch.lines[0]?.hsCode, "9999.99.99.99.99");

// Matching invoice hsCode left as-is (no fill event needed).
const same = applyVerifiedMaterialGtipFill({
  operationType: "ithalat",
  lines: [{ productCode: "00175", hsCode: "843890000000" }],
  records,
});
assert.equal(same.filled.length, 0);
assert.equal(same.skippedMismatch.length, 0);

// Ambiguous catalog GTIPs for same material.
const ambiguous = applyVerifiedMaterialGtipFill({
  operationType: "ithalat",
  lines: [{ productCode: "X1", hsCode: null }],
  records: [
    { _id: "a", materialNo: "X1", gtipNo: "1111.11.11.11.11", status: "verified", transactionTypes: ["ithalat"] },
    { _id: "b", materialNo: "X1", gtipNo: "2222.22.22.22.22", status: "verified", transactionTypes: ["ithalat"] },
  ],
});
assert.equal(ambiguous.filled.length, 0);
assert.equal(ambiguous.skippedAmbiguous.length, 1);

// İhracat lane: no fill.
const exportLane = applyVerifiedMaterialGtipFill({
  operationType: "ihracat",
  lines: [{ productCode: "00175", hsCode: null }],
  records,
});
assert.equal(exportLane.filled.length, 0);
assert.equal(exportLane.lines[0]?.hsCode, null);

console.log("verifyImportMaterialGtipResolver OK", {
  fillEmptyHsCode: true,
  leadingZeroTolerant: true,
  noOverwriteMismatch: true,
  ithalatTransactionFilter: true,
  exportLaneNoFill: true,
});
