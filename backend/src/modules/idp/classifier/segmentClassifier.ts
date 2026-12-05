import type { CanonicalDocument, CanonicalPage } from "../domain/canonicalDocument.types.js";
import type { DocumentSegment } from "../domain/documentSegment.types.js";
import {
  ClassifiedDocumentType,
  type ClassifiedDocumentTypeValue,
  type SegmentClassification
} from "../domain/segmentClassification.types.js";

type Rule = {
  type: ClassifiedDocumentTypeValue;
  weight: number;
  evidence: string;
  pattern: RegExp;
};

const RULES: Rule[] = [
  { type: ClassifiedDocumentType.CERTIFICATE_OF_ORIGIN, weight: 10, evidence: "title:certificate-of-origin", pattern: /\bcertificate\s+of\s+origin\b/i },
  { type: ClassifiedDocumentType.CERTIFICATE_OF_ORIGIN, weight: 8, evidence: "title:certificat-d-origine", pattern: /\bcertificat\s+d['’]?origine\b/i },
  { type: ClassifiedDocumentType.ATR, weight: 10, evidence: "title:atr-number", pattern: /\ba\.?\s*t\.?\s*r\.?\s*(?:nr|no|number)\b/i },
  { type: ClassifiedDocumentType.ATR, weight: 9, evidence: "title:atr-movement-certificate", pattern: /\ba\.?\s*t\.?\s*r\.?\s+(?:movement\s+)?certificate\b/i },
  // Multilingual A.TR movement certificates (generic titles — no supplier-specific text).
  { type: ClassifiedDocumentType.ATR, weight: 12, evidence: "title:atr-goederenverkeer-nl", pattern: /\bcertificaat\s+inzake\s+goederenverkeer\b/i },
  { type: ClassifiedDocumentType.ATR, weight: 11, evidence: "title:atr-goederenverkeer-short", pattern: /\bgoederenverkeer\s+a\.?\s*t\.?\s*r\.?\b/i },
  { type: ClassifiedDocumentType.ATR, weight: 12, evidence: "title:atr-warenverkehr-de", pattern: /\bwarenverkehrsbescheinigung\b/i },
  { type: ClassifiedDocumentType.ATR, weight: 11, evidence: "title:atr-circulation-fr", pattern: /\bcertificat\s+(?:de\s+)?circulation\b/i },
  { type: ClassifiedDocumentType.ATR, weight: 10, evidence: "title:atr-movement-certificate-generic", pattern: /\bmovement\s+certificate\b[\s\S]{0,80}\ba\.?\s*t\.?\s*r\.?\b/i },
  { type: ClassifiedDocumentType.ATR, weight: 10, evidence: "title:atr-certificate-generic", pattern: /\ba\.?\s*t\.?\s*r\.?\b[\s\S]{0,80}\bmovement\s+certificate\b/i },
  { type: ClassifiedDocumentType.ATR, weight: 8, evidence: "marker:atr-dotted", pattern: /\ba\.\s*tr\.?\b/i },
  { type: ClassifiedDocumentType.EUR1, weight: 10, evidence: "title:eur1-certificate", pattern: /\beur[.\s-]*1\s+(?:movement\s+)?certificate\b/i },
  { type: ClassifiedDocumentType.EUR1, weight: 9, evidence: "title:movement-certificate-eur1", pattern: /\bmovement\s+certificate\s+eur[.\s-]*1\b/i },
  // Packing titles first: "PACKING COVER LIST" is NOT matched by plain "packing list".
  { type: ClassifiedDocumentType.PACKING_LIST, weight: 12, evidence: "title:packing-cover-list", pattern: /\bpacking\s+cover\s+list\b/i },
  { type: ClassifiedDocumentType.PACKING_LIST, weight: 11, evidence: "title:packing-list", pattern: /\bpacking\s+list\b/i },
  { type: ClassifiedDocumentType.PACKING_LIST, weight: 10, evidence: "title:pack-list", pattern: /\bpack\s*[-_]?\s*list\b/i },
  // Avoid \\b before Turkish letters: JS word-boundary treats "ç" as non-word.
  { type: ClassifiedDocumentType.PACKING_LIST, weight: 11, evidence: "title:ceki-listesi", pattern: /(?:^|[^a-z0-9])(?:çeki|ceki)\s+listesi(?:[^a-z0-9]|$)/i },
  { type: ClassifiedDocumentType.PACKING_LIST, weight: 10, evidence: "title:paketleme-listesi", pattern: /(?:^|[^a-z0-9])paketleme\s+listesi(?:[^a-z0-9]|$)/i },
  { type: ClassifiedDocumentType.PACKING_LIST, weight: 4, evidence: "columns:nw-gw", pattern: /\bn\.?\s*w\.?\s*\(?\s*kgs?\)?[\s\S]{0,120}g\.?\s*w\.?\s*\(?\s*kgs?\)?/i },
  { type: ClassifiedDocumentType.BILL_OF_LADING, weight: 10, evidence: "title:bill-of-lading", pattern: /\bbill\s+of\s+lading\b/i },
  { type: ClassifiedDocumentType.CMR, weight: 10, evidence: "title:cmr-consignment-note", pattern: /\bcmr\s+(?:international\s+)?consignment\s+note\b/i },
  { type: ClassifiedDocumentType.INVOICE, weight: 10, evidence: "title:commercial-invoice", pattern: /\bcommercial\s+invoice\b/i },
  // Bare "invoice" alone is too weak (packing/ATR reprint it) — require nr/date/commercial/unit price.
  { type: ClassifiedDocumentType.INVOICE, weight: 9, evidence: "field:invoice-number", pattern: /\binvoice\s*(?:nr|no|number|#)\b/i },
  { type: ClassifiedDocumentType.INVOICE, weight: 9, evidence: "field:fatura-number", pattern: /\bfatura\s*(?:no|numarası|numarasi)\b/i },
  { type: ClassifiedDocumentType.INVOICE, weight: 8, evidence: "field:rechnung-number", pattern: /\brechnung\s*(?:nr|no|nummer)\b/i },
  { type: ClassifiedDocumentType.INVOICE, weight: 7, evidence: "field:invoice-date", pattern: /\binvoice\s+date\b/i },
  { type: ClassifiedDocumentType.INVOICE, weight: 6, evidence: "columns:unit-price", pattern: /\bunit\s+price\b/i }
];

/** Packing lists / A.TR often reprint invoice no/date as reference — not document-type proof. */
const WEAK_INVOICE_FIELD_EVIDENCE = new Set([
  "field:invoice-number",
  "field:fatura-number",
  "field:invoice-date",
  "field:rechnung-number"
]);

function hasPackingTitleEvidence(items: string[]): boolean {
  return items.some((item) => item.startsWith("title:packing") || item.startsWith("title:pack-") || item.startsWith("title:ceki") || item.startsWith("title:paketleme"));
}

function hasAtrTitleEvidence(items: string[]): boolean {
  return items.some((item) => item.startsWith("title:atr") || item === "marker:atr-dotted");
}

const ANCHOR_TYPE: Record<string, ClassifiedDocumentTypeValue> = {
  INVOICE: ClassifiedDocumentType.INVOICE,
  PACKING_LIST: ClassifiedDocumentType.PACKING_LIST,
  ATR: ClassifiedDocumentType.ATR,
  EUR1: ClassifiedDocumentType.EUR1,
  CERTIFICATE_OF_ORIGIN: ClassifiedDocumentType.CERTIFICATE_OF_ORIGIN,
  BILL_OF_LADING: ClassifiedDocumentType.BILL_OF_LADING,
  CMR: ClassifiedDocumentType.CMR
};

function pageText(page: CanonicalPage): string {
  return (page.ocrApplied ? page.ocrText : page.nativeText) || page.nativeText || page.ocrText || "";
}

function foldClassificationText(value: string): string {
  // Do NOT use tr-TR toLowerCase on the whole blob: English "LIST"/"INVOICE"
  // become "lıst"/"ınvoice" and break packing/invoice title detectors.
  // Fold Turkish I variants to ASCII i first, then lowercase.
  return value
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/İ/g, "I")
    .replace(/ı/g, "i")
    .toLowerCase();
}

function segmentText(document: CanonicalDocument, segment: DocumentSegment): string {
  const wanted = new Set(segment.pageNumbers);
  return foldClassificationText(
    document.pages
      .filter((page) => wanted.has(page.pageNumber))
      .sort((a, b) => a.pageNumber - b.pageNumber)
      .map(pageText)
      .join("\n")
  );
}

function suppressWeakInvoiceFields(
  scores: Map<ClassifiedDocumentTypeValue, number>,
  evidence: Map<ClassifiedDocumentTypeValue, string[]>,
  dominantType: ClassifiedDocumentTypeValue,
  hasDominantTitle: (items: string[]) => boolean
): void {
  const dominantEvidence = evidence.get(dominantType) ?? [];
  if (!hasDominantTitle(dominantEvidence)) return;
  const invoiceHits = evidence.get(ClassifiedDocumentType.INVOICE) ?? [];
  const removed = invoiceHits.filter((item) => WEAK_INVOICE_FIELD_EVIDENCE.has(item));
  if (removed.length === 0) return;

  let invoiceScore = scores.get(ClassifiedDocumentType.INVOICE) ?? 0;
  for (const rule of RULES) {
    if (removed.includes(rule.evidence)) invoiceScore -= rule.weight;
  }
  const kept = invoiceHits.filter((item) => !WEAK_INVOICE_FIELD_EVIDENCE.has(item));
  if (invoiceScore > 0 && kept.length > 0) {
    scores.set(ClassifiedDocumentType.INVOICE, invoiceScore);
    evidence.set(ClassifiedDocumentType.INVOICE, kept);
  } else {
    scores.delete(ClassifiedDocumentType.INVOICE);
    evidence.delete(ClassifiedDocumentType.INVOICE);
  }
  dominantEvidence.push(`suppressed-weak-invoice-fields:${removed.join(",")}`);
  evidence.set(dominantType, dominantEvidence);
}

export function classifyDocumentSegment(
  document: CanonicalDocument,
  segment: DocumentSegment
): SegmentClassification {
  const text = segmentText(document, segment);
  const scores = new Map<ClassifiedDocumentTypeValue, number>();
  const evidence = new Map<ClassifiedDocumentTypeValue, string[]>();

  const add = (type: ClassifiedDocumentTypeValue, weight: number, item: string) => {
    scores.set(type, (scores.get(type) ?? 0) + weight);
    const items = evidence.get(type) ?? [];
    if (!items.includes(item)) items.push(item);
    evidence.set(type, items);
  };

  const anchor = segment.boundarySignals.anchor;
  if (anchor && ANCHOR_TYPE[anchor]) {
    add(ANCHOR_TYPE[anchor], 8, `segment-anchor:${anchor}`);
  }

  for (const rule of RULES) {
    if (rule.pattern.test(text)) add(rule.type, rule.weight, rule.evidence);
  }

  // Packing lists / A.TR often reprint invoice no as reference. When a packing
  // or ATR title is present, weak invoice field hits must not outrank them.
  suppressWeakInvoiceFields(
    scores,
    evidence,
    ClassifiedDocumentType.PACKING_LIST,
    hasPackingTitleEvidence
  );
  suppressWeakInvoiceFields(
    scores,
    evidence,
    ClassifiedDocumentType.ATR,
    hasAtrTitleEvidence
  );

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;

  // Classification is deliberately conservative. Weak/ambiguous evidence stays UNKNOWN;
  // later resolver stages may use an LLM without contaminating deterministic classification.
  if (!best || best[1] < 8 || (second && best[1] - second[1] < 3)) {
    return {
      segmentId: segment.segmentId,
      documentType: ClassifiedDocumentType.UNKNOWN,
      confidence: 0,
      method: "DETERMINISTIC",
      evidence: ranked.length
        ? [`ambiguous:${ranked.slice(0, 3).map(([type, score]) => `${type}=${score}`).join(",")}`]
        : ["no-strong-document-type-evidence"]
    };
  }

  const confidence = Math.min(0.99, 0.55 + best[1] * 0.035 + Math.min(0.12, ((best[1] - (second?.[1] ?? 0)) * 0.015)));
  return {
    segmentId: segment.segmentId,
    documentType: best[0],
    confidence: Number(confidence.toFixed(3)),
    method: "DETERMINISTIC",
    evidence: evidence.get(best[0]) ?? []
  };
}

export function classifyDocumentSegments(
  document: CanonicalDocument,
  segments: DocumentSegment[]
): SegmentClassification[] {
  return segments.map((segment) => classifyDocumentSegment(document, segment));
}
