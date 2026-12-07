import { getByPath } from "../../common/utils/getByPath.js";
import type { DocumentTypeValue } from "../../common/enums/documentType.js";
import type { ExtractedSource, FieldResolution, GoodsLine, NormalizedDeclaration } from "./normalizedDeclaration.types.js";
import { goodsLineSourcePriority, sourcePriorityRules } from "./sourcePriority.rules.js";

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

export function resolveField(
  path: string,
  extractedSources: ExtractedSource[],
  priorityOverride?: DocumentTypeValue[]
): FieldResolution {
  // İthalat müşteri/gönderici kuralları override verir; aksi halde ihracat global sırası.
  const priorities =
    priorityOverride && priorityOverride.length > 0
      ? priorityOverride
      : (sourcePriorityRules[path] ?? []);

  for (const sourceType of priorities) {
    const matches = extractedSources.filter((x) => x.type === sourceType);
    for (const source of matches) {
      const value = getByPath(source.data, path);
      if (!isEmpty(value)) {
        return { value: value as unknown, sourceType };
      }
    }
  }

  return { value: null, sourceType: null };
}

function setPartyNested(
  target: NormalizedDeclaration["parties"],
  prefix: "seller" | "buyer" | "notify",
  sources: ExtractedSource[],
  trace: Record<string, { value: unknown; source: DocumentTypeValue | null }>,
  pathPriorities?: Record<string, DocumentTypeValue[]>
): void {
  const base = `parties.${prefix}`;
  for (const sub of ["name", "taxNo", "address", "country"] as const) {
    const path = `${base}.${sub}`;
    const { value, sourceType } = resolveField(path, sources, pathPriorities?.[path]);
    if (!isEmpty(value)) {
      const party = (target[prefix] ??= {});
      (party as Record<string, unknown>)[sub] = value;
      trace[path] = { value, source: sourceType };
    }
  }
}

const GOODS_LINE_FILL_KEYS = [
  "hsCode",
  "itemNo",
  "productCode",
  "description",
  "quantity",
  "unit",
  "unitPrice",
  "lineTotal",
  "origin",
  "grossKg",
  "netKg",
  "invoiceNo",
  "packageType",
  // manufacturerNo / manufacturerType: yalnız UBL note kuralları yazar.
  // PDF fillMissing ile XML’in bilinçli boş I satırına gönderen basılmasın.
] as const;

/** Birincil kaynak satırına, yalnızca boş alanları ikincil kaynaktan doldur. */
export function fillMissingGoodsLineFields(target: GoodsLine, source: GoodsLine): void {
  for (const key of GOODS_LINE_FILL_KEYS) {
    if (!isEmpty(target[key]) || isEmpty(source[key])) continue;
    (target as unknown as Record<string, unknown>)[key] = source[key];
  }
}

function resolveGoodsLines(
  sources: ExtractedSource[],
  goodsPriorityOverride?: DocumentTypeValue[] | null
): { lines: GoodsLine[]; source: DocumentTypeValue | null } {
  let primary: { lines: GoodsLine[]; source: DocumentTypeValue } | undefined;
  const priority =
    goodsPriorityOverride && goodsPriorityOverride.length > 0
      ? goodsPriorityOverride
      : goodsLineSourcePriority;
  for (const sourceType of priority) {
    const matches = sources.filter((x) => x.type === sourceType);
    for (const source of matches) {
      const raw = source.data?.goodsLines;
      if (!Array.isArray(raw) || raw.length === 0) continue;
      const lines = raw.map((row, idx) => normalizeGoodsLine(row as Record<string, unknown>, idx + 1));
      if (!primary) {
        primary = { lines, source: sourceType };
        continue;
      }
      // XML satır yapısı korunur; PDF vb. yalnızca eksik alanları doldurur (çift satır yok).
      for (let i = 0; i < primary.lines.length; i++) {
        const filler = lines[i];
        if (filler) fillMissingGoodsLineFields(primary.lines[i]!, filler);
      }
    }
  }
  return primary ?? { lines: [], source: null };
}

function normalizeGoodsLine(row: Record<string, unknown>, fallbackLineNo: number): GoodsLine {
  const lineNo = Number(row.lineNo ?? row.LineNo ?? fallbackLineNo) || fallbackLineNo;
  return {
    lineNo,
    hsCode: stringOrUndef(row.hsCode ?? row.HSCode),
    itemNo: stringOrUndef(row.itemNo ?? row.ItemNo),
    productCode: stringOrUndef(row.productCode ?? row.ProductCode),
    description: stringOrUndef(row.description ?? row.Description),
    quantity: numberOrUndef(row.quantity ?? row.Quantity),
    unit: stringOrUndef(row.unit ?? row.Unit),
    unitPrice: numberOrUndef(row.unitPrice ?? row.UnitPrice),
    lineTotal: numberOrUndef(row.lineTotal ?? row.LineTotal),
    origin: stringOrUndef(row.origin ?? row.Origin),
    grossKg: numberOrUndef(row.grossKg ?? row.GrossKg),
    netKg: numberOrUndef(row.netKg ?? row.NetKg),
    invoiceNo: stringOrUndef(row.invoiceNo ?? row.InvoiceNo),
    packageType: stringOrUndef(row.packageType ?? row.PackageType),
    manufacturerNo: numberOrUndef(row.manufacturerNo ?? row.ManufacturerNo),
    manufacturerType: stringOrUndef(row.manufacturerType ?? row.ManufacturerType),
  };
}

