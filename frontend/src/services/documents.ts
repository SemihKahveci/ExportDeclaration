import type {
  Document, DocProcess,
  EvrakFile, EvrakDocRow, EvrakConflictRow, DocPreviewData, EvrakPageStats,
  DocumentFieldRegion, DeclarationFieldMapping,
} from '../types';
import {
  createDocumentProcess,
  listDocumentProcesses,
  updateDocumentProcess,
  type CreateDocumentProcessPayload,
} from '../api/documentProcessApi';

// ─── Legacy Document list (used by other screens) ────────────────────────────

function isMongoId(id: string): boolean {
  return /^[a-f\d]{24}$/i.test(id);
}

export const documentsService = {
  list: async (): Promise<Document[]> => {
    return [];
  },
  get: async (_id: string): Promise<Document | null> => {
    return null;
  },
  getDocProcesses: async (): Promise<DocProcess[]> => {
    return listDocumentProcesses();
  },
  createDocProcess: async (data: CreateDocumentProcessPayload): Promise<DocProcess> => {
    return createDocumentProcess(data);
  },
  updateDocProcess: async (id: string, data: Partial<CreateDocumentProcessPayload>): Promise<DocProcess> => {
    return updateDocumentProcess(id, data);
  },
  saveDocProcess: async (id: string | undefined, data: CreateDocumentProcessPayload): Promise<DocProcess> => {
    if (id && isMongoId(id)) {
      return updateDocumentProcess(id, data);
    }
    return createDocumentProcess(data);
  },
};

// ─── Evrak Hazırlık screen data ───────────────────────────────────────────────

export const DOCUMENT_TYPE_OPTIONS: string[] = [
  'Fatura',
  'Invoice',
  'e-Fatura XML',
  'CMR',
  'Konşimento',
  'AWB',
  'Çeki Listesi',
  'A.TR Dolaşım Belgesi',
  'Menşe Şahadetnamesi',
  'Paketleme Listesi',
  'Tesellüm Tutanağı',
  'Sağlık Sertifikası',
  'Teknik Doküman',
  'CE Sertifikası',
  'Navlun Makbuzu',
  'Beyanname Taslağı',
];

export const evrakService = {
  getFiles: async (): Promise<EvrakFile[]> => {
    const live = await import('./liveApi').then((m) => m.fetchEvrakFiles());
    return live ?? [];
  },
  getDocs: async (fileId: string): Promise<EvrakDocRow[]> => {
    const live = await import('./liveApi').then((m) => m.fetchEvrakDocs(fileId));
    return live ?? [];
  },
  getConflicts: async (fileId: string): Promise<EvrakConflictRow[]> => {
    if (isMongoId(fileId)) return [];
    return [];
  },
  getPreview: async (_docName: string, declarationId?: string, documentId?: string): Promise<DocPreviewData | null> => {
    if (declarationId && documentId && isMongoId(declarationId)) {
      const live = await import('./liveApi').then((m) => m.fetchEvrakPreview(declarationId, documentId));
      return live;
    }
    return null;
  },
  getStats: async (): Promise<EvrakPageStats> => {
    return { required: 0, received: 0, missing: 0, fieldConflicts: 0, parsedFields: 0 };
  },
};

// ─── Document field regions ───────────────────────────────────────────────────
// Each entry describes a selectable field region on a source document preview.
// Coordinates are percentages of the schematic document area (width × height).

