import fs from "node:fs";
import path from "node:path";

/**
 * `backend/data/evrim/ithalat-musteri-gonderici.csv`
 * Müşteri ↔ gönderici eşlemesi (ithalat Yeni Talep / Müşteriler › Göndericiler).
 * Şimdilik ünvan normalize ile eşlenir; Musteri_No wiring sonra.
 */

export type IthalatMusteriGondericiRow = {
  musteriNo: number;
  musteriAdi: string;
  gondericiNo: number;
  gondericiAdi: string;
};

export type IthalatMusteriGondericiTables = {
  sourcePath: string;
  rows: IthalatMusteriGondericiRow[];
  /** normalizeFirmName(musteriAdi) → göndericiler */
  byMusteriAdi: Map<string, IthalatMusteriGondericiRow[]>;
  byMusteriNo: Map<number, IthalatMusteriGondericiRow[]>;
};

let cached: IthalatMusteriGondericiTables | null = null;
let cachedPath: string | null = null;

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLocaleUpperCase("tr-TR")
    .replace(/\s+/g, " ")
    .replace(/İ/g, "I")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Ünvan eşlemesi: noktalama / şirket ekleri farkını yumuşatır. */
export function normalizeIthalatMusteriAdi(value: string): string {
  return normalizeKey(value)
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\b(A|ANONIM|ANONİM)\s*S(?:IRKETI|İRKETİ|IRKETI)?\b/g, "AS")
    .replace(/\b(SAN|SANAYI|SANAYİ)\b/g, "SAN")
    .replace(/\b(TIC|TICARET|TİCARET)\b/g, "TIC")
    .replace(/\b(LTD|LIMITED|LİMİTED)\b/g, "LTD")
    .replace(/\b(VE|&)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveIthalatMusteriGondericiCsvPath(): string | undefined {
  const fromEnv = process.env.ITHALAT_MUSTERI_GONDERICI_CSV?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  const candidates = [
    path.resolve(process.cwd(), "data/evrim/ithalat-musteri-gonderici.csv"),
    path.resolve(process.cwd(), "backend/data/evrim/ithalat-musteri-gonderici.csv"),
    // dist/modules/export-code-tables → /app/backend/data/...
    path.resolve(__dirname, "../../../../backend/data/evrim/ithalat-musteri-gonderici.csv"),
    path.resolve(__dirname, "../../../data/evrim/ithalat-musteri-gonderici.csv"),
    path.resolve(__dirname, "../../data/evrim/ithalat-musteri-gonderici.csv"),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function parseCsvLine(line: string): string[] {
  // Semicolon-separated; fields are plain (no embedded quotes expected in source).
  return line.split(";").map((cell) => cell.trim());
}

export function resetIthalatMusteriGondericiCache(): void {
  cached = null;
  cachedPath = null;
}

export function loadIthalatMusteriGondericiTables(forcePath?: string): IthalatMusteriGondericiTables | null {
  const sourcePath = forcePath ?? resolveIthalatMusteriGondericiCsvPath();
  if (!sourcePath) return null;
  if (cached && cachedPath === sourcePath && !forcePath) return cached;

  const raw = fs.readFileSync(sourcePath, "utf8").replace(/^\uFEFF/, "");
  const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) return null;

  const header = parseCsvLine(lines[0]!).map((h) => h.toLowerCase());
  const idxMusteriNo = header.indexOf("musteri_no");
  const idxMusteriAdi = header.indexOf("musteri_adi");
  const idxGondericiNo = header.indexOf("gonderici_no");
  const idxGondericiAdi = header.indexOf("gonderici_adi");
  if (idxMusteriNo < 0 || idxMusteriAdi < 0 || idxGondericiNo < 0 || idxGondericiAdi < 0) {
    throw new Error(`ithalat-musteri-gonderici.csv kolonları eksik: ${header.join(",")}`);
  }

  const rows: IthalatMusteriGondericiRow[] = [];
  const byMusteriAdi = new Map<string, IthalatMusteriGondericiRow[]>();
  const byMusteriNo = new Map<number, IthalatMusteriGondericiRow[]>();
  const seen = new Set<string>();

  for (const line of lines.slice(1)) {
    const cols = parseCsvLine(line);
    const musteriNo = Number(cols[idxMusteriNo]);
    const musteriAdi = cols[idxMusteriAdi] ?? "";
    const gondericiNo = Number(cols[idxGondericiNo]);
    const gondericiAdi = cols[idxGondericiAdi] ?? "";
    if (!Number.isFinite(musteriNo) || !Number.isFinite(gondericiNo) || !musteriAdi || !gondericiAdi) continue;

    const dedupeKey = `${musteriNo}|${gondericiNo}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const item: IthalatMusteriGondericiRow = { musteriNo, musteriAdi, gondericiNo, gondericiAdi };
    rows.push(item);

    const adiKey = normalizeIthalatMusteriAdi(musteriAdi);
    if (adiKey) {
      const list = byMusteriAdi.get(adiKey) ?? [];
      list.push(item);
      byMusteriAdi.set(adiKey, list);
    }
    const byNo = byMusteriNo.get(musteriNo) ?? [];
    byNo.push(item);
    byMusteriNo.set(musteriNo, byNo);
  }

  cached = { sourcePath, rows, byMusteriAdi, byMusteriNo };
  cachedPath = sourcePath;
  return cached;
}

function sortGondericiRows(rows: IthalatMusteriGondericiRow[]): IthalatMusteriGondericiRow[] {
  return [...rows].sort(
    (a, b) => a.gondericiNo - b.gondericiNo || a.gondericiAdi.localeCompare(b.gondericiAdi, "tr")
  );
}

/** CSV’deki benzersiz müşteriler (Musteri_No + Musteri_Adi). */
export function listUniqueIthalatMusteriler(): Array<{ musteriNo: number; musteriAdi: string }> {
  const tables = loadIthalatMusteriGondericiTables();
  if (!tables) return [];
  const out: Array<{ musteriNo: number; musteriAdi: string }> = [];
  for (const [musteriNo, rows] of tables.byMusteriNo) {
    const first = rows[0];
    if (!first) continue;
    out.push({ musteriNo, musteriAdi: first.musteriAdi });
  }
  return out.sort((a, b) => a.musteriAdi.localeCompare(b.musteriAdi, "tr"));
}

export function listIthalatGondericiByMusteriNo(musteriNo: number): IthalatMusteriGondericiRow[] {
  const tables = loadIthalatMusteriGondericiTables();
  if (!tables || !Number.isFinite(musteriNo)) return [];
  return sortGondericiRows(tables.byMusteriNo.get(musteriNo) ?? []);
}

export function listIthalatGondericiByMusteriAdi(musteriAdi: string): IthalatMusteriGondericiRow[] {
  const tables = loadIthalatMusteriGondericiTables();
  if (!tables) return [];
  const key = normalizeIthalatMusteriAdi(musteriAdi);
  if (!key) return [];

  const exact = tables.byMusteriAdi.get(key);
  if (exact?.length) return sortGondericiRows(exact);

  // Kısmi ünvan: CSV adı seçilen müşteri adını içeriyor veya tersi (min 8 karakter).
  if (key.length < 8) return [];
  const fuzzy: IthalatMusteriGondericiRow[] = [];
  const seenNos = new Set<number>();
  for (const [adi, list] of tables.byMusteriAdi) {
    if (!(adi.includes(key) || key.includes(adi))) continue;
    for (const row of list) {
      if (seenNos.has(row.gondericiNo)) continue;
      seenNos.add(row.gondericiNo);
      fuzzy.push(row);
    }
  }
  return sortGondericiRows(fuzzy);
}
