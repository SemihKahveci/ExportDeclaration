/**
 * M1 contract: operationType → processing lane; ithalat ihracat UBL lane’ine düşmez.
 * Usage: npx tsx backend/scripts/idp/verifyDeclarationProcessingLane.ts
 */
import assert from "node:assert/strict";
import {
  DeclarationProcessingLane,
  isIthalatProcessingLane,
  isIhracatProcessingLane,
  resolveDeclarationProcessingLane,
} from "../../src/modules/idp/domain/declarationProcessingLane.js";

assert.equal(resolveDeclarationProcessingLane("ihracat"), DeclarationProcessingLane.IHRACAT);
assert.equal(resolveDeclarationProcessingLane("export"), DeclarationProcessingLane.IHRACAT);
assert.equal(resolveDeclarationProcessingLane(""), DeclarationProcessingLane.IHRACAT);
assert.equal(resolveDeclarationProcessingLane(undefined), DeclarationProcessingLane.IHRACAT);
assert.equal(resolveDeclarationProcessingLane("ithalat"), DeclarationProcessingLane.ITHALAT);
assert.equal(resolveDeclarationProcessingLane("IMPORT"), DeclarationProcessingLane.ITHALAT);
assert.equal(resolveDeclarationProcessingLane("transit"), DeclarationProcessingLane.OTHER);
assert.equal(resolveDeclarationProcessingLane("antrepo"), DeclarationProcessingLane.OTHER);

assert.equal(isIthalatProcessingLane(resolveDeclarationProcessingLane("ithalat")), true);
assert.equal(isIhracatProcessingLane(resolveDeclarationProcessingLane("ithalat")), false);
assert.equal(isIhracatProcessingLane(resolveDeclarationProcessingLane("ihracat")), true);

console.log("verifyDeclarationProcessingLane OK");
