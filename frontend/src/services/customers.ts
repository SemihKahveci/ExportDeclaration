import type {
  Customer,
  CustomerListItem,
  CustomerAddress,
  MailDomain,
  CustomerMail,
  DocumentRule,
  NotificationRule,
} from '../types';
import {
  createAddress,
  createCustomer,
  createDocumentRule,
  createDomain,
  createMail,
  createNotificationRule,
  deleteAddress,
  deleteCustomer,
  deleteDocumentRule,
  deleteDomain,
  deleteMail,
  deleteNotificationRule,
  listAddresses,
  listCustomers,
  listDocumentRules,
  listDomains,
  listMails,
  listIthalatGondericiler,
  listNotificationRules,
  updateAddress,
  updateCustomer,
  updateDocumentRule,
  updateDomain,
  updateMail,
  updateNotificationRule,
  type IthalatGondericiItem,
  type IthalatGondericiList,
} from '../api/customerApi';

export type { IthalatGondericiItem, IthalatGondericiList };
// ─── Legacy Customer list (used by other screens) ─────────────────────────────

function isMongoId(id: string): boolean {
  return /^[a-f\d]{24}$/i.test(id);
}

export const customersService = {
  list: async (): Promise<Customer[]> => {
    return [];
  },
  get: async (_id: string): Promise<Customer | null> => {
    return null;
  },

  getCustomerList: async (): Promise<CustomerListItem[]> => {
    return listCustomers();
  },
  getCustomerById: async (id: string): Promise<CustomerListItem | null> => {
    const list = await listCustomers();
    return list.find((c) => c.id === id) ?? null;
  },
  createCustomer: async (data: { name: string; country?: string; initials?: string }) => {
    return createCustomer(data);
  },
  updateCustomer: async (
    id: string,
    data: Partial<{ name: string; country: string; initials: string }>
  ) => {
    return updateCustomer(id, data);
  },
  deleteCustomer: async (id: string) => {
    return deleteCustomer(id);
  },
  updateMtAssignment: async (
    customerId: string,
    assignedMtUserId: string | undefined,
    assignedMtManagerUserId: string | undefined,
  ): Promise<CustomerListItem> => {
    return updateCustomer(customerId, {
      assignedMtUserId: assignedMtUserId ?? null,
      assignedMtManagerUserId: assignedMtManagerUserId ?? null,
    });
  },

  getAddresses: async (customerId: string): Promise<CustomerAddress[]> => {
    if (!customerId) return [];
    return listAddresses(customerId);
  },
  saveAddress: async (
    customerId: string,
    id: string | undefined,
    data: Omit<CustomerAddress, 'id' | 'customerId'>
  ): Promise<CustomerAddress> => {
    if (id && isMongoId(id)) return updateAddress(id, data);
    return createAddress(customerId, data);
  },
  deleteAddress: async (id: string) => deleteAddress(id),

  getDomains: async (customerId: string): Promise<MailDomain[]> => {
    if (!customerId) return [];
    return listDomains(customerId);
  },
  saveDomain: async (
    customerId: string,
    id: string | undefined,
    data: Omit<MailDomain, 'id' | 'customerId'>
  ): Promise<MailDomain> => {
    if (id && isMongoId(id)) return updateDomain(id, data);
    return createDomain(customerId, data);
  },
  deleteDomain: async (id: string) => deleteDomain(id),

  getMails: async (customerId: string): Promise<CustomerMail[]> => {
    if (!customerId) return [];
    return listMails(customerId);
  },
  saveMail: async (
    customerId: string,
    id: string | undefined,
    data: Omit<CustomerMail, 'id' | 'customerId'>
  ): Promise<CustomerMail> => {
    if (id && isMongoId(id)) return updateMail(id, data);
    return createMail(customerId, data);
  },
  deleteMail: async (id: string) => deleteMail(id),

  getIthalatGondericiler: async (customerId: string): Promise<IthalatGondericiList> => {
    if (!customerId) {
      return {
        customerId: '',
        customerName: '',
        matchMode: 'name',
        matched: false,
        items: [],
      };
    }
    return listIthalatGondericiler(customerId);
  },

  getDocRules: async (customerId: string): Promise<DocumentRule[]> => {
    if (!customerId) return [];
    return listDocumentRules(customerId);
  },
  saveDocRule: async (
    customerId: string,
    id: string | undefined,
    data: Omit<DocumentRule, 'id' | 'customerId'>
  ): Promise<DocumentRule> => {
    if (id && isMongoId(id)) return updateDocumentRule(id, data);
    return createDocumentRule(customerId, data);
  },
  deleteDocRule: async (id: string) => deleteDocumentRule(id),

  getNotifyRules: async (customerId: string): Promise<NotificationRule[]> => {
    if (!customerId) return [];
    return listNotificationRules(customerId);
  },
  saveNotifyRule: async (
    customerId: string,
    id: string | undefined,
    data: Omit<NotificationRule, 'id' | 'customerId'>
  ): Promise<NotificationRule> => {
    if (id && isMongoId(id)) return updateNotificationRule(id, data);
    return createNotificationRule(customerId, data);
  },
  deleteNotifyRule: async (id: string) => deleteNotificationRule(id),
};
