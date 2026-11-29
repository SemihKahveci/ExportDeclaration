import type {
  GtipEntry, MaterialCustomer, MaterialFieldKey, MaterialRecord,
  GtipDeclaration, GtipQueryResult, GtipPageStats,
  CustomerListItem,
} from '../types';
import { parseInvoiceForGtipQuery, getStoredGtipQuery, saveStoredGtipQuery, sendGtipQueryToApproval } from '../api/gtipQueryApi';
import {
  bulkCreateMaterialRecords,
  createMaterialRecord,
  downloadMaterialRecordTemplate,
  downloadMaterialRecordsExcel,
  getCustomerRecordCounts,
  deleteMaterialRecord,
  importMaterialRecordsExcel,
  listMaterialRecords,
  patchMaterialRecord,
  type CreateMaterialRecordPayload,
  type MaterialRecordImportResult,
} from '../api/materialRecordApi';
import { customersService } from './customers';

function parseCityFromMeta(meta?: string): string {
  if (!meta) return '—';
  const part = meta.split(' · ')[0]?.trim();
  return part || '—';
}

function toMaterialCustomer(c: CustomerListItem, recordCount: number): MaterialCustomer {
  return {
    id: c.id,
    name: c.name,
    initials: c.initials,
    city: parseCityFromMeta(c.meta),
    recordCount,
  };
}

export function hasDuplicateMaterialNo(
  records: { id: string; materialNo: string }[],
  materialNo: string,
  excludeId?: string
): boolean {
  const key = materialNo.trim().toLocaleLowerCase('tr-TR');
  return records.some(
    (r) =>
      r.id !== excludeId &&
      r.materialNo.trim().toLocaleLowerCase('tr-TR') === key
  );
}

// ─── Müşteri GTİP Sorgulama ───────────────────────────────────────────────────

export interface CustomerGtipRequest {
  id: string;
  customer: string;
  source: 'Mail' | 'WhatsApp' | 'Sistem';
  requestStatus: 'Yeni Talep' | 'Operasyon Bekliyor' | 'Tamamlandı';
  manualList: string;
  createdAt: string;
}

export const gtipService = {
  list: async (): Promise<GtipEntry[]> => {
    return [];
  },
  get: async (_code: string): Promise<GtipEntry | null> => {
    return null;
  },
  getCustomers: async (): Promise<MaterialCustomer[]> => {
    const [customers, counts] = await Promise.all([
      customersService.getCustomerList(),
      getCustomerRecordCounts(),
    ]);
    const countMap = new Map(counts.map((c) => [c.customerId, c.recordCount]));
    return customers.map((c) => toMaterialCustomer(c, countMap.get(c.id) ?? 0));
  },
  getRecords: async (customerId: string): Promise<MaterialRecord[]> => {
    if (!customerId) return [];
    return listMaterialRecords(customerId);
  },
  createRecord: async (
    customerId: string,
    record: CreateMaterialRecordPayload
  ): Promise<MaterialRecord> => {
    return createMaterialRecord({ ...record, customerId });
  },
  importRecords: async (
    customerId: string,
    items: CreateMaterialRecordPayload[]
  ): Promise<MaterialRecord[]> => {
    return bulkCreateMaterialRecords(customerId, items);
  },
  approveRecord: async (id: string): Promise<MaterialRecord> => {
    return patchMaterialRecord(id, { status: 'verified' });
  },
  updateRecord: async (
    id: string,
    patch: Partial<Pick<MaterialRecord, 'status' | 'materialNo' | 'description' | 'gtipNo' | 'transactionTypes'>>
  ): Promise<MaterialRecord> => {
    return patchMaterialRecord(id, patch);
  },
  rejectRecord: async (
    id: string,
    rejection: { fields: MaterialFieldKey[]; note?: string }
  ): Promise<MaterialRecord> => {
    return patchMaterialRecord(id, { status: 'rejected', rejection });
  },
  deleteRecord: async (id: string): Promise<void> => {
    await deleteMaterialRecord(id);
  },
  downloadMaterialRecordTemplate: async (): Promise<void> => {
    return downloadMaterialRecordTemplate();
  },
  downloadMaterialRecordsExcel: async (
    rows: Array<{ materialNo: string; description: string; gtipNo: string; status: string; rejectionDetail?: string }>
  ): Promise<void> => {
    return downloadMaterialRecordsExcel(rows);
  },
  importMaterialRecordsExcel: async (
    customerId: string,
    file: File
  ): Promise<MaterialRecordImportResult> => {
    return importMaterialRecordsExcel(customerId, file);
  },
  getGtipDeclarations: async (): Promise<GtipDeclaration[]> => {
    return [];
  },
  getInitialQueryResults: async (): Promise<GtipQueryResult[]> => {
    return [];
  },
  getCustomerQueryRequests: async (): Promise<CustomerGtipRequest[]> => {
    return [];
  },
  getCustomerQueryResults: async (): Promise<GtipQueryResult[]> => {
    const stored = await getStoredGtipQuery();
    return stored.results ?? [];
  },
  getStoredCustomerQuery: async () => {
    return getStoredGtipQuery();
  },
  saveCustomerQueryResults: async (payload: {
    customerId?: string;
    customerName?: string;
    fileName?: string;
    pdfType?: string;
    results: GtipQueryResult[];
  }) => {
    return saveStoredGtipQuery({
      customerId: payload.customerId,
      customerName: payload.customerName,
      fileName: payload.fileName,
      pdfType: payload.pdfType,
      results: payload.results.map((r) => ({
        materialNo: r.materialNo,
        description: r.description,
        foundGtip: r.foundGtip,
        status: r.status,
        approvalStatus: r.approvalStatus,
      })),
    });
  },
  sendCustomerQueryToApproval: async (customerId: string, results: GtipQueryResult[]) => {
    return sendGtipQueryToApproval({
      customerId,
      results: results.map((r) => ({
        materialNo: r.materialNo,
        description: r.description,
        foundGtip: r.foundGtip,
        status: r.status,
        approvalStatus: r.approvalStatus,
      })),
    });
  },
  parseInvoicePdf: async (file: File): Promise<{
    results: GtipQueryResult[];
    meta: { fileName: string; pdfType: string; itemCount: number };
  }> => {
    const data = await parseInvoiceForGtipQuery(file);
    return {
      meta: {
        fileName: data.fileName,
        pdfType: data.pdfType,
        itemCount: data.itemCount,
      },
      results: data.results.map((r) => ({
        id: r.id,
        materialNo: r.materialNo,
        description: r.description,
        foundGtip: r.foundGtip,
        status: r.status,
        approvalStatus: r.approvalStatus,
      })),
    };
  },
  getPageStats: async (): Promise<GtipPageStats> => {
    return {
      pendingRequests: 0,
      declarationControl: 0,
      queryRequests: 0,
      missingGtip: 0,
      mismatchedRecords: 0,
    };
  },
};
