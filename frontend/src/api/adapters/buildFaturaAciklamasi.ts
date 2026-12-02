import type { NormalizedDeclaration } from '@/api/types/document.types';

function formatKgTr(value: number): string {
  return value.toLocaleString('tr-TR', { maximumFractionDigits: 3 });
}

function upperTr(value: string): string {
  return value.trim().toLocaleUpperCase('tr-TR');
}

/** Örnek HTML: "TOPLAM 18 KAP · BRÜT KG: 1.320 · NET KG: 1.184" */
export function buildKapKgLine(pkg: NormalizedDeclaration['packageInfo']): string {
  const parts: string[] = [];
  if (pkg.totalPackage != null && Number.isFinite(pkg.totalPackage)) {
    parts.push(`TOPLAM ${pkg.totalPackage} KAP`);
  }
  if (pkg.grossKg != null && Number.isFinite(pkg.grossKg)) {
    parts.push(`BRÜT KG: ${formatKgTr(pkg.grossKg)}`);
  }
  if (pkg.netKg != null && Number.isFinite(pkg.netKg)) {
    parts.push(`NET KG: ${formatKgTr(pkg.netKg)}`);
  }
  return parts.join(' · ');
}

/** "ÖRNEK PLASTİK SAN. A.Ş." → "ÖRNEK PLASTİK SAN. A.Ş.'DEN" */
export function withDenSuffix(unvan: string): string {
  const name = upperTr(unvan).replace(/'DEN\s*$/i, '').replace(/’DEN\s*$/i, '').trim();
  if (!name) return '';
  return `${name}'DEN`;
}

/**
 * HTML şablon: satır numarası sabit "4." — kalem sayısından bağımsız.
 * Örnek: "4. SATIRDAKİ ÜRÜNLER …'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: …"
 */
export function buildTedarikLine(_lineNos: number[], unvan: string, vergiNo: string): string {
  const name = withDenSuffix(unvan);
  const vkn = vergiNo.replace(/\D/g, '');
  const parts = ['4. SATIRDAKİ ÜRÜNLER'];
  if (name) parts.push(`${name} TEDARİK EDİLMİŞTİR.`);
  else parts.push('TEDARİK EDİLMİŞTİR.');
  if (vkn) parts.push(`VERGİ NO: ${vkn}`);
  return parts.join(' ');
}

type TedarikHit = { lineNos: number[]; unvan: string; vergiNo: string };

function joinedNotes(norm: NormalizedDeclaration): string {
  return (norm.invoiceNotes ?? [])
    .map((item) => String(item ?? '').replace(/-{4,}/g, ' ').replace(/[^\S\n]+/g, ' ').trim())
    .filter(Boolean)
    .join(' | ');
}

/** Kap/tedarik/ödeme/ülke etiketi dışı serbest notlar (LF korunur). */
export function freeFormInvoiceNotes(notes: string[] | undefined): string[] {
  if (!notes?.length) return [];
  return notes
    .map((item) => String(item ?? '').replace(/-{4,}/g, ' ').replace(/[^\S\n]+/g, ' ').trim())
    .filter(Boolean)
    .filter((note) => {
      const u = note.toLocaleUpperCase('tr-TR');
      if (/^#\s*YALNIZ/i.test(note)) return false;
      if (/TOPLAM\s+KAP|BR[UÜ]T\s*A|NET\s*A|PE[SŞ][Iİ]N\s*[OÖ]DEME|ÖDEME\s*[SŞ]EKL|ODEME\s*SEKL|TA[SŞ]IMA\s*[SŞ]EKL|TESL[Iİ]M\s*[SŞ]EKL/i.test(u)) {
        return false;
      }
      if (/SATIRDAK[İI][\s\S]*TEDAR|VERG[İI]\s*NO\s*[:：]?\s*\d{10,11}/i.test(u)) return false;
      if (/^(TURKEY|TÜRKİYE|FRANCE|GERMANY|ITALY|CHINA|SPAIN|POLAND|INDIA|ROMANIA|MOROCCO|SERBIA|INDONESIA|U\.K)\s*$/i.test(note)) {
        return false;
      }
      return true;
    });
}

function allLineNos(norm: NormalizedDeclaration): number[] {
  return (norm.goodsLines ?? [])
    .map((g) => g.lineNo)
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0);
}

/** Note içinden "N. SATIRDAKİ … TEDARİK … VERGİ NO" kalıplarını çıkar. */
export function extractTedarikHits(notesText: string): TedarikHit[] {
  if (!notesText.trim()) return [];
  const upper = upperTr(notesText);
  const hits: TedarikHit[] = [];

  const fullRe =
    /(\d+(?:\s*(?:VE|,|\/|\.)\s*\d+)*)\s*\.?\s*SATIR(?:DAK[İI]|LAR(?:DA)?)\s*(?:ÜRÜNLER(?:[İI])?)?\s+(.+?)(?:'DEN|’DEN|DEN)\s+TEDAR[İI]K\s+ED[İI]LM[İI][ŞS]T[İI]R\.?\s*(?:VERG[İI]\s*NO\s*[:：]?\s*(\d{10,11}))?/gi;
  for (const m of upper.matchAll(fullRe)) {
    const lineNos = m[1]!
      .split(/\s*(?:VE|,|\/|\.)\s*/i)
      .map((n) => Number(n.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    const unvan = String(m[2] ?? '').replace(/\s+/g, ' ').trim();
    const vergiNo = String(m[3] ?? '').replace(/\D/g, '');
    if (unvan || vergiNo) hits.push({ lineNos, unvan, vergiNo });
  }
  if (hits.length) return hits;

  const rangeRe = /(\d+)\s*[-–]\s*(\d+)[^\d]{0,80}?(\d{10,11})/g;
  for (const m of upper.matchAll(rangeRe)) {
    const from = Number(m[1]);
    const to = Number(m[2]);
    const vergiNo = m[3]!;
    const lineNos: number[] = [];
    for (let i = from; i <= to; i++) lineNos.push(i);
    hits.push({ lineNos, unvan: '', vergiNo });
  }

  const satirVknRe =
    /(\d+(?:\s*(?:VE|,|\/|\.)\s*\d+)*)\s*\.?\s*SATIR(?:DAK[İI]|LAR(?:DA)?)[\s\S]{0,400}?(?:VERG[İI]\s*NO\s*[:：]?\s*)?(\d{10,11})/gi;
  for (const m of upper.matchAll(satirVknRe)) {
    const lineNos = m[1]!
      .split(/\s*(?:VE|,|\/|\.)\s*/i)
      .map((n) => Number(n.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    hits.push({ lineNos, unvan: '', vergiNo: m[2]! });
  }

  if (!hits.length) {
    const vkn = upper.match(/VERG[İI]\s*NO\s*[:：]?\s*(\d{10,11})/)?.[1];
    const name =
      upper.match(/([A-ZÇĞİÖŞÜ0-9.\/&\-\s]{5,80}?(?:A\.?\s*Ş\.?|LTD\.?(?:\s*ŞT[İI])?))\s*(?:'DEN|’DEN|DEN)?\s*TEDAR/i)?.[1]
      ?? '';
    if (vkn || name) hits.push({ lineNos: [], unvan: name.trim(), vergiNo: vkn ?? '' });
  }

  return hits;
}

function resolveKapKg(norm: NormalizedDeclaration, notesText: string): string {
  const fromPkg = buildKapKgLine(norm.packageInfo ?? {});
  if (fromPkg) return fromPkg;

  const upper = upperTr(notesText);
  const kap = upper.match(/TOPLAM\s+KAP\s*[:：]?\s*([0-9][0-9.\s,]*)/i)?.[1]
    ?? upper.match(/TOPLAM\s+([0-9][0-9.\s,]*)\s*KAP/i)?.[1];
  const brut = upper.match(/BR[UÜ]T\s*(?:KG|AĞIRLIK)?\s*[:：]?\s*([0-9][0-9.\s,]*)/i)?.[1];
  const net = upper.match(/NET\s*(?:KG|AĞIRLIK)?\s*[:：]?\s*([0-9][0-9.\s,]*)/i)?.[1];

  const parseTr = (raw?: string): number | undefined => {
    if (!raw) return undefined;
    const t = raw.replace(/\s/g, '');
    const normalized = t.includes(',')
      ? t.replace(/\./g, '').replace(',', '.')
      : t.replace(/\./g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : undefined;
  };

  return buildKapKgLine({
    totalPackage: parseTr(kap),
    grossKg: parseTr(brut),
    netKg: parseTr(net),
  });
}

/** Eski/eksik draft: yalnızca TOPLAM KAP satırı → şablon yeniden üretilsin. */
export function isTotalsOnlyAciklama(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (/SATIRDAK[İI]|TEDAR[İI]K|VERG[İI]\s*NO/i.test(t)) return false;
  return /^TOPLAM\s+.+(KAP|BR[UÜ]T|NET)/i.test(t) && !t.includes('\n');
}

/** Seçili fatura özetinden aynı şablon (ham fatura notu dökümü yok). */
export function buildFaturaAciklamasiFromSummary(summary: {
  sellerName?: string;
  sellerTaxId?: string;
  totalPackage?: number;
  grossKg?: number;
  netKg?: number;
  lineCount?: number;
  invoiceNotes?: string[];
}): string {
  const notesText = (summary.invoiceNotes ?? [])
    .map((item) => String(item ?? '').replace(/-{4,}/g, ' ').replace(/[^\S\n]+/g, ' ').trim())
    .filter(Boolean)
    .join(' | ');
  const lines: string[] = [];
  const sellerUnvan = String(summary.sellerName ?? '').trim();
  const sellerVkn = String(summary.sellerTaxId ?? '').replace(/\D/g, '');
  const lineNos = summary.lineCount && summary.lineCount > 0
    ? Array.from({ length: summary.lineCount }, (_, i) => i + 1)
    : [];

  const tedarikHits = extractTedarikHits(notesText);
  for (const hit of tedarikHits) {
    const unvan = hit.unvan || sellerUnvan;
    const vkn = hit.vergiNo || sellerVkn;
    const nos = hit.lineNos.length ? hit.lineNos : lineNos;
    if (!unvan && !vkn) continue;
    lines.push(buildTedarikLine(nos, unvan, vkn));
  }
  if (!lines.length && (sellerUnvan || sellerVkn)) {
    lines.push(buildTedarikLine(lineNos, sellerUnvan, sellerVkn));
  }

  let totals = buildKapKgLine({
    totalPackage: summary.totalPackage,
    grossKg: summary.grossKg,
    netKg: summary.netKg,
  });
  if (!totals && notesText) {
    totals = resolveKapKg({ packageInfo: {} } as NormalizedDeclaration, notesText);
  }
  if (totals) lines.push(totals);

  for (const free of freeFormInvoiceNotes(summary.invoiceNotes)) {
    lines.push(free);
  }

  return lines.join('\n');
}

/**
 * Yazım “Fatura açıklaması” — örnek HTML cümle şekli ve sırası:
 * 1) 4. SATIRDAKİ ÜRÜNLER …'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: …
 * 2) TOPLAM N KAP · BRÜT KG: … · NET KG: …
 */
export function buildFaturaAciklamasi(norm: NormalizedDeclaration): string {
  const notesText = joinedNotes(norm);
  const lines: string[] = [];
  const sellerUnvan = String(norm.parties?.seller?.name ?? '').trim();
  const sellerVkn = String(norm.parties?.seller?.taxNo ?? '').replace(/\D/g, '');
  const lineNos = allLineNos(norm);

  const tedarikHits = extractTedarikHits(notesText);
  for (const hit of tedarikHits) {
    const unvan = hit.unvan || sellerUnvan;
    const vkn = hit.vergiNo || sellerVkn;
    const nos = hit.lineNos.length ? hit.lineNos : lineNos;
    if (!unvan && !vkn) continue;
    lines.push(buildTedarikLine(nos, unvan, vkn));
  }

  // Note’ta tedarik yoksa: Firma (gönderici) unvan + VKN ile HTML şablon satırı
  if (!lines.length && (sellerUnvan || sellerVkn)) {
    const foreign = (norm.goodsLines ?? [])
      .filter((g) => g.manufacturerType === 'T')
      .map((g) => g.lineNo)
      .filter((n): n is number => typeof n === 'number' && n > 0);
    lines.push(buildTedarikLine(foreign.length ? foreign : lineNos, sellerUnvan, sellerVkn));
  }

  const totals = resolveKapKg(norm, notesText);
  if (totals) lines.push(totals);

  for (const free of freeFormInvoiceNotes(norm.invoiceNotes)) {
    lines.push(free);
  }

  return lines.join('\n');
}
