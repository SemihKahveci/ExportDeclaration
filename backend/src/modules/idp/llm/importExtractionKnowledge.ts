/**
 * Verified, supplier-independent import-lane knowledge for Qwen Vision.
 * Used only by the import extraction skill — never import ihracat knowledge here.
 * Add rules only after deterministic contract/generalization tests pass.
 * Never add supplier names, invoice-specific values, ground-truth answers or page-position shortcuts.
 */
export const IMPORT_EXTRACTION_KNOWLEDGE_VERSION = "import-knowledge-v3" as const;

export const IMPORT_EXTRACTION_VERIFIED_KNOWLEDGE = `
Verified general import-document knowledge:
- Commercial invoice and A.TR / movement certificate are different document roles. Do not treat an A.TR page as a goods line table source, and do not treat a commercial invoice as a customs endorsement form.
- On an A.TR / movement certificate (including NL Certificaat inzake goederenverkeer / DE Warenverkehrsbescheinigung), extract shipment-level facts that are explicitly supported: box 1 exporter/consignor → seller; box 3 consignee/geadresseerde → buyer; circulation/serial number → circulationDocumentNo; country of export/uitvoer → exitCountry; country of destination/bestemming → destinationCountry; remarks invoice reference; package marks/counts; gross weight/bruto-gewicht. Do not invent goods rows from A.TR description-of-goods prose unless a clear commercial line table is visible.
- A remarks/opmerkingen/bemerkungen reference such as "Invoice <number>" is a cross-document invoice reference, not proof that the current page is a commercial invoice.
- invoiceDate is the commercial invoice issue date only. Do not use A.TR endorsement dates, exporter declaration dates, order/delivery/shipment/due dates as invoiceDate unless the page is clearly a commercial invoice and the label identifies the invoice issue role.
- When a goods table has both Item (Pos/Line/Item No) and Material (Material/Article/Part/Catalog/Stock) columns, they are different roles: Item → itemNo, Material/Article → productCode. Never copy Item into productCode and never copy Material into itemNo. There is no fixed digit-length rule for either code; preserve visible characters and leading zeroes as printed.
- Product / material / article / catalog / part / stock numbers are not HS/GTIP/tariff codes merely because they look numeric. Populate hsCode only when the document semantically identifies HS/HSN/GTIP/tariff/customs code (or language-equivalent). If no HS/GTIP column or label is present, leave hsCode null — do not invent, pad, concatenate, or promote Item/Material values into hsCode.
- On a commercial goods row, Quantity (Qty/Miktar/Menge/Anzahl) and Unit price (Price/Birim fiyat/Preis/Bedrag) are separate columns from Item and Material. When those columns are visible for the row, extract quantity and unitPrice together with lineTotal. Do not leave quantity or unitPrice null when a printed commercial quantity and unit price exist for that same Item/Material row, even if lineTotal is easier to read.
- Never copy Item/Pos/line numbers into quantity. Never use package/box/handling counts as goods quantity.
- Country of origin / menşe / ursprung on a goods row is goods origin, not seller country, buyer country, destination, export country, or bank country. Sub-rows labelled Country of origin / Total weight under a goods row belong to that same commercial row; they are not separate goods lines.
- Package / handling / box summary rows (for example Package No + Box) are not commercial goods lines even when they carry a shipment total amount.
- Multilingual labels are role-equivalent when context is unambiguous (for example Invoice/Fatura/Rechnung; Country of origin/Menşe/Ursprung; Gross weight/Bruto-gewicht/Bruttogewicht; Consignee/Geadresseerde/Empfänger; Item/Pos; Material/Article). Prefer semantic role over language.
- Page order is provenance, not authority. An invoice-level scalar may appear on any page of a multi-page commercial invoice.
- Ambiguous or unsupported values stay null; do not repair them from supplier identity, expected answers, or memory of other documents.
- grossKg / netKg require explicit gross/brut vs net weight roles. Do not derive weights from goods quantity arithmetic.
- Destination / arrival / export / seller / buyer countries are independent roles and must not be copied into each other.
`.trim();
