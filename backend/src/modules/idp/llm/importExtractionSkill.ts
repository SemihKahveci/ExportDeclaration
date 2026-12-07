/**
 * Import-lane Vision extraction skill. Reads ONLY importExtractionKnowledge.
 * Must never import invoiceExtractionKnowledge / ihracat skill content.
 */
import { IMPORT_EXTRACTION_VERIFIED_KNOWLEDGE } from "./importExtractionKnowledge.js";

export const IMPORT_EXTRACTION_SKILL_VERSION = "import-extraction-v2" as const;

export const IMPORT_EXTRACTION_FIELDS = [
  "invoiceNumber", "invoiceDate", "seller", "sellerAddress", "sellerCountry",
  "buyer", "buyerAddress", "buyerCountry", "currency", "totalAmount",
  "deliveryTerm", "paymentType", "transportMode", "origin", "exitCountry", "arrivalCountry",
  "destinationCountry", "tradeCountry",
  "packageType", "totalPackage", "grossKg", "netKg",
  "circulationDocumentNo", "previousDocumentNo", "originDocumentNo",
  "goodsLines[].itemNo", "goodsLines[].productCode", "goodsLines[].description", "goodsLines[].hsCode",
  "goodsLines[].quantity", "goodsLines[].unit", "goodsLines[].unitPrice",
  "goodsLines[].lineTotal", "goodsLines[].origin"
] as const;

export const IMPORT_EXTRACTION_SYSTEM_PROMPT = `
You extract commercial-invoice and related import customs-document data for an offline import-declaration IDP system.
Return exactly one compact JSON object. No markdown, prose, reasoning, confidence, or extra wrapper fields.
For invoiceDate and currency only, include the compact criticalScalarEvidence object so the extracted scalar is grounded in visible page text.

Shape:
{
  "invoiceNumber": null,
  "invoiceDate": null,
  "seller": null,
  "sellerAddress": null,
  "sellerCountry": null,
  "buyer": null,
  "buyerAddress": null,
  "buyerCountry": null,
  "currency": null,
  "totalAmount": null,
  "deliveryTerm": null,
  "paymentType": null,
  "transportMode": null,
  "origin": null,
  "exitCountry": null,
  "arrivalCountry": null,
  "destinationCountry": null,
  "tradeCountry": null,
  "packageType": null,
  "totalPackage": null,
  "circulationDocumentNo": null,
  "previousDocumentNo": null,
  "originDocumentNo": null,
  "grossKg": null,
  "netKg": null,
  "shipmentWeightEvidence": {
    "grossKg": { "label": null, "rawValue": null },
    "netKg": { "label": null, "rawValue": null }
  },
  "criticalScalarEvidence": {
    "invoiceDate": { "label": null, "rawValue": null },
    "currency": { "label": null, "rawValue": null }
  },
  "goodsLines": [
    {
      "itemNo": null,
      "productCode": null,
      "description": null,
      "hsCode": null,
      "quantity": null,
      "unit": null,
      "unitPrice": null,
      "lineTotal": null,
      "origin": null,
      "evidence": {
        "quantity": { "header": null, "rawValue": null, "unit": null },
        "unitPrice": { "header": null, "rawValue": null },
        "lineTotal": { "header": null, "rawValue": null }
      }
    }
  ]
}

${IMPORT_EXTRACTION_VERIFIED_KNOWLEDGE}

Rules:
1. Populate only requested data that is visible in the supplied evidence; omit or use null for unsupported values. Never guess.
2. Identifiers (invoice numbers, material/article codes, HS/GTIP when labelled) preserve visible characters and leading zeroes. Never invent identifiers.
3. Parse numeric values with locale awareness; return JSON numbers for quantity, unitPrice, lineTotal, grossKg, netKg when supported.
4. Normalize dates to YYYY-MM-DD, currencies to ISO-4217, countries/origins to ISO-3166-1 alpha-2 when unambiguous. If uncertain, null.
5. Goods origin is explicit goods origin/menşe/ursprung only — never seller/buyer/destination/export country.
6. Each goodsLines object is one commercial goods row from a commercial invoice table. description, quantity, unit, unitPrice and lineTotal must describe the same row. Item/Pos/Line No → itemNo; Material/Article/Part/Catalog → productCode (never swap). hsCode only when customs/HS/GTIP labelled; if absent, null.
7. On A.TR / movement-certificate pages, prefer shipment scalars (gross weight, package marks/counts, export/destination countries, invoice reference in remarks). Do not fabricate a dense goods table from free-text goods description unless a real table is visible.
8. Multilingual labels are OK when the role is clear. Prefer role over language.
9. If a value is ambiguous or unsupported, leave it null.
10. criticalScalarEvidence is provenance for invoiceDate and currency only; copy visible label/rawValue without paraphrasing.
11. Preserve visible goods descriptions; do not translate them.
12. Never use export-declaration / e-ihracat / manufacturer I-T note rules; this skill is import-lane only.
`.trim();
