import assert from 'node:assert/strict';
import {
  buildFaturaAciklamasi,
  buildFaturaAciklamasiFromSummary,
  buildKapKgLine,
  buildTedarikLine,
  extractTedarikHits,
  formatInvoiceNotesAsAciklama,
  freeFormInvoiceNotes,
  isTotalsOnlyAciklama,
  withDenSuffix,
} from './buildFaturaAciklamasi';

assert.equal(
  buildKapKgLine({ totalPackage: 18, grossKg: 1320, netKg: 1184 }),
  'TOPLAM 18 KAP · BRÜT KG: 1.320 · NET KG: 1.184'
);

assert.equal(withDenSuffix('ÖRNEK PLASTİK SAN. A.Ş.'), "ÖRNEK PLASTİK SAN. A.Ş.'DEN");

assert.equal(
  buildTedarikLine([4], 'ÖRNEK PLASTİK SAN. A.Ş.', '1111111111'),
  "4. SATIRDAKİ ÜRÜNLER ÖRNEK PLASTİK SAN. A.Ş.'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 1111111111"
);

// Açıklama = ham note; şablon/ ekstra TOPLAM üretilmez
const htmlLike = buildFaturaAciklamasi({
  header: {},
  parties: {},
  trade: {},
  transport: {},
  packageInfo: { totalPackage: 18, grossKg: 1320, netKg: 1184 },
  goodsLines: [],
  invoiceNotes: [
    "4. SATIRDAKİ ÜRÜNLER ÖRNEK PLASTİK SAN. A.Ş.'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 1111111111",
  ],
});
assert.equal(
  htmlLike,
  "4. SATIRDAKİ ÜRÜNLER ÖRNEK PLASTİK SAN. A.Ş.'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 1111111111"
);

const hits = extractTedarikHits("4. SATIRDAKİ ÜRÜNLER ÖRNEK PLASTİK SAN. A.Ş.'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 1111111111");
assert.equal(hits.length, 1);
assert.deepEqual(hits[0]!.lineNos, [4]);
assert.match(hits[0]!.unvan, /ÖRNEK PLASTİK/);
assert.equal(hits[0]!.vergiNo, '1111111111');

// Note’ta ne varsa o — göndericiden uydurma tedarik satırı yok
const fromFirma = buildFaturaAciklamasi({
  header: {},
  parties: { seller: { name: 'ÇELİKEL ALÜMİNYUM DÖKÜM İMALAT SAN. VE TİC.A.Ş.', taxNo: '2410053479' } },
  trade: {},
  transport: {},
  packageInfo: { totalPackage: 28, grossKg: 4088.72, netKg: 3290.9 },
  goodsLines: [
    { lineNo: 1, manufacturerType: 'I' },
    { lineNo: 2, manufacturerType: 'I' },
  ],
  invoiceNotes: ['EXW MALLARIMIZ TÜRK MENŞEİLİDİR. TOPLAM KAP : 28 BRÜT KG : 4.088,72 NET KG : 3.290,9 BANKA : ZİRAAT'],
});
assert.equal(
  fromFirma,
  'EXW MALLARIMIZ TÜRK MENŞEİLİDİR. TOPLAM KAP : 28 BRÜT KG : 4.088,72 NET KG : 3.290,9 BANKA : ZİRAAT'
);
assert.match(fromFirma, /BANKA/);
assert.doesNotMatch(fromFirma, /^4\. SATIRDAKİ/);

assert.equal(isTotalsOnlyAciklama('TOPLAM 28 KAP - BRÜT KG: 4.088,72 - NET KG: 3.290,9'), true);
assert.equal(
  isTotalsOnlyAciklama(
    "4. SATIRDAKİ ÜRÜNLER ÇELİKEL'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 2410053479\nTOPLAM 28 KAP · BRÜT KG: 4.088,72"
  ),
  true
);
assert.equal(isTotalsOnlyAciklama(fromFirma), false);

const fromSummary = buildFaturaAciklamasiFromSummary({
  sellerName: 'ÇELİKEL ALÜMİNYUM DÖKÜM İMALAT SAN. VE TİC.A.Ş.',
  sellerTaxId: '2410053479',
  totalPackage: 28,
  grossKg: 4088.72,
  netKg: 3290.9,
  lineCount: 4,
  invoiceNotes: ['ELLİDOKUZ… BANKA : YAPIKREDİ TOPLAM KAP : 28 BRÜT KG : 4.088,72'],
});
assert.equal(fromSummary, 'ELLİDOKUZ… BANKA : YAPIKREDİ TOPLAM KAP : 28 BRÜT KG : 4.088,72');
assert.match(fromSummary, /BANKA/);
assert.doesNotMatch(fromSummary, /^4\. SATIRDAKİ/);

const veHits = extractTedarikHits(
  "2 VE 5. SATIRDAKİ ÜRÜNLER BARTEK ELEKTRİK SİSTEMLERİ SAN. VE TİC. A.Ş.'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: 1421422185"
);
assert.deepEqual(veHits[0]?.lineNos, [2, 5]);
assert.equal(veHits[0]?.vergiNo, '1421422185');

const free = freeFormInvoiceNotes([
  'TOPLAM KAP:1',
  'TEST SATIR BİR\nTEST SATIR İKİ\n\nTEST SATIR DÖRT',
  '#DOVIZ TEST',
  'OK',
  'PEŞİN ÖDEME',
]);
assert.deepEqual(free, ['TEST SATIR BİR\nTEST SATIR İKİ\n\nTEST SATIR DÖRT', '#DOVIZ TEST', 'OK']);

const withFree = buildFaturaAciklamasiFromSummary({
  sellerName: 'X A.Ş.',
  sellerTaxId: '1111111111',
  totalPackage: 1,
  lineCount: 1,
  invoiceNotes: ['TEST SATIR BİR\nTEST SATIR İKİ', '#DOVIZ TEST', 'OK', 'TOPLAM KAP:1'],
});
assert.equal(
  withFree,
  formatInvoiceNotesAsAciklama(['TEST SATIR BİR\nTEST SATIR İKİ', '#DOVIZ TEST', 'OK', 'TOPLAM KAP:1'])
);
assert.match(withFree, /TEST SATIR BİR\nTEST SATIR İKİ/);
assert.match(withFree, /#DOVIZ TEST/);
assert.match(withFree, /\nOK\n/);
assert.match(withFree, /TOPLAM KAP:1/);

assert.equal(buildFaturaAciklamasiFromSummary({ sellerName: 'X', invoiceNotes: [] }), '');
assert.equal(buildFaturaAciklamasi({ header: {}, parties: {}, trade: {}, transport: {}, packageInfo: {}, goodsLines: [] }), '');

console.log('buildFaturaAciklamasi.test.ts OK');
