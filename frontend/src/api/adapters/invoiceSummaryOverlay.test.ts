import assert from 'node:assert/strict';
import { buildFaturaAciklamasiFromSummary } from './buildFaturaAciklamasi.ts';

/**
 * Overlay sözleşmesi: seçili faturanın 1/2/3 alanları; açıklama şablonla;
 * ham not dökümü yok; kalem listesi burada yok.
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
  lineCount?: number;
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
    'Açıklama / Not Alanı': buildFaturaAciklamasiFromSummary(summary),
  };
}

const xml = overlayFromSummary({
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
  sellerName: 'ÇELİKEL ALÜMİNYUM DÖKÜM İMALAT SAN. VE TİC.A.Ş.',
  sellerTaxId: '2410053479',
  buyerName: 'BUYER LTD',
  lineCount: 4,
  invoiceNotes: [
    'ELLİDOKUZBİNSEKİZYÜZYETMİŞYEDİ EUR VE ONYEDİ CENT BANKA : YAPIKREDİ TOPLAM KAP : 28 PALET BRÜT KG : 4.088,72 NET KG : 3.290,90',
  ],
});

const pdf = overlayFromSummary({
  invoiceNo: 'CLK2026000002140',
  currency: 'EUR',
  deliveryTerm: 'DAP',
  transportMode: 'Karayolu',
  lineCount: 4,
});

assert.equal(xml['Fatura No'], 'CLK2026000002140');
assert.match(xml['Toplam Fatura Bedeli']!, /59\.877,17 EUR/);
assert.equal(xml['Kap Adedi'], '28');
assert.equal(xml['Kap Cinsi'], 'PALET');
// Açıklama = ham fatura notu (şablon yok)
assert.match(xml['Açıklama / Not Alanı']!, /ELLİDOKUZ/);
assert.match(xml['Açıklama / Not Alanı']!, /BANKA : YAPIKREDİ/);
assert.match(xml['Açıklama / Not Alanı']!, /TOPLAM KAP : 28/);
assert.doesNotMatch(xml['Açıklama / Not Alanı']!, /^4\. SATIRDAKİ/);
assert.doesNotMatch(xml['Açıklama / Not Alanı']!, /VERGİ NO: 2410053479/);

// PDF seyrek: kendi alanları; XML'den kopyalanmaz
assert.equal(pdf['Fatura No'], 'CLK2026000002140');
assert.equal(pdf['Toplam Fatura Bedeli'], '');
assert.equal(pdf['Kap Adedi'], '');
assert.equal(pdf['Fatura Tarihi'], '');
assert.notEqual(xml['Toplam Fatura Bedeli'], pdf['Toplam Fatura Bedeli']);

// Kalem listesi overlay'de yok
assert.ok(!Object.keys(xml).includes('lineItems'));

console.log('invoiceSummaryOverlay.test.ts OK');
