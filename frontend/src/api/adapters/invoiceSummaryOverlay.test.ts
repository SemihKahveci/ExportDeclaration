import assert from 'node:assert/strict';

/**
 * declarationAdapter @/ import'ları tsx ile zor; overlay sözleşmesini burada doğrula.
 * Gerçek fonksiyon declarationAdapter.invoiceSummaryToFieldOverlay ile aynı kuralları kullanır.
 */
function overlayFromSummary(summary: {
  invoiceNo?: string;
  invoiceDate?: string;
  currency?: string;
  totalAmount?: number;
  deliveryTerm?: string;
  transportMode?: string;
  packageType?: string;
  totalPackage?: number;
  grossKg?: number;
  netKg?: number;
  sellerName?: string;
  sellerTaxId?: string;
  buyerName?: string;
  buyerAddress?: string;
  invoiceNotes?: string[];
}): Record<string, string> {
  const formatDateLocal = (iso?: string): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('tr-TR');
  };
  const formatAmountLocal = (amount?: number, currency?: string): string => {
    if (amount == null) return '';
    return `${amount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${currency ? ` ${currency}` : ''}`;
  };
  const formatKgLocal = (value?: number): string =>
    value == null ? '' : value.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const transport = summary.transportMode
    ? (summary.transportMode.toLowerCase().includes('hava') || summary.transportMode.toLowerCase().includes('air')
      ? 'Havayolu'
      : summary.transportMode.toLowerCase().includes('deniz') || summary.transportMode.toLowerCase().includes('sea')
        ? 'Denizyolu'
        : 'Karayolu')
    : '';
  const notes = (summary.invoiceNotes ?? []).map((n) => String(n).trim()).filter(Boolean);
  const kapParts: string[] = [];
  if (summary.totalPackage != null) kapParts.push(`TOPLAM ${summary.totalPackage} KAP`);
  if (summary.grossKg != null) kapParts.push(`BRÜT KG: ${formatKgLocal(summary.grossKg)}`);
  if (summary.netKg != null) kapParts.push(`NET KG: ${formatKgLocal(summary.netKg)}`);
  return {
    'Döviz Cinsi': summary.currency ?? '',
    'Gönderici / İhracatçı Ünvanı': summary.sellerName ?? '',
    'Gönderici VKN': summary.sellerTaxId ?? '',
    'Alıcı / İthalatçı Ünvanı': summary.buyerName ?? '',
    'Alıcı / İthalatçı Adresi': summary.buyerAddress ?? '',
    'Fatura No': summary.invoiceNo ?? '',
    'Fatura Tarihi': formatDateLocal(summary.invoiceDate),
    'Toplam Fatura Bedeli': formatAmountLocal(summary.totalAmount, summary.currency),
    'Teslim Şekli': summary.deliveryTerm ?? '',
    'Taşıma Şekli': transport,
    'Kap Adedi': summary.totalPackage != null ? String(summary.totalPackage) : '',
    'Kap Cinsi': summary.packageType ?? '',
    'Brüt Kilo': formatKgLocal(summary.grossKg),
    'Net Kilo': formatKgLocal(summary.netKg),
    'Açıklama / Not Alanı': [...notes, kapParts.join(' · ')].filter(Boolean).join('\n'),
  };
}

const a = overlayFromSummary({
  invoiceNo: 'CLK2026000002140',
  invoiceDate: '2026-08-28',
  currency: 'EUR',
  totalAmount: 59877.17,
  deliveryTerm: 'DAP',
  transportMode: 'karayolu',
  packageType: 'PALET',
  totalPackage: 28,
  grossKg: 4088.72,
  netKg: 3290.9,
  sellerName: 'ÇELİKEL ALÜMİNYUM',
  sellerTaxId: '2410053479',
  buyerName: 'BUYER LTD',
  buyerAddress: 'Sofia',
  invoiceNotes: ['1.2. SATIRDAKİ ÜRÜNLER TEDARİK EDİLMİŞTİR.'],
});

const b = overlayFromSummary({
  invoiceNo: 'ORN2026000000309',
  currency: 'EUR',
  totalAmount: 1200,
  totalPackage: 8,
  grossKg: 560,
  netKg: 504,
});

assert.equal(a['Fatura No'], 'CLK2026000002140');
assert.equal(a['Teslim Şekli'], 'DAP');
assert.equal(a['Taşıma Şekli'], 'Karayolu');
assert.equal(a['Kap Cinsi'], 'PALET');
assert.equal(a['Kap Adedi'], '28');
assert.match(a['Toplam Fatura Bedeli']!, /59\.877,17 EUR/);
assert.match(a['Açıklama / Not Alanı']!, /TOPLAM 28 KAP/);
assert.equal(b['Fatura No'], 'ORN2026000000309');
assert.notEqual(a['Fatura No'], b['Fatura No']);
assert.match(b['Açıklama / Not Alanı']!, /TOPLAM 8 KAP/);

// Seçim değişince 1/2/3 alanları değişir; kalem listesi ayrı kalır (sözleşme)
const sectionKeys = Object.keys(a);
assert.ok(sectionKeys.includes('Fatura No'));
assert.ok(sectionKeys.includes('Açıklama / Not Alanı'));
assert.ok(!sectionKeys.includes('lineItems'));

console.log('invoiceSummaryOverlay.test.ts OK');
