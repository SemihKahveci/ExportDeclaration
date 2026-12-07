/**
 * CSV → Customer sync smoke.
 * Usage: MONGODB_URI=... npx tsx backend/scripts/idp/verifyIthalatMusteriCsvSync.ts
 */
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { CustomerModel } from "../../src/modules/customers/customer.models.js";
import { syncIthalatMusterilerFromCsv } from "../../src/modules/customers/ithalatMusteriGondericiSync.js";
import {
  listIthalatGondericiByMusteriNo,
  listUniqueIthalatMusteriler,
} from "../../src/modules/export-code-tables/ithalatMusteriGondericiTables.js";
import { listIthalatGondericilerForCustomer } from "../../src/modules/customers/customer.service.js";
import { env } from "../../src/config/env.js";

async function main(): Promise<void> {
  const catalog = listUniqueIthalatMusteriler();
  assert.ok(catalog.length >= 150, `katalog müşteri sayısı düşük: ${catalog.length}`);
  assert.ok(listIthalatGondericiByMusteriNo(17).length >= 20, "Musteri_No=17 göndericileri yok");

  const mongoUri = process.env.MONGODB_URI?.trim() || env.mongoUri;
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });

  const first = await syncIthalatMusterilerFromCsv();
  assert.ok(first.companyCount >= 1, "hedef şirket yok — INSTALLATION_COMPANY_ID / kullanıcı companyId gerekli");
  assert.equal(first.catalogCustomers, catalog.length);
  assert.ok(first.created + first.updated + first.unchanged >= catalog.length);

  const second = await syncIthalatMusterilerFromCsv();
  assert.equal(second.created, 0, "ikinci sync yeni kayıt açmamalı");

  const companyId = new mongoose.Types.ObjectId(first.companies[0]!);
  const adin = await CustomerModel.findOne({ companyId, evrimMusteriNo: 17 }).lean();
  assert.ok(adin, "ADİN (17) sync edilmedi");
  const gon = await listIthalatGondericilerForCustomer(companyId, String(adin!._id));
  assert.equal(gon.matchMode, "musteriNo");
  assert.ok(gon.matched && gon.items.length >= 20);

  console.log(JSON.stringify({
    event: "ithalat-musteri-csv-sync.passed",
    first,
    secondCreated: second.created,
    adinSenders: gon.items.length,
    matchMode: gon.matchMode,
  }, null, 2));

  await mongoose.disconnect();
}

void main().catch(async (error) => {
  console.error(error);
  try { await mongoose.disconnect(); } catch { /* ignore */ }
  process.exitCode = 1;
});
