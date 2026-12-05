/**
 * Multi-doc packages may reuse extractor-local candidate ids across segments.
 * Declaration snapshot must scope ids by segmentId instead of failing the run.
 */
import assert from "node:assert/strict";
import { buildProcessingRunCandidateSnapshot } from "../../src/modules/idp/domain/processingRunCandidateSnapshot.js";

const candidate = (candidateId: string, value: string) => ({
  candidateId,
  field: "deliveryTerm",
  value,
  confidence: 0.9,
  extractor: "verify",
  evidence: [{ segmentId: "x", pageNumber: 1, contentSource: "NATIVE_TEXT" as const }],
});

const snapshot = buildProcessingRunCandidateSnapshot({
  version: "1",
  segments: [
    {
      segmentId: "segment-001",
      documentType: "INVOICE",
      status: "EXTRACTED",
      pageNumbers: [1],
      data: {
        fieldCandidates: {
          version: "1",
          fields: { deliveryTerm: [candidate("trade-delivery-term:f6-deliveryTerm", "CIP")] },
        },
      },
    },
    {
      segmentId: "segment-003",
      documentType: "ATR",
      status: "EXTRACTED",
      pageNumbers: [3],
      data: {
        fieldCandidates: {
          version: "1",
          fields: { deliveryTerm: [candidate("trade-delivery-term:f6-deliveryTerm", "CIP")] },
        },
      },
    },
  ],
} as any);

assert.equal(snapshot.fields.deliveryTerm?.length, 2);
assert.equal(snapshot.fields.deliveryTerm?.[0]?.candidateId, "segment-001:trade-delivery-term:f6-deliveryTerm");
assert.equal(snapshot.fields.deliveryTerm?.[1]?.candidateId, "segment-003:trade-delivery-term:f6-deliveryTerm");

assert.throws(
  () =>
    buildProcessingRunCandidateSnapshot({
      version: "1",
      segments: [
        {
          segmentId: "segment-001",
          documentType: "INVOICE",
          status: "EXTRACTED",
          pageNumbers: [1],
          data: {
            fieldCandidates: {
              version: "1",
              fields: {
                deliveryTerm: [
                  candidate("same", "A"),
                  candidate("same", "B"),
                ],
              },
            },
          },
        },
      ],
    } as any),
  /Duplicate declaration candidate id/
);

console.log("verifyProcessingRunCandidateSnapshotScope OK");
