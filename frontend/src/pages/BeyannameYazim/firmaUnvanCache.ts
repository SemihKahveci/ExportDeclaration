/** Oturum boyunca imalatçı/gönderici unvan cache — panel remount’ta boş flash olmasın. */
const cache = new Map<string, string>();

export function peekFirmaUnvan(id: string): string | undefined {
  return cache.get(id);
}

export function peekFirmaUnvanMap(ids: Iterable<string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of ids) {
    const ad = cache.get(id);
    if (ad) out[id] = ad;
  }
  return out;
}

export function rememberFirmaUnvan(id: string, unvan: string): void {
  const key = String(id ?? '').trim();
  const ad = String(unvan ?? '').trim();
  if (!key || !ad) return;
  cache.set(key, ad);
}

export function rememberFirmaUnvanMap(entries: Record<string, string>): void {
  for (const [id, unvan] of Object.entries(entries)) {
    rememberFirmaUnvan(id, unvan);
  }
}