export const DOCUMENT_FIELD_REGIONS: DocumentFieldRegion[] = [
  // Fatura (Invoice)
  { id: 'ftr-gonderici',      documentType: 'Fatura',       label: 'Gönderici / Satıcı',       x: 4,  y: 8,  width: 42, height: 9  },
  { id: 'ftr-alici',          documentType: 'Fatura',       label: 'Alıcı / Muhatap',           x: 52, y: 8,  width: 44, height: 9  },
  { id: 'ftr-fatura-no',      documentType: 'Fatura',       label: 'Fatura No',                 x: 52, y: 20, width: 22, height: 5  },
  { id: 'ftr-fatura-tarihi',  documentType: 'Fatura',       label: 'Fatura Tarihi',             x: 76, y: 20, width: 20, height: 5  },
  { id: 'ftr-doviz',          documentType: 'Fatura',       label: 'Döviz Cinsi',               x: 52, y: 27, width: 20, height: 5  },
  { id: 'ftr-toplam',         documentType: 'Fatura',       label: 'Toplam Tutar',              x: 74, y: 27, width: 22, height: 5  },
  { id: 'ftr-odeme',          documentType: 'Fatura',       label: 'Ödeme Şekli',               x: 4,  y: 27, width: 26, height: 5  },
  { id: 'ftr-teslim',         documentType: 'Fatura',       label: 'Teslim Şekli',              x: 32, y: 27, width: 18, height: 5  },
  { id: 'ftr-mal-tanimi',     documentType: 'Fatura',       label: 'Mal Tanımı',                x: 4,  y: 55, width: 60, height: 7  },
  { id: 'ftr-miktar',         documentType: 'Fatura',       label: 'Miktar',                    x: 66, y: 55, width: 14, height: 7  },
  { id: 'ftr-navlun',         documentType: 'Fatura',       label: 'Navlun',                    x: 4,  y: 80, width: 28, height: 5  },
  { id: 'ftr-sigorta',        documentType: 'Fatura',       label: 'Sigorta',                   x: 34, y: 80, width: 28, height: 5  },

  // CMR
  { id: 'cmr-gonderici',      documentType: 'CMR',          label: 'Gönderici',                 x: 4,  y: 6,  width: 44, height: 8  },
  { id: 'cmr-alici',          documentType: 'CMR',          label: 'Alıcı',                     x: 4,  y: 17, width: 44, height: 8  },
  { id: 'cmr-teslimat',       documentType: 'CMR',          label: 'Teslimat Yeri',             x: 4,  y: 28, width: 44, height: 8  },
  { id: 'cmr-plaka',          documentType: 'CMR',          label: 'Plaka / Araç No',           x: 52, y: 6,  width: 44, height: 8  },
  { id: 'cmr-kap',            documentType: 'CMR',          label: 'Kap Adedi',                 x: 4,  y: 50, width: 22, height: 7  },
  { id: 'cmr-brut',           documentType: 'CMR',          label: 'Brüt Kilo',                 x: 28, y: 50, width: 22, height: 7  },
  { id: 'cmr-cmr-no',         documentType: 'CMR',          label: 'CMR No',                    x: 52, y: 17, width: 44, height: 8  },
  { id: 'cmr-tasinan',        documentType: 'CMR',          label: 'Taşınan Mal',               x: 4,  y: 60, width: 60, height: 8  },

  // Çeki Listesi (Packing List)
  { id: 'ck-kap-adedi',       documentType: 'Çeki Listesi', label: 'Kap Adedi',                 x: 4,  y: 20, width: 28, height: 7  },
  { id: 'ck-kap-cinsi',       documentType: 'Çeki Listesi', label: 'Kap Cinsi',                 x: 34, y: 20, width: 28, height: 7  },
  { id: 'ck-brut',            documentType: 'Çeki Listesi', label: 'Brüt Kilo',                 x: 4,  y: 30, width: 28, height: 7  },
  { id: 'ck-net',             documentType: 'Çeki Listesi', label: 'Net Kilo',                  x: 34, y: 30, width: 28, height: 7  },
  { id: 'ck-mal',             documentType: 'Çeki Listesi', label: 'Mal Tanımı',                x: 4,  y: 50, width: 90, height: 8  },

  // Konşimento (B/L)
  { id: 'bl-gonderici',       documentType: 'Konşimento',   label: 'Gönderici / Yükleyen',      x: 4,  y: 8,  width: 44, height: 9  },
  { id: 'bl-alici',           documentType: 'Konşimento',   label: 'Alıcı',                     x: 4,  y: 20, width: 44, height: 9  },
  { id: 'bl-bl-no',           documentType: 'Konşimento',   label: 'Konşimento No',             x: 52, y: 8,  width: 44, height: 8  },
  { id: 'bl-liman-cikis',     documentType: 'Konşimento',   label: 'Yükleme Limanı',            x: 4,  y: 45, width: 44, height: 7  },
  { id: 'bl-liman-varis',     documentType: 'Konşimento',   label: 'Tahliye Limanı',            x: 52, y: 45, width: 44, height: 7  },
  { id: 'bl-konteyner',       documentType: 'Konşimento',   label: 'Konteyner No',              x: 4,  y: 60, width: 44, height: 7  },
];

export const documentFieldMappingService = {
  getRegions: async (documentType: string): Promise<DocumentFieldRegion[]> => {
    return DOCUMENT_FIELD_REGIONS.filter((r) => r.documentType === documentType);
  },
  getAllRegions: async (): Promise<DocumentFieldRegion[]> => {
    return [...DOCUMENT_FIELD_REGIONS];
  },
  getMappings: async (_recordId: string): Promise<DeclarationFieldMapping[]> => {
    return [];
  },
};
