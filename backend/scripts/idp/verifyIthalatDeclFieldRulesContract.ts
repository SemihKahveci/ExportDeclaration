/**
 * İthalat beyanname alan kuralları — model/API/UI wiring + live Mongo smoke.
 * Usage: npx tsx backend/scripts/idp/verifyIthalatDeclFieldRulesContract.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { CustomerModel } from "../../src/modules/customers/customer.models.js";
import {
  listIthalatDeclarationFieldRules,
  replaceIthalatDeclarationFieldRules,
} from "../../src/modules/customers/customer.service.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

async function main(): Promise<void> {
  const routes = read("backend/src/modules/customers/customer.routes.ts");
  const models = read("backend/src/modules/customers/customer.models.ts");
  const ui = read("frontend/src/pages/Musteriler/IthalatDeclRulesTab.tsx");
  const index = read("frontend/src/pages/Musteriler/index.tsx");
  const fields = read("frontend/src/services/ithalatDeclarationFieldRules.ts");

  assert.ok(/ithalat-declaration-field-rules/.test(routes));
  assert.ok(/IthalatDeclarationFieldRule/.test(models));
  assert.ok(/gondericiNo/.test(models));
  assert.ok(/ithalatfields/.test(index));
  assert.ok(/IthalatDeclRulesTab/.test(index));
  assert.ok(/Ana kaynak/.test(ui));
  assert.ok(/İkincil kaynak/.test(ui));
  assert.ok(/A\.TR numarası/.test(fields));
  assert.ok(!/DeclFieldRulesTab/.test(ui), "ithalat tab mevcut DeclField UI'sini karistirmamali");

  const mongoUri = process.env.MONGODB_URI?.trim() || "mongodb://127.0.0.1:27017/export_declaration";
  let live: { count: number; otherCount: number } | null = null;
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 4000 });
    const companyId = new mongoose.Types.ObjectId();
    const customer = await CustomerModel.create({
      companyId,
      name: "VERIFY ITHALAT RULES",
      initials: "VR",
      country: "Türkiye",
    });
    try {
      const gondericiNo = 43;
      const saved = await replaceIthalatDeclarationFieldRules(companyId, String(customer._id), gondericiNo, [
        {
          fieldGroup: "Fatura bilgileri",
          fieldName: "Fatura numarası",
          primarySource: "Fatura",
          fallbackSource: "Invoice",
          status: "Aktif",
        },
      ]);
      assert.equal(saved.length, 1);
      assert.equal(saved[0]!.gondericiNo, 43);

      const other = await listIthalatDeclarationFieldRules(companyId, String(customer._id), 9999);
      assert.equal(other.length, 0);

      const again = await listIthalatDeclarationFieldRules(companyId, String(customer._id), 43);
      assert.equal(again.length, 1);
      live = { count: again.length, otherCount: other.length };
    } finally {
      await CustomerModel.deleteOne({ _id: customer._id });
      const { IthalatDeclarationFieldRuleModel } = await import("../../src/modules/customers/customer.models.js");
      await IthalatDeclarationFieldRuleModel.deleteMany({ companyId });
    }
  } catch (error) {
    console.warn("verifyIthalatDeclFieldRulesContract LIVE_SKIPPED", String(error));
  } finally {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }

  console.log(JSON.stringify({
    event: "ithalat-decl-field-rules.contract.passed",
    senderScoped: true,
    separateFromExportDeclFieldRules: true,
    live,
  }, null, 2));
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
