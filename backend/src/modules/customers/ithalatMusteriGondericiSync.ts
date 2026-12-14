import mongoose from "mongoose";
import { env } from "../../config/env.js";
import { AppUserModel } from "../users/user.model.js";
import {
  listUniqueIthalatMusteriler,
  loadIthalatMusteriGondericiTables,
  resolveIthalatMusteriGondericiCsvPath,
} from "../export-code-tables/ithalatMusteriGondericiTables.js";
import { CustomerModel } from "./customer.models.js";
import { makeInitials } from "./customer.mapper.js";

export type IthalatMusteriSyncResult = {
  sourcePath: string | null;
  companyCount: number;
  catalogCustomers: number;
  created: number;
  updated: number;
  unchanged: number;
  companies: string[];
};

async function resolveTargetCompanyIds(
  extraCompanyIds: mongoose.Types.ObjectId[] = []
): Promise<mongoose.Types.ObjectId[]> {
  const ids = new Set<string>();
  if (mongoose.isValidObjectId(env.installationCompanyId)) {
    ids.add(String(env.installationCompanyId));
  }
  for (const raw of extraCompanyIds) {
    if (raw && mongoose.isValidObjectId(String(raw))) ids.add(String(raw));
  }
  const userCompanies = await AppUserModel.distinct("companyId", {
    companyId: { $ne: null },
  });
  for (const raw of userCompanies) {
    if (raw && mongoose.isValidObjectId(String(raw))) ids.add(String(raw));
  }
  // En azından mevcut müşteri koleksiyonundaki şirketler
  const customerCompanies = await CustomerModel.distinct("companyId");
  for (const raw of customerCompanies) {
    if (raw && mongoose.isValidObjectId(String(raw))) ids.add(String(raw));
  }
  return [...ids].map((id) => new mongoose.Types.ObjectId(id));
}

/**
 * CSV katalogundaki müşterileri tüm şirketlere upsert eder.
 * Göndericiler Mongo’ya yazılmaz; CSV’den (ileride endpoint) okunur.
 * `extraCompanyIds`: liste boşken çağıran şirketi hedefe zorla eklemek için.
 */
export async function syncIthalatMusterilerFromCsv(
  extraCompanyIds: mongoose.Types.ObjectId[] = []
): Promise<IthalatMusteriSyncResult> {
  const sourcePath = resolveIthalatMusteriGondericiCsvPath() ?? null;
  const tables = loadIthalatMusteriGondericiTables();
  const catalog = listUniqueIthalatMusteriler();
  const companies = await resolveTargetCompanyIds(extraCompanyIds);

  let created = 0;
  let updated = 0;
  let unchanged = 0;

  if (!tables || catalog.length === 0 || companies.length === 0) {
    return {
      sourcePath,
      companyCount: companies.length,
      catalogCustomers: catalog.length,
      created,
      updated,
      unchanged,
      companies: companies.map(String),
    };
  }

  for (const companyId of companies) {
    for (const row of catalog) {
      const existing = await CustomerModel.findOne({
        companyId,
        evrimMusteriNo: row.musteriNo,
      });
      if (!existing) {
        await CustomerModel.create({
          companyId,
          name: row.musteriAdi,
          initials: makeInitials(row.musteriAdi),
          country: "Türkiye",
          evrimMusteriNo: row.musteriNo,
        });
        created += 1;
        continue;
      }
      if (existing.name !== row.musteriAdi) {
        existing.name = row.musteriAdi;
        existing.initials = makeInitials(row.musteriAdi);
        await existing.save();
        updated += 1;
      } else {
        unchanged += 1;
      }
    }
  }

  return {
    sourcePath,
    companyCount: companies.length,
    catalogCustomers: catalog.length,
    created,
    updated,
    unchanged,
    companies: companies.map(String),
  };
}
