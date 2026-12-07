/** İthalat beyanname alanları — prototip ALANLAR seti (mevcut DeclField listesinden ayrı). */
export const ITHALAT_FIELD_GROUPS: { label: string; fields: string[] }[] = [
  {
    label: 'Belge ve taraf bilgileri',
    fields: ['A.TR numarası', 'Gönderici', 'Alıcı'],
  },
  {
    label: 'Fatura bilgileri',
    fields: [
      'Fatura numarası',
      'Teslim şekli',
      'Toplam kap',
      'Toplam kilo',
      'Net kilo',
      'Mal toplamı',
      'Navlun bedeli',
      'Sigorta bedeli',
      'Fatura toplamı',
    ],
  },
  {
    label: 'Kalem bilgileri',
    fields: [
      'Eşya numarası',
      'Malzeme numarası',
      'Tanım',
      'Miktar',
      'Birim',
      'Birim fiyat',
      'Toplam fiyat',
      'Menşe',
      'Satır kilosu',
    ],
  },
];

export const ITHALAT_DEFAULT_SOURCE_OPTIONS = [
  'Fatura',
  'Invoice',
  'Çeki Listesi',
  'CMR',
  'Konşimento',
  'AWB',
  'Booking',
  'Dolaşım Belgesi',
  'Menşe Şahadetnamesi',
  'ATR',
  'EUR.1',
  'Sigorta Poliçesi',
  'Özet Beyan Bilgisi',
  'Manuel Giriş',
] as const;

export function sourceOptionsFromRequiredDocs(requiredDocs: string[]): string[] {
  const merged = [...requiredDocs, ...ITHALAT_DEFAULT_SOURCE_OPTIONS]
    .map((x) => String(x).trim())
    .filter(Boolean);
  return [...new Set(merged)];
}

export type IthalatDeclarationFieldRule = {
  id: string;
  customerId: string;
  gondericiNo: number;
  fieldGroup: string;
  fieldName: string;
  primarySource: string;
  fallbackSource: string;
  status: 'Aktif' | 'Pasif';
};

export type IthalatFieldRuleDraft = {
  fieldGroup: string;
  fieldName: string;
  primarySource: string;
  fallbackSource: string;
  status: 'Aktif' | 'Pasif';
};
