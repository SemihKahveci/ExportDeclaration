/**
 * İthalat gönderici/kaynak kuralları uçtan uca smoke (Docker mongo).
 * Usage: MONGODB_URI=... npx tsx backend/scripts/idp/verifyIthalatGondericiEndToEndSmoke.ts
 */
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { CustomerModel } from "../../src/modules/customers/customer.models.js";
import {
  listIthalatGondericilerForCustomer,
  listIthalatDeclarationFieldRules,
  replaceIthalatDeclarationFieldRules,
} from "../../src/modules/customers/customer.service.js";
import { createDeclaration } from "../../src/modules/declarations/declaration.service.js";
import { CustomerDocumentRuleModel } from "../../src/modules/customers/customer.models.js";
import { DeclarationModel } from "../../src/modules/declarations/declaration.model.js";

async function main(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI?.trim() || "mongodb://127.0.0.1:27017/export_declaration";
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });
  const companyId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();

  const matched = await CustomerModel.create({
    companyId,
    name: "ADİN YAPIŞKANLI BANT VE AMBALAJ SAN VE TİC A.Ş",
    initials: "AD",
    country: "Türkiye",
  });
  const unmatched = await CustomerModel.create({
    companyId,
    name: "CSV DE OLMAYAN MUSTERI XYZ",
    initials: "XY",
    country: "Türkiye",
  });

  try {
    const gon = await listIthalatGondericilerForCustomer(companyId, String(matched._id));
    assert.equal(gon.matched, true);
    assert.ok(gon.items.length >= 20);
    const pick = gon.items[0]!;

    const empty = await listIthalatGondericilerForCustomer(companyId, String(unmatched._id));
    assert.equal(empty.matched, false);
    assert.equal(empty.items.length, 0);

    await CustomerDocumentRuleModel.create({
      companyId,
      customerId: String(matched._id),
      transactionType: "ithalat",
      transportMode: "karayolu",
      scenario: "smoke",
      requiredDocs: ["Fatura", "ATR"],
      reminderType: "Otomatik",
      frequency: "",
      status: "Aktif",
    });

    await assert.rejects(
      () => createDeclaration(companyId, userId, {
        operation: {
          customerId: String(matched._id),
          customerName: matched.name,
          customerCity: "İstanbul",
          operationType: "ithalat",
          fileStatus: "yeni-talep",
        },
      }),
      /gönderici/i
    );

    const created = await createDeclaration(companyId, userId, {
      operation: {
        customerId: String(matched._id),
        customerName: matched.name,
        customerCity: "İstanbul",
        operationType: "ithalat",
        fileStatus: "yeni-talep",
        gondericiNo: pick.gondericiNo,
        gondericiAdi: pick.gondericiAdi,
      },
    });
    assert.equal(created.operation?.gondericiNo, pick.gondericiNo);
    assert.equal(created.operation?.gondericiAdi, pick.gondericiAdi);

    const exportOk = await createDeclaration(companyId, userId, {
      operation: {
        customerId: String(matched._id),
        customerName: matched.name,
        customerCity: "İstanbul",
        operationType: "ihracat",
        fileStatus: "yeni-talep",
      },
    });
    // Mapper Number(null) → 0; ihracatta anlamlı gönderici olmamalı
    assert.ok(!(exportOk.operation?.gondericiNo));

    await replaceIthalatDeclarationFieldRules(companyId, String(matched._id), pick.gondericiNo, [
      {
        fieldGroup: "Fatura bilgileri",
        fieldName: "Fatura numarası",
        primarySource: "Fatura",
        fallbackSource: "ATR",
      },
    ]);
    const rulesA = await listIthalatDeclarationFieldRules(companyId, String(matched._id), pick.gondericiNo);
    const rulesB = await listIthalatDeclarationFieldRules(companyId, String(matched._id), pick.gondericiNo + 1);
    assert.equal(rulesA.length, 1);
    assert.equal(rulesB.length, 0);

    console.log(JSON.stringify({
      event: "ithalat-gonderici.e2e-smoke.passed",
      matchedSenders: gon.items.length,
      unmatchedSenders: empty.items.length,
      ithalatRequiresSender: true,
      ihracatSenderNull: true,
      senderScopedRules: true,
      declarationRef: created.operation?.ref,
    }, null, 2));
  } finally {
    await DeclarationModel.deleteMany({ companyId });
    await CustomerDocumentRuleModel.deleteMany({ companyId });
    const { IthalatDeclarationFieldRuleModel } = await import("../../src/modules/customers/customer.models.js");
    await IthalatDeclarationFieldRuleModel.deleteMany({ companyId });
    await CustomerModel.deleteMany({ companyId });
    await mongoose.disconnect();
  }
}

void main().catch(async (error) => {
  console.error(error);
  try { await mongoose.disconnect(); } catch { /* ignore */ }
  process.exitCode = 1;
});
