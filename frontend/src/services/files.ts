import type {
  CustomsFile,
  FileStatSummary,
  FileStatusCounts,
  ArchiveStats,
  FileStatus,
} from '../types';
import { fetchCustomsFiles, liveApiEnabled, apiCreateOperationFile, apiUploadByRef } from './liveApi';

function computeStatusCounts(files: CustomsFile[]): FileStatusCounts {
  const active = files.filter((f) => !f.isArchived);
  const count = (s: FileStatus) => active.filter((f) => f.status === s).length;
  return {
    total: active.length,
    yeniTalep: count('yeni-talep'),
    gtipEksik: count('gtip-eksik'),
    evrakBekleniyor: count('evrak-bekleniyor'),
    beyanname: count('beyanname-yazim'),
    icKontrol: count('ic-kontrol'),
    tescil: count('tescil'),
    kapanisBekleyen: count('kapanis-bekleyen'),
    kapandi: files.filter((f) => f.status === 'kapandi' || f.isArchived).length,
    beklemede: count('beklemede'),
  };
}

function computeStatSummary(files: CustomsFile[]): FileStatSummary {
  const active = files.filter((f) => !f.isArchived);
  return {
    aktifDosya: active.length,
    evrakBekleyen: active.filter((f) => f.status === 'evrak-bekleniyor').length,
    beyannamedYazim: active.filter((f) => f.status === 'beyanname-yazim').length,
    eskalasyon: active.filter((f) => f.escalation).length,
    tescilde: active.filter((f) => f.status === 'tescil').length,
  };
}

export function buildStatusCounts(files: CustomsFile[]): FileStatusCounts {
  return computeStatusCounts(files);
}

export function buildStatSummary(files: CustomsFile[]): FileStatSummary {
  return computeStatSummary(files);
}

export type FilesListScope = 'all' | 'mine';

export const filesService = {
  list: async (scope?: FilesListScope): Promise<CustomsFile[]> => {
    if (!liveApiEnabled()) return [];
    const rows = await fetchCustomsFiles(scope);
    return rows ?? [];
  },

  get: async (ref: string): Promise<CustomsFile | null> => {
    const all = await filesService.list();
    return all.find((f) => f.ref === ref) ?? null;
  },

  create: async (payload: {
    customerId?: string;
    customerName: string;
    customerCity: string;
    operationType: string;
    transportMode?: string;
    assigneeName?: string | null;
    cutoffAt?: string | null;
    gondericiNo?: number | null;
    gondericiAdi?: string | null;
    files?: File[];
  }): Promise<CustomsFile> => {
    const { files = [], ...operationPayload } = payload;
    const created = await apiCreateOperationFile({
      ...operationPayload,
      lastActivity: 'Yeni talep oluşturuldu',
    });

    // Geçiş aşaması: Yeni Talep ekranında belge tipi henüz seçilmiyor.
    // XML'i e-Fatura XML, diğer desteklenen dosyaları fatura adayı olarak başlatıyoruz.
    // Canonical Document Model + classification geldiğinde bu tahmin kaldırılacak.
    for (const file of files) {
      const lower = file.name.toLowerCase();
      const label = lower.endsWith('.xml') ? 'e-Fatura XML' : 'Fatura';
      await apiUploadByRef(created.ref, file, label);
    }

    return created;
  },

  listArchived: async (operationType?: string): Promise<CustomsFile[]> => {
    const all = await filesService.list();
    return all.filter(
      (f) => f.isArchived && (!operationType || f.operationType === operationType)
    );
  },

  getArchivedStats: async (operationType: string): Promise<ArchiveStats> => {
    const records = await filesService.listArchived(operationType);
    const now = new Date();
    const thisMonth = records.filter((f) => {
      if (!f.closedAt) return false;
      const d = new Date(f.closedAt);
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    });
    const clean = records.filter((f) => !f.escalation && f.missingDocuments.length === 0);
    const warned = records.filter((f) => f.escalation || f.missingDocuments.length > 0);
    return {
      total: records.length,
      thisMonth: thisMonth.length,
      clean: clean.length,
      warned: warned.length,
    };
  },
};