/** Çoklu fatura notlarını birleştir (açıklama için). İmalatçı bu notlardan yeniden çözülmez. */
function resolveInvoiceNotes(sources: ExtractedSource[]): string[] {
  const collected: string[] = [];
  const seen = new Set<string>();
  for (const sourceType of sourcePriorityRules.invoiceNotes ?? ["E_INVOICE_XML", "INVOICE", "EXPORT_INVOICE"]) {
    const matches = sources.filter((x) => x.type === sourceType);
    for (const source of matches) {
      const raw = source.data?.invoiceNotes;
      if (!Array.isArray(raw)) continue;
      for (const item of raw) {
        const note = String(item ?? "").trim();
        if (!note || seen.has(note)) continue;
        seen.add(note);
        collected.push(note);
      }
    }
    // Öncelik tipinde not bulunduysa alt tiplere inme (XML varken PDF notu ekleme)
    if (collected.length > 0) return collected;
  }
  return [];
}

function stringOrUndef(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  return s === "" ? undefined : s;
}

function numberOrUndef(v: unknown): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function assignScalar(
  target: Record<string, unknown>,
  path: string,
  sources: ExtractedSource[],
  trace: Record<string, { value: unknown; source: DocumentTypeValue | null }>,
  pathPriorities?: Record<string, DocumentTypeValue[]>
): void {
  const { value, sourceType } = resolveField(path, sources, pathPriorities?.[path]);
  if (!isEmpty(value)) {
    const parts = path.split(".");
    let cur: Record<string, unknown> = target;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i]!;
      cur[p] ??= {};
      cur = cur[p] as Record<string, unknown>;
    }
    cur[parts[parts.length - 1]!] = value;
    trace[path] = { value, source: sourceType };
  }
}

export type BuildNormalizedOptions = {
  /** İthalat gönderici kurallarından path öncelikleri; yoksa ihracat global kuralları. */
  pathPriorities?: Record<string, DocumentTypeValue[]>;
  goodsLinePriority?: DocumentTypeValue[] | null;
};

export function buildNormalizedDeclaration(
  sources: ExtractedSource[],
  options?: BuildNormalizedOptions
): {
  normalized: NormalizedDeclaration;
  sourceTrace: Record<string, { value: unknown; source: DocumentTypeValue | null }>;
} {
  const pathPriorities = options?.pathPriorities;
  const trace: Record<string, { value: unknown; source: DocumentTypeValue | null }> = {};
  const normalized: NormalizedDeclaration = {
    header: {},
    parties: {},
    trade: {},
    transport: {},
    packageInfo: {},
    goodsLines: []
  };

  const flatTarget = normalized as unknown as Record<string, unknown>;

  for (const path of [
    "header.invoiceNo",
    "header.invoiceDate",
    "header.currency",
    "header.totalAmount",
    "trade.deliveryTerm",
    "transport.mode",
    "packageInfo.totalPackage",
    "packageInfo.packageType",
    "packageInfo.grossKg",
    "packageInfo.netKg",
    "finance.freight",
    "finance.insurance",
    "documents.circulationDocumentNo",
    "documents.originDocumentNo",
    "documents.previousDocumentNo",
  ]) {
    assignScalar(flatTarget, path, sources, trace, pathPriorities);
  }

  setPartyNested(normalized.parties, "seller", sources, trace, pathPriorities);
  setPartyNested(normalized.parties, "buyer", sources, trace, pathPriorities);


  const { lines, source } = resolveGoodsLines(sources, options?.goodsLinePriority);
  normalized.goodsLines = lines;
  if (lines.length > 0) {
    trace["goodsLines"] = { value: lines, source };
  }

  const invoiceNotes = resolveInvoiceNotes(sources);
  if (invoiceNotes.length > 0) {
    normalized.invoiceNotes = invoiceNotes;
    trace.invoiceNotes = { value: invoiceNotes, source: resolveField("invoiceNotes", sources).sourceType };
  }

  const evrim = sources.find((s) => s.data.evrimHeader)?.data.evrimHeader;
  if (evrim && typeof evrim === "object") {
    normalized.evrimHeader = evrim as NormalizedDeclaration["evrimHeader"];
  }

  return { normalized, sourceTrace: trace };
}
