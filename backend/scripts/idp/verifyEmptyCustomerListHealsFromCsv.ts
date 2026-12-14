/**
 * Boş müşteri koleksiyonu → listCustomers CSV'den doldurmalı.
 * Usage: npx tsx backend/scripts/idp/verifyEmptyCustomerListHealsFromCsv.ts
 */
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { env } from "../../src/config/env.js";
import { CustomerModel } from "../../src/modules/customers/customer.models.js";
import { listCustomers } from "../../src/modules/customers/customer.service.js";
import { listUniqueIthalatMusteriler } from "../../src/modules/export-code-tables/ithalatMusteriGondericiTables.js";

async function main(): Promise<void> {
  assert.ok(mongoose.isValidObjectId(env.installationCompanyId), "INSTALLATION_COMPANY_ID gerekli");
  const companyId = new mongoose.Types.ObjectId(env.installationCompanyId);
  const catalog = listUniqueIthalatMusteriler();
  assert.ok(catalog.length >= 150, `katalog düşük: ${catalog.length}`);

  const mongoUri = process.env.MONGODB_URI?.trim() || env.mongoUri;
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });

  // Yalnız test şirketine ait CSV kaynaklı müşterileri sil (manuel eklenenleri de siler — izolasyon için).
  const deleted = await CustomerModel.deleteMany({ companyId });
  const before = await CustomerModel.countDocuments({ companyId });
  assert.equal(before, 0, "silme sonrası müşteri kalmamalı");

  const list = await listCustomers(companyId);
  assert.ok(list.length >= catalog.length, `liste dolu olmalı: got=${list.length} catalog=${catalog.length}`);

  console.log(JSON.stringify({
    event: "empty-customer-list-heals-from-csv.passed",
    deleted: deleted.deletedCount,
    listed: list.length,
    catalog: catalog.length,
    companyId: String(companyId),
    sample: list.slice(0, 3).map((c) => c.name),
  }, null, 2));

  await mongoose.disconnect();
}

void main().catch(async (error) => {
  console.error(error);
  try { await mongoose.disconnect(); } catch { /* ignore */ }
  process.exit(1);
});
