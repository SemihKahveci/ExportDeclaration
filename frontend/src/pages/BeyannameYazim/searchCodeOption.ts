/**
 * HTML tasarımıyla aynı arama kuralı (arananBul):
 * 1) Tam eşleşme: "kod · ad" | kod | ad
 * 2) Sayıysa 3 haneye pad
 * 3) Kısmi eşleşme yalnız TEK sonuç varsa
 * "T" gibi birden fazla adaya düşen yazılarda null döner — yanlış ülkeye atlama yok.
 */

export type SearchableOption = {
  code: string;
  label: string;
  /** Kod / ad / alias — aramada kullanılır */
  terms?: string[];
};

function upperTr(value: string): string {
  return String(value ?? '').trim().toLocaleUpperCase('tr-TR');
}

function optionTerms(opt: SearchableOption): string[] {
  const fromLabel = opt.label.includes(' · ')
    ? [opt.label, opt.label.split(' · ')[0] ?? '', opt.label.split(' · ').slice(1).join(' · ')]
    : [opt.label];
  return [...fromLabel, opt.code, ...(opt.terms ?? [])]
    .map((item) => String(item ?? '').trim())
    .filter(Boolean);
}

/** Kullanıcının yazdığı metinden kod bulur; belirsizse null. */
export function searchCodeOption(
  raw: string | undefined | null,
  options: SearchableOption[]
): string | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  if (options.length === 0) return null;

  const t = upperTr(text);

  const exact = options.find((opt) =>
    optionTerms(opt).some((term) => upperTr(term) === t)
  );
  if (exact) return exact.code;

  if (/^\d+$/.test(t)) {
    const padded = t.padStart(3, '0').slice(-3);
    const byPad = options.find((opt) => upperTr(opt.code) === padded);
    if (byPad) return byPad.code;
  }

  const partial = options.filter((opt) =>
    optionTerms(opt).some((term) => upperTr(term).includes(t))
  );
  return partial.length === 1 ? partial[0]!.code : null;
}

export function toSearchableKapOptions(
  kap: Array<{ kod: string; label: string }>
): SearchableOption[] {
  return kap.map((opt) => ({
    code: opt.kod,
    label: opt.label,
    terms: [opt.kod, opt.label.split(' · ')[1] ?? ''],
  }));
}

export function toSearchableMenseOptions(
  mense: Array<{
    ulkeNo: string;
    label: string;
    ulkeKodu?: string;
    ulke?: string;
    yUlke?: string;
    aliases?: string[];
  }>
): SearchableOption[] {
  return mense.map((opt) => ({
    code: opt.ulkeNo,
    label: opt.label,
    terms: [
      opt.ulkeNo,
      opt.ulkeKodu,
      opt.ulke,
      opt.yUlke,
      ...(opt.aliases ?? []),
    ].filter(Boolean) as string[],
  }));
}
