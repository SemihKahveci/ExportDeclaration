import type { Organization } from '../types';

export const organizationsService = {
  list: async (): Promise<Organization[]> => {
    return [];
  },
  get: async (_id: string): Promise<Organization | null> => {
    return null;
  },
};
