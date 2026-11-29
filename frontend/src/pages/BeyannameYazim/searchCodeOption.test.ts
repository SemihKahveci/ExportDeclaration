import assert from 'node:assert/strict';
import {
  searchCodeOption,
  toSearchableKapOptions,
  toSearchableMenseOptions,
} from './searchCodeOption';

const mense = toSearchableMenseOptions([
  { ulkeNo: '001', label: '001 · FRANSA', ulke: 'FRANSA', yUlke: 'FRANCE', aliases: ['FR'] },
  { ulkeNo: '003', label: '003 · HOLLANDA', ulke: 'HOLLANDA', yUlke: 'NETHERLANDS' },
  { ulkeNo: '004', label: '004 · ALMANYA', ulke: 'ALMANYA', yUlke: 'GERMANY' },
  { ulkeNo: '011', label: '011 · İSPANYA', ulke: 'İSPANYA', yUlke: 'SPAIN' },
  { ulkeNo: '052', label: '052 · TÜRKİYE', ulke: 'TÜRKİYE', yUlke: 'TURKEY', aliases: ['TR'] },
  { ulkeNo: '720', label: '720 · ÇİN HALK CUMHURİYETİ', ulke: 'ÇİN', yUlke: 'CHINA' },
]);

const kap = toSearchableKapOptions([
  { kod: 'BI', label: 'BI · Kap' },
  { kod: 'BX', label: 'BX · Kutu' },
  { kod: 'PO', label: 'PO · Kese' },
  { kod: 'PX', label: 'PX · Palet' },
]);

// Belirsiz tek harf: yanlış ülkeye atlama yok
assert.equal(searchCodeOption('T', mense), null);
assert.equal(searchCodeOption('t', mense), null);

// PDF örnekleri
assert.equal(searchCodeOption('04', mense), '004');
assert.equal(searchCodeOption('004', mense), '004');
assert.equal(searchCodeOption('Almanya', mense), '004');
assert.equal(searchCodeOption('004 · ALMANYA', mense), '004');

assert.equal(searchCodeOption('BI', kap), 'BI');
assert.equal(searchCodeOption('Kap', kap), 'BI');
assert.equal(searchCodeOption('BI · Kap', kap), 'BI');

// Tekil kısmi
assert.equal(searchCodeOption('HOLLAN', mense), '003');
assert.equal(searchCodeOption('TÜRK', mense), '052');

// Çoklu kısmi → null
assert.equal(searchCodeOption('A', mense), null);

console.log('searchCodeOption.test.ts OK');
