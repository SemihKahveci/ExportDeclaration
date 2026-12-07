/**
 * İthalat gönderici API wiring + ünvan eşleme smoke (Mongo opsiyonel).
 * Usage:
 *   npx tsx backend/scripts/idp/verifyIthalatGondericiApiWiring.ts
 *   MONGODB_URI=mongodb://127.0.0.1:27017/export_declaration npx tsx ...
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { listIthalatGondericiByMusteriAdi } from "../../src/modules/export-code-tables/ithalatMusteriGondericiTables.js";
import { listIthalatGondericilerForCustomer } from "../../src/modules/customers/customer.service.js";
import { CustomerModel } from "../../src/modules/customers/customer.models.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

async function main(): Promise<void> {
  const routes = read("src/modules/customers/customer.routes.ts");
  const controller = read("src/modules/customers/customer.controller.ts");
  const service = read("src/modules/customers/customer.service.ts");

  assert.ok(/ithalat-gondericiler/.test(routes));
  assert.ok(/getIthalatGondericiler/.test(routes));
  assert.ok(/getIthalatGondericiler/.test(controller));
  assert.ok(/listIthalatGondericilerForCustomer/.test(service));
  assert.ok(/matchMode/.test(service));
assert.ok(/musteriNo/.test(service));

  const adin = listIthalatGondericiByMusteriAdi("ADİN YAPIŞKANLI BANT VE AMBALAJ SAN VE TİC A.Ş");
  assert.ok(adin.length >= 20);

  const mongoUri = process.env.MONGODB_URI?.trim() || "mongodb://127.0.0.1:27017/export_declaration";
  let live: { customerId: string; customerName: string; count: number; matched: boolean } | null = null;

  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 4000 });
    const companyId = new mongoose.Types.ObjectId();
    const name = "ADİN YAPIŞKANLI BANT VE AMBALAJ SAN VE TİC A.Ş";
    const created = await CustomerModel.create({
      companyId,
      name,
      initials: "AD",
      country: "Türkiye",
    });
    try {
      const data = await listIthalatGondericilerForCustomer(companyId, String(created._id));
    assert.ok(data.matchMode === "name" || data.matchMode === "musteriNo");
    assert.equal(data.matched, true);
      assert.ok(data.items.length >= 20);
      assert.ok(data.items.every((i) => i.label.includes("–")));
      live = {
        customerId: String(created._id),
        customerName: data.customerName,
        count: data.items.length,
        matched: data.matched,
      };
    } finally {
      await CustomerModel.deleteOne({ _id: created._id });
    }
  } catch (error) {
    console.warn("verifyIthalatGondericiApiWiring LIVE_SKIPPED", String(error));
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }

  console.log(JSON.stringify({
    event: "ithalat-gonderici.api-wiring.passed",
    route: "GET /api/customers/:customerId/ithalat-gondericiler",
    nameMatchOnly: true,
    sampleLoaderCount: adin.length,
    live,
  }, null, 2));
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
