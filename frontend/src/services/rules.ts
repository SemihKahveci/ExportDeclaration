import type { Rule, EvraklarRule, EvraklarPageStats } from '../types';
import {
  createDocumentRule,
  deleteDocumentRule,
  getDocumentRuleStats,
  listDocumentRules,
  toggleDocumentRule,
  updateDocumentRule,
  type CreateDocumentRulePayload,
} from '../api/documentRuleApi';
export const rulesService = {
  list: async (): Promise<Rule[]> => {
    return [];
  },
  get: async (_id: string): Promise<Rule | null> => {
    return null;
  },
};

// ─── Evraklar screen – reference lists (form dropdowns) ───────────────────────

export const EVRAKLAR_COUNTRIES = [
  'Türkiye', 'Almanya', 'Fransa', 'İtalya', 'İspanya',
  'Hollanda', 'Belçika', 'Avusturya', 'İsveç', 'Polonya',
  'Çekya', 'Macaristan', 'Romanya', 'Bulgaristan', 'Yunanistan',
  'Portekiz', 'Danimarka', 'Finlandiya', 'İrlanda', 'Hırvatistan',
  'Slovenya', 'Slovakya', 'Litvanya', 'Letonya', 'Estonya',
  'Kıbrıs', 'Malta', 'Lüksemburg',
  'AB Ülkeleri (Grup)', 'AB Dışı Ülkeler (Grup)',
  'ABD', 'Birleşik Krallık', 'Japonya', 'Çin', 'Hindistan',
  'Brezilya', 'Kanada', 'Avustralya', 'Güney Kore',
];

export const EVRAKLAR_DOCUMENT_TYPES = [
  'A.TR Dolaşım Belgesi',
  'EUR.1 Dolaşım Sertifikası',
  'EUR-MED Dolaşım Sertifikası',
  'Menşe Şahadetnamesi',
  'Form A (GTS)',
  'Onaylanmış İhracatçı / Fatura Beyanı',
  'ATA Karnesi',
  'Sağlık Sertifikası',
  'Analiz Raporu',
  'Ekspertiz Raporu',
];

function isMongoId(id: string): boolean {
  return /^[a-f\d]{24}$/i.test(id);
}

function toCreatePayload(rule: EvraklarRule): CreateDocumentRulePayload {
  return {
    name: rule.name,
    conditions: rule.conditions,
    requiredDocuments: rule.requiredDocuments,
    active: rule.active,
  };
}

export const evraklarService = {
  getStats: async (): Promise<EvraklarPageStats> => {
    return getDocumentRuleStats();
  },
  getRules: async (): Promise<EvraklarRule[]> => {
    return listDocumentRules();
  },
  getCountries: async (): Promise<string[]> => {
    return [...EVRAKLAR_COUNTRIES];
  },
  getDocumentTypes: async (): Promise<string[]> => {
    return [...EVRAKLAR_DOCUMENT_TYPES];
  },
  save: async (rule: EvraklarRule): Promise<EvraklarRule> => {
    const payload = toCreatePayload(rule);
    if (isMongoId(rule.id)) {
      return updateDocumentRule(rule.id, payload);
    }
    return createDocumentRule(payload);
  },
  delete: async (id: string): Promise<void> => {
    return deleteDocumentRule(id);
  },
  toggleActive: async (id: string): Promise<EvraklarRule | null> => {
    return toggleDocumentRule(id);
  },
};
