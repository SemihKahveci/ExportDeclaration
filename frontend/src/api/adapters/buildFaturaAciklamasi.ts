import type { NormalizedDeclaration } from '@/api/types/document.types';

function formatKgTr(value: number): string {
  return value.toLocaleString('tr-TR', { maximumFractionDigits: 3 });
}

function upperTr(value: string): string {
  return value.trim().toLocaleUpperCase('tr-TR');
}

/** Örnek: "TOPLAM 18 KAP · BRÜT KG: 1.320 · NET KG: 1.184" — kap/kilo alanları için yardımcı. */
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
 * Eski HTML şablon satırı (artık açıklama üretiminde kullanılmaz; test / yardımcı).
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

/** Note satırlarını temizle (LF korunur); boşları at. */
export function normalizeInvoiceNoteLines(notes: string[] | undefined): string[] {
  if (!notes?.length) return [];
  return notes
    .map((item) => String(item ?? '').replace(/-{4,}/g, ' ').replace(/[^\S\n]+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Yazım “Fatura açıklaması”: XML/fatura `invoiceNotes` neyse o (şablon yok).
 * Birden fazla note satırı `\n` ile birleştirilir; note içi LF korunur.
 */
export function formatInvoiceNotesAsAciklama(notes: string[] | undefined): string {
  return normalizeInvoiceNoteLines(notes).join('\n');
}

/** @deprecated Serbest-not filtresi; açıklama artık ham note dökümü. */
export function freeFormInvoiceNotes(notes: string[] | undefined): string[] {
  if (!notes?.length) return [];
  return normalizeInvoiceNoteLines(notes).filter((note) => {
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

/** Note içinden "N. SATIRDAKİ … TEDARİK … VERGİ NO" kalıplarını çıkar (imalatçı / yardımcı). */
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

/**
 * Draft açıklamayı ez: yalnız TOPLAM satırı veya eski üretilmiş şablon.
 * Gerçek fatura notu / kullanıcı düzenlemesi korunur.
 */
export function isTotalsOnlyAciklama(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  // Eski FE şablonu: "4. SATIRDAKİ … TEDARİK …" + isteğe bağlı TOPLAM satırı
  if (/^4\.\s*SATIRDAK[İI]\s+ÜRÜNLER[\s\S]*TEDAR[İI]K\s+ED[İI]LM/i.test(t)) return true;
  if (/SATIRDAK[İI]|TEDAR[İI]K|VERG[İI]\s*NO/i.test(t)) return false;
  return /^TOPLAM\s+.+(KAP|BR[UÜ]T|NET)/i.test(t) && !t.includes('\n');
}

/** Seçili fatura özetinden açıklama = ham invoiceNotes. */
export function buildFaturaAciklamasiFromSummary(summary: {
  sellerName?: string;
  sellerTaxId?: string;
  totalPackage?: number;
  grossKg?: number;
  netKg?: number;
  lineCount?: number;
  invoiceNotes?: string[];
}): string {
  return formatInvoiceNotesAsAciklama(summary.invoiceNotes);
}

/** Normalize / beyanname açıklama = ham invoiceNotes (şablon yok). */
export function buildFaturaAciklamasi(norm: NormalizedDeclaration): string {
  return formatInvoiceNotesAsAciklama(norm.invoiceNotes);
}
