import mongoose from "mongoose";
import { HttpError } from "../../common/middlewares/errorHandler.js";
import { CustomsMasterDataModel } from "../customs-master-data/customsMasterData.model.js";
import { AppUserModel } from "../users/user.model.js";
import {
  CustomerAddressModel,
  CustomerDocumentRuleModel,
  CustomerMailDomainModel,
  CustomerMailModel,
  CustomerModel,
  CustomerNotificationRuleModel,
  DeclarationFieldRuleModel,
  IthalatDeclarationFieldRuleModel,
  DECL_FIELD_CONFLICT_ACTIONS,
  DOC_RULE_REMINDER_TYPES,
  EVRIM_STATUSES,
  NOTIFY_WORKING_MODES
} from "./customer.models.js";
import { syncIthalatMusterilerFromCsv } from "./ithalatMusteriGondericiSync.js";
import {
  makeInitials,
  toAddressDto,
  toCustomerDto,
  toDeclarationFieldRuleDto,
  toDocumentRuleDto,
  toDomainDto,
  toIthalatDeclarationFieldRuleDto,
  toMailDto,
  toNotificationRuleDto,
  type CustomerAddressDto,
  type CustomerDto,
  type CustomerMailDto,
  type DeclarationFieldRuleDto,
  type DocumentRuleDto,
  type IthalatDeclarationFieldRuleDto,
  type MailDomainDto,
  type NotificationRuleDto
} from "./customer.mapper.js";
import {
  listIthalatGondericiByMusteriAdi,
  listIthalatGondericiByMusteriNo,
} from "../export-code-tables/ithalatMusteriGondericiTables.js";

export type IthalatGondericiDto = {
  gondericiNo: number;
  gondericiAdi: string;
  musteriNo: number;
  musteriAdi: string;
  label: string;
};

export type IthalatGondericiListDto = {
  customerId: string;
  customerName: string;
  matchMode: "musteriNo" | "name";
  matched: boolean;
  items: IthalatGondericiDto[];
};

function requireCustomerId(customerId: unknown): string {
  const id = typeof customerId === "string" ? customerId.trim() : "";
  if (!id) throw new HttpError(400, "customerId gerekli.");
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz customerId.");
  return id;
}

async function assertCustomerExists(
  companyId: mongoose.Types.ObjectId,
  customerId: string
): Promise<void> {
  const exists = await CustomerModel.exists({ _id: customerId, companyId });
  if (!exists) throw new HttpError(404, "Müşteri bulunamadı.");
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => String(x).trim()).filter(Boolean);
}

// ─── Customers ────────────────────────────────────────────────────────────────

export async function listCustomers(companyId: mongoose.Types.ObjectId): Promise<CustomerDto[]> {
  let customers = await CustomerModel.find({ companyId }).sort({ name: 1 });
  // Taze kurulum / boş volume: CSV katalogdan şirkete yaz, sonra tekrar oku.
  if (customers.length === 0) {
    try {
      const sync = await syncIthalatMusterilerFromCsv([companyId]);
      if (sync.created > 0 || sync.unchanged > 0 || sync.updated > 0) {
        // eslint-disable-next-line no-console
        console.log(JSON.stringify({ event: "ithalat.musteri-gonderici.sync.on-list", ...sync }));
      }
      customers = await CustomerModel.find({ companyId }).sort({ name: 1 });
    } catch (error) {
      console.error(JSON.stringify({
        event: "ithalat.musteri-gonderici.sync.on-list.failed",
        companyId: String(companyId),
        error: error instanceof Error ? error.message : String(error),
      }));
    }
  }
  const counts = await CustomerAddressModel.aggregate<{ _id: string; count: number }>([
    { $match: { companyId } },
    { $group: { _id: "$customerId", count: { $sum: 1 } } }
  ]);
  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
  return customers.map((c) => toCustomerDto(c, countMap.get(String(c._id)) ?? 0));
}

export async function createCustomer(
  companyId: mongoose.Types.ObjectId,
  body: { name?: string; country?: string; initials?: string }
): Promise<CustomerDto> {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) throw new HttpError(400, "Müşteri adı gerekli.");
  const country =
    typeof body.country === "string" && body.country.trim() ? body.country.trim() : "Türkiye";
  const initials =
    typeof body.initials === "string" && body.initials.trim()
      ? body.initials.trim().slice(0, 3).toUpperCase()
      : makeInitials(name);

  const created = await CustomerModel.create({
    companyId,
    name,
    country,
    initials
  });
  return toCustomerDto(created, 0);
}

export async function updateCustomer(
  companyId: mongoose.Types.ObjectId,
  id: string,
  body: {
    name?: string;
    country?: string;
    initials?: string;
    assignedMtUserId?: string | null;
    assignedMtManagerUserId?: string | null;
  }
): Promise<CustomerDto> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz müşteri id.");
  const existing = await CustomerModel.findOne({ _id: id, companyId });
  if (!existing) throw new HttpError(404, "Müşteri bulunamadı.");

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!name) throw new HttpError(400, "Müşteri adı gerekli.");
    existing.name = name;
  }
  if (body.country !== undefined) existing.country = String(body.country).trim() || "Türkiye";
  if (body.initials !== undefined) {
    existing.initials = String(body.initials).trim().slice(0, 3).toUpperCase() || makeInitials(existing.name);
  }
  if (body.assignedMtUserId !== undefined) {
    existing.assignedMtUserId = body.assignedMtUserId || undefined;
  }
  if (body.assignedMtManagerUserId !== undefined) {
    existing.assignedMtManagerUserId = body.assignedMtManagerUserId || undefined;
  }

  await existing.save();
  const addressCount = await CustomerAddressModel.countDocuments({ companyId, customerId: id });
  return toCustomerDto(existing, addressCount);
}

/** İthalat gönderici listesi — CSV, şimdilik müşteri ünvanı ile eşlenir. */
export async function listIthalatGondericilerForCustomer(
  companyId: mongoose.Types.ObjectId,
  customerId: string
): Promise<IthalatGondericiListDto> {
  const cid = requireCustomerId(customerId);
  const customer = await CustomerModel.findOne({ _id: cid, companyId })
    .select({ name: 1, evrimMusteriNo: 1 })
    .lean<{ name?: string; evrimMusteriNo?: number | null } | null>();
  if (!customer) throw new HttpError(404, "Müşteri bulunamadı.");

  const customerName = String(customer.name ?? "").trim();
  const musteriNo = Number(customer.evrimMusteriNo);
  const byNo =
    Number.isFinite(musteriNo) && musteriNo > 0
      ? listIthalatGondericiByMusteriNo(musteriNo)
      : [];
  const rows = byNo.length > 0 ? byNo : listIthalatGondericiByMusteriAdi(customerName);
  const matchMode = byNo.length > 0 ? ("musteriNo" as const) : ("name" as const);
  return {
    customerId: cid,
    customerName,
    matchMode,
    matched: rows.length > 0,
    items: rows.map((row) => ({
      gondericiNo: row.gondericiNo,
      gondericiAdi: row.gondericiAdi,
      musteriNo: row.musteriNo,
      musteriAdi: row.musteriAdi,
      label: `${row.gondericiNo} – ${row.gondericiAdi}`,
    })),
  };
}

export async function deleteCustomer(
  companyId: mongoose.Types.ObjectId,
  id: string
): Promise<void> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz müşteri id.");
  const deleted = await CustomerModel.findOneAndDelete({ _id: id, companyId });
  if (!deleted) throw new HttpError(404, "Müşteri bulunamadı.");

  await Promise.all([
    CustomerAddressModel.deleteMany({ companyId, customerId: id }),
    CustomerMailDomainModel.deleteMany({ companyId, customerId: id }),
    CustomerMailModel.deleteMany({ companyId, customerId: id }),
    CustomerDocumentRuleModel.deleteMany({ companyId, customerId: id }),
    CustomerNotificationRuleModel.deleteMany({ companyId, customerId: id }),
    DeclarationFieldRuleModel.deleteMany({ companyId, customerId: id }),
    IthalatDeclarationFieldRuleModel.deleteMany({ companyId, customerId: id }),
    CustomsMasterDataModel.deleteMany({ companyId, customerId: id })
  ]);
}

// ─── Addresses ────────────────────────────────────────────────────────────────

export async function listAddresses(
  companyId: mongoose.Types.ObjectId,
  customerId: string
): Promise<CustomerAddressDto[]> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const rows = await CustomerAddressModel.find({ companyId, customerId: cid }).sort({
    createdAt: -1
  });
  return rows.map(toAddressDto);
}

export async function createAddress(
  companyId: mongoose.Types.ObjectId,
  customerId: string,
  body: Partial<CustomerAddressDto>
): Promise<CustomerAddressDto> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const company = typeof body.company === "string" ? body.company.trim() : "";
  if (!company) throw new HttpError(400, "Şirket ünvanı gerekli.");
  const addressLines = typeof body.addressLines === "string" ? body.addressLines.trim() : "";
  if (!addressLines) throw new HttpError(400, "Adres satırları gerekli.");

  const created = await CustomerAddressModel.create({
    companyId,
    customerId: cid,
    company,
    addressLines,
    city: typeof body.city === "string" ? body.city.trim() : "",
    country: typeof body.country === "string" ? body.country.trim() : "",
    taxNo: typeof body.taxNo === "string" ? body.taxNo.trim() : "",
    evrimStatus:
      typeof body.evrimStatus === "string" &&
      EVRIM_STATUSES.includes(body.evrimStatus as (typeof EVRIM_STATUSES)[number])
        ? body.evrimStatus
        : "local",
    changed: Boolean(body.changed)
  });
  return toAddressDto(created);
}

export async function updateAddress(
  companyId: mongoose.Types.ObjectId,
  id: string,
  body: Partial<CustomerAddressDto>
): Promise<CustomerAddressDto> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz adres id.");
  const existing = await CustomerAddressModel.findOne({ _id: id, companyId });
  if (!existing) throw new HttpError(404, "Adres bulunamadı.");

  if (body.company !== undefined) {
    const company = String(body.company).trim();
    if (!company) throw new HttpError(400, "Şirket ünvanı gerekli.");
    existing.company = company;
  }
  if (body.addressLines !== undefined) {
    const lines = String(body.addressLines).trim();
    if (!lines) throw new HttpError(400, "Adres satırları gerekli.");
    existing.addressLines = lines;
  }
  if (body.city !== undefined) existing.city = String(body.city).trim();
  if (body.country !== undefined) existing.country = String(body.country).trim();
  if (body.taxNo !== undefined) existing.taxNo = String(body.taxNo).trim();
  if (body.evrimStatus !== undefined) {
    if (!EVRIM_STATUSES.includes(body.evrimStatus as (typeof EVRIM_STATUSES)[number])) {
      throw new HttpError(400, "Geçersiz evrim durumu.");
    }
    existing.evrimStatus = body.evrimStatus as (typeof EVRIM_STATUSES)[number];
  }
  if (body.changed !== undefined) existing.changed = Boolean(body.changed);

  await existing.save();
  return toAddressDto(existing);
}

export async function deleteAddress(companyId: mongoose.Types.ObjectId, id: string): Promise<void> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz adres id.");
  const deleted = await CustomerAddressModel.findOneAndDelete({ _id: id, companyId });
  if (!deleted) throw new HttpError(404, "Adres bulunamadı.");
}

// ─── Mail domains ─────────────────────────────────────────────────────────────

export async function listDomains(
  companyId: mongoose.Types.ObjectId,
  customerId: string
): Promise<MailDomainDto[]> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const rows = await CustomerMailDomainModel.find({ companyId, customerId: cid }).sort({
    createdAt: -1
  });
  return rows.map(toDomainDto);
}

function domainKey(value: string): string {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return "";
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

export function customerMailAddress(email: string, domain: string): string {
  const raw = email.trim().toLowerCase();
  const host = domainKey(domain);
  const at = raw.lastIndexOf("@");
  const local = at > 0 ? raw.slice(0, at) : raw;
  if (!local || !host || local.includes("@")) return "";
  return `${local}${host}`;
}

async function assertDomainAvailable(
  companyId: mongoose.Types.ObjectId,
  customerId: string,
  domain: string,
  exceptId?: string
): Promise<void> {
  const key = domainKey(domain);
  const rows = await CustomerMailDomainModel.find({ companyId, customerId }).select({ domain: 1 });
  const taken = rows.some(
    (row) => String(row._id) !== exceptId && domainKey(row.domain) === key
  );
  if (taken) throw new HttpError(409, "Bu domain zaten tanımlı.");
}

async function assertMailAvailable(
  companyId: mongoose.Types.ObjectId,
  customerId: string,
  email: string,
  domain: string,
  exceptId?: string
): Promise<string> {
  const address = customerMailAddress(email, domain);
  if (!address) throw new HttpError(400, "Mail adresi ve domain birlikte geçerli bir e-posta olmalı.");

  const rows = await CustomerMailModel.find({ companyId, customerId }).select({ email: 1, domain: 1 });
  const taken = rows.some(
    (row) => String(row._id) !== exceptId && customerMailAddress(row.email, row.domain) === address
  );
  if (taken) throw new HttpError(409, "Bu mail adresi zaten tanımlı.");

  const firmUser = await AppUserModel.exists({ companyId, email: address });
  if (firmUser) {
    throw new HttpError(409, "Bu e-posta bir firma kullanıcısına ait. Müşteri maili olarak eklenemez.");
  }
  return address;
}

export async function createDomain(
  companyId: mongoose.Types.ObjectId,
  customerId: string,
  body: Partial<MailDomainDto>
): Promise<MailDomainDto> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const domain = typeof body.domain === "string" ? body.domain.trim() : "";
  if (!domain) throw new HttpError(400, "Domain gerekli.");
  await assertDomainAvailable(companyId, cid, domain);

  const created = await CustomerMailDomainModel.create({
    companyId,
    customerId: cid,
    domain,
    matchStatus: body.matchStatus === "passive" ? "passive" : "active",
    note: typeof body.note === "string" ? body.note.trim() : ""
  });
  return toDomainDto(created);
}

export async function updateDomain(
  companyId: mongoose.Types.ObjectId,
  id: string,
  body: Partial<MailDomainDto>
): Promise<MailDomainDto> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz domain id.");
  const existing = await CustomerMailDomainModel.findOne({ _id: id, companyId });
  if (!existing) throw new HttpError(404, "Domain bulunamadı.");

  if (body.domain !== undefined) {
    const domain = String(body.domain).trim();
    if (!domain) throw new HttpError(400, "Domain gerekli.");
    await assertDomainAvailable(companyId, existing.customerId, domain, String(existing._id));
    existing.domain = domain;
  }
  if (body.matchStatus !== undefined) {
    existing.matchStatus = body.matchStatus === "passive" ? "passive" : "active";
  }
  if (body.note !== undefined) existing.note = String(body.note).trim();

  await existing.save();
  return toDomainDto(existing);
}

export async function deleteDomain(companyId: mongoose.Types.ObjectId, id: string): Promise<void> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz domain id.");
  const deleted = await CustomerMailDomainModel.findOneAndDelete({ _id: id, companyId });
  if (!deleted) throw new HttpError(404, "Domain bulunamadı.");
}

// ─── Customer mails ───────────────────────────────────────────────────────────

export async function listMails(
  companyId: mongoose.Types.ObjectId,
  customerId: string
): Promise<CustomerMailDto[]> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const rows = await CustomerMailModel.find({ companyId, customerId: cid }).sort({ createdAt: -1 });
  return rows.map(toMailDto);
}

export async function createMail(
  companyId: mongoose.Types.ObjectId,
  customerId: string,
  body: Partial<CustomerMailDto>
): Promise<CustomerMailDto> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const domain = typeof body.domain === "string" ? body.domain.trim() : "";
  if (!email) throw new HttpError(400, "E-posta gerekli.");
  const address = await assertMailAvailable(companyId, cid, email, domain);

  const created = await CustomerMailModel.create({
    companyId,
    customerId: cid,
    email: address,
    domain,
    owner: typeof body.owner === "string" ? body.owner.trim() : "",
    matchStatus: body.matchStatus === "passive" ? "passive" : "active",
    notificationProcesses: asStringArray(body.notificationProcesses),
    status: body.status === "passive" ? "passive" : "active"
  });
  return toMailDto(created);
}

export async function updateMail(
  companyId: mongoose.Types.ObjectId,
  id: string,
  body: Partial<CustomerMailDto>
): Promise<CustomerMailDto> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz mail id.");
  const existing = await CustomerMailModel.findOne({ _id: id, companyId });
  if (!existing) throw new HttpError(404, "Mail tanımı bulunamadı.");

  if (body.email !== undefined || body.domain !== undefined) {
    const email = body.email !== undefined ? String(body.email).trim().toLowerCase() : existing.email;
    const domain = body.domain !== undefined ? String(body.domain).trim() : existing.domain;
    if (!email) throw new HttpError(400, "E-posta gerekli.");
    existing.email = await assertMailAvailable(
      companyId,
      existing.customerId,
      email,
      domain,
      String(existing._id)
    );
    existing.domain = domain;
  }
  if (body.owner !== undefined) existing.owner = String(body.owner).trim();
  if (body.matchStatus !== undefined) {
    existing.matchStatus = body.matchStatus === "passive" ? "passive" : "active";
  }
  if (body.notificationProcesses !== undefined) {
    existing.notificationProcesses = asStringArray(body.notificationProcesses);
  }
  if (body.status !== undefined) {
    existing.status = body.status === "passive" ? "passive" : "active";
  }

  await existing.save();
  return toMailDto(existing);
}

export async function deleteMail(companyId: mongoose.Types.ObjectId, id: string): Promise<void> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz mail id.");
  const deleted = await CustomerMailModel.findOneAndDelete({ _id: id, companyId });
  if (!deleted) throw new HttpError(404, "Mail tanımı bulunamadı.");
}

const DOCUMENT_RULE_TRANSPORTS = ["Karayolu", "Denizyolu", "Havayolu"] as const;

function normalizeTransportMode(value: unknown): string {
  const raw = typeof value === "string" ? value : "";
  const parts = raw.split(",").map((item) => item.trim()).filter(Boolean);
  if (parts.length === 0 || parts.includes("Tümü")) return "Tümü";
  const selected = DOCUMENT_RULE_TRANSPORTS.filter((mode) => parts.includes(mode));
  if (selected.length === 0) throw new HttpError(400, "Taşıma şekli gerekli.");
  if (selected.length === DOCUMENT_RULE_TRANSPORTS.length) return "Tümü";
  return selected.join(", ");
}

// ─── Document rules ───────────────────────────────────────────────────────────

export async function listDocumentRules(
  companyId: mongoose.Types.ObjectId,
  customerId: string
): Promise<DocumentRuleDto[]> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const rows = await CustomerDocumentRuleModel.find({ companyId, customerId: cid }).sort({
    createdAt: -1
  });
  return rows.map(toDocumentRuleDto);
}

export async function createDocumentRule(
  companyId: mongoose.Types.ObjectId,
  customerId: string,
  body: Partial<DocumentRuleDto>
): Promise<DocumentRuleDto> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const transactionType =
    typeof body.transactionType === "string" ? body.transactionType.trim() : "";
  const transportMode = normalizeTransportMode(body.transportMode);
  if (!transactionType) throw new HttpError(400, "İşlem tipi gerekli.");

  const reminderType =
    typeof body.reminderType === "string" &&
    DOC_RULE_REMINDER_TYPES.includes(body.reminderType as (typeof DOC_RULE_REMINDER_TYPES)[number])
      ? (body.reminderType as (typeof DOC_RULE_REMINDER_TYPES)[number])
      : "Otomatik";

  const created = await CustomerDocumentRuleModel.create({
    companyId,
    customerId: cid,
    transactionType,
    transportMode,
    scenario: typeof body.scenario === "string" ? body.scenario.trim() : "",
    requiredDocs: asStringArray(body.requiredDocs),
    reminderType,
    frequency: typeof body.frequency === "string" ? body.frequency.trim() : "",
    status: body.status === "Pasif" ? "Pasif" : "Aktif"
  });
  return toDocumentRuleDto(created);
}

export async function updateDocumentRule(
  companyId: mongoose.Types.ObjectId,
  id: string,
  body: Partial<DocumentRuleDto>
): Promise<DocumentRuleDto> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz kural id.");
  const existing = await CustomerDocumentRuleModel.findOne({ _id: id, companyId });
  if (!existing) throw new HttpError(404, "Evrak kuralı bulunamadı.");

  if (body.transactionType !== undefined) {
    const v = String(body.transactionType).trim();
    if (!v) throw new HttpError(400, "İşlem tipi gerekli.");
    existing.transactionType = v;
  }
  if (body.transportMode !== undefined) {
    existing.transportMode = normalizeTransportMode(body.transportMode);
  }
  if (body.scenario !== undefined) existing.scenario = String(body.scenario).trim();
  if (body.requiredDocs !== undefined) existing.requiredDocs = asStringArray(body.requiredDocs);
  if (body.reminderType !== undefined) {
    if (
      !DOC_RULE_REMINDER_TYPES.includes(
        body.reminderType as (typeof DOC_RULE_REMINDER_TYPES)[number]
      )
    ) {
      throw new HttpError(400, "Geçersiz hatırlatma tipi.");
    }
    existing.reminderType = body.reminderType as (typeof DOC_RULE_REMINDER_TYPES)[number];
  }
  if (body.frequency !== undefined) existing.frequency = String(body.frequency).trim();
  if (body.status !== undefined) existing.status = body.status === "Pasif" ? "Pasif" : "Aktif";

  await existing.save();
  return toDocumentRuleDto(existing);
}

export async function deleteDocumentRule(
  companyId: mongoose.Types.ObjectId,
  id: string
): Promise<void> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz kural id.");
  const deleted = await CustomerDocumentRuleModel.findOneAndDelete({ _id: id, companyId });
  if (!deleted) throw new HttpError(404, "Evrak kuralı bulunamadı.");
}

// ─── Notification rules ───────────────────────────────────────────────────────

export async function listNotificationRules(
  companyId: mongoose.Types.ObjectId,
  customerId: string
): Promise<NotificationRuleDto[]> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const rows = await CustomerNotificationRuleModel.find({ companyId, customerId: cid }).sort({
    createdAt: -1
  });
  return rows.map(toNotificationRuleDto);
}

export async function createNotificationRule(
  companyId: mongoose.Types.ObjectId,
  customerId: string,
  body: Partial<NotificationRuleDto>
): Promise<NotificationRuleDto> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const process = typeof body.process === "string" ? body.process.trim() : "";
  if (!process) throw new HttpError(400, "Süreç gerekli.");

  const workingMode =
    typeof body.workingMode === "string" &&
    NOTIFY_WORKING_MODES.includes(body.workingMode as (typeof NOTIFY_WORKING_MODES)[number])
      ? (body.workingMode as (typeof NOTIFY_WORKING_MODES)[number])
      : "Otomatik";

  const created = await CustomerNotificationRuleModel.create({
    companyId,
    customerId: cid,
    process,
    workingMode,
    channels: asStringArray(body.channels),
    recipientRule: typeof body.recipientRule === "string" ? body.recipientRule.trim() : "",
    requiresApproval: Boolean(body.requiresApproval),
    status: body.status === "Pasif" ? "Pasif" : "Aktif"
  });
  return toNotificationRuleDto(created);
}

export async function updateNotificationRule(
  companyId: mongoose.Types.ObjectId,
  id: string,
  body: Partial<NotificationRuleDto>
): Promise<NotificationRuleDto> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz kural id.");
  const existing = await CustomerNotificationRuleModel.findOne({ _id: id, companyId });
  if (!existing) throw new HttpError(404, "Bildirim kuralı bulunamadı.");

  if (body.process !== undefined) {
    const process = String(body.process).trim();
    if (!process) throw new HttpError(400, "Süreç gerekli.");
    existing.process = process;
  }
  if (body.workingMode !== undefined) {
    if (
      !NOTIFY_WORKING_MODES.includes(body.workingMode as (typeof NOTIFY_WORKING_MODES)[number])
    ) {
      throw new HttpError(400, "Geçersiz çalışma modu.");
    }
    existing.workingMode = body.workingMode as (typeof NOTIFY_WORKING_MODES)[number];
  }
  if (body.channels !== undefined) existing.channels = asStringArray(body.channels);
  if (body.recipientRule !== undefined) existing.recipientRule = String(body.recipientRule).trim();
  if (body.requiresApproval !== undefined) existing.requiresApproval = Boolean(body.requiresApproval);
  if (body.status !== undefined) existing.status = body.status === "Pasif" ? "Pasif" : "Aktif";

  await existing.save();
  return toNotificationRuleDto(existing);
}

export async function deleteNotificationRule(
  companyId: mongoose.Types.ObjectId,
  id: string
): Promise<void> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz kural id.");
  const deleted = await CustomerNotificationRuleModel.findOneAndDelete({ _id: id, companyId });
  if (!deleted) throw new HttpError(404, "Bildirim kuralı bulunamadı.");
}

// ─── Declaration field rules ──────────────────────────────────────────────────

export async function listDeclarationFieldRules(
  companyId: mongoose.Types.ObjectId,
  customerId: string
): Promise<DeclarationFieldRuleDto[]> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const rows = await DeclarationFieldRuleModel.find({ companyId, customerId: cid }).sort({
    createdAt: -1
  });
  return rows.map(toDeclarationFieldRuleDto);
}

export async function createDeclarationFieldRule(
  companyId: mongoose.Types.ObjectId,
  customerId: string,
  body: Partial<DeclarationFieldRuleDto>
): Promise<DeclarationFieldRuleDto> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const fieldGroup = typeof body.fieldGroup === "string" ? body.fieldGroup.trim() : "";
  const fieldName = typeof body.fieldName === "string" ? body.fieldName.trim() : "";
  if (!fieldGroup) throw new HttpError(400, "Alan grubu gerekli.");
  if (!fieldName) throw new HttpError(400, "Alan adı gerekli.");

  const conflictAction =
    typeof body.conflictAction === "string" &&
    DECL_FIELD_CONFLICT_ACTIONS.includes(
      body.conflictAction as (typeof DECL_FIELD_CONFLICT_ACTIONS)[number]
    )
      ? (body.conflictAction as (typeof DECL_FIELD_CONFLICT_ACTIONS)[number])
      : "Ana kaynak öncelikli";

  const created = await DeclarationFieldRuleModel.create({
    companyId,
    customerId: cid,
    fieldGroup,
    fieldName,
    primarySource: typeof body.primarySource === "string" ? body.primarySource.trim() : "",
    fallbackSource: typeof body.fallbackSource === "string" ? body.fallbackSource.trim() : "",
    conflictAction,
    status: body.status === "Pasif" ? "Pasif" : "Aktif",
    description: typeof body.description === "string" ? body.description.trim() : ""
  });
  return toDeclarationFieldRuleDto(created);
}

export async function updateDeclarationFieldRule(
  companyId: mongoose.Types.ObjectId,
  id: string,
  body: Partial<DeclarationFieldRuleDto>
): Promise<DeclarationFieldRuleDto> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz kural id.");
  const existing = await DeclarationFieldRuleModel.findOne({ _id: id, companyId });
  if (!existing) throw new HttpError(404, "Alan kuralı bulunamadı.");

  if (body.fieldGroup !== undefined) {
    const v = String(body.fieldGroup).trim();
    if (!v) throw new HttpError(400, "Alan grubu gerekli.");
    existing.fieldGroup = v;
  }
  if (body.fieldName !== undefined) {
    const v = String(body.fieldName).trim();
    if (!v) throw new HttpError(400, "Alan adı gerekli.");
    existing.fieldName = v;
  }
  if (body.primarySource !== undefined) existing.primarySource = String(body.primarySource).trim();
  if (body.fallbackSource !== undefined) {
    existing.fallbackSource = String(body.fallbackSource).trim();
  }
  if (body.conflictAction !== undefined) {
    if (
      !DECL_FIELD_CONFLICT_ACTIONS.includes(
        body.conflictAction as (typeof DECL_FIELD_CONFLICT_ACTIONS)[number]
      )
    ) {
      throw new HttpError(400, "Geçersiz çakışma aksiyonu.");
    }
    existing.conflictAction = body.conflictAction as (typeof DECL_FIELD_CONFLICT_ACTIONS)[number];
  }
  if (body.status !== undefined) existing.status = body.status === "Pasif" ? "Pasif" : "Aktif";
  if (body.description !== undefined) existing.description = String(body.description).trim();

  await existing.save();
  return toDeclarationFieldRuleDto(existing);
}

export async function deleteDeclarationFieldRule(
  companyId: mongoose.Types.ObjectId,
  id: string
): Promise<void> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz kural id.");
  const deleted = await DeclarationFieldRuleModel.findOneAndDelete({ _id: id, companyId });
  if (!deleted) throw new HttpError(404, "Alan kuralı bulunamadı.");
}

export async function listIthalatDeclarationFieldRules(
  companyId: mongoose.Types.ObjectId,
  customerId: string,
  gondericiNo?: number
): Promise<IthalatDeclarationFieldRuleDto[]> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  const filter: Record<string, unknown> = { companyId, customerId: cid };
  if (gondericiNo != null && Number.isFinite(gondericiNo)) {
    filter.gondericiNo = gondericiNo;
  }
  const rows = await IthalatDeclarationFieldRuleModel.find(filter).sort({
    gondericiNo: 1,
    fieldGroup: 1,
    fieldName: 1,
  });
  return rows.map(toIthalatDeclarationFieldRuleDto);
}

/** Gönderici için alan kurallarını toplu yazar (boş kaynaklı satırlar silinir). */
export async function replaceIthalatDeclarationFieldRules(
  companyId: mongoose.Types.ObjectId,
  customerId: string,
  gondericiNo: number,
  rules: Array<{
    fieldGroup?: string;
    fieldName?: string;
    primarySource?: string;
    fallbackSource?: string;
    status?: "Aktif" | "Pasif";
  }>
): Promise<IthalatDeclarationFieldRuleDto[]> {
  const cid = requireCustomerId(customerId);
  await assertCustomerExists(companyId, cid);
  if (!Number.isFinite(gondericiNo) || gondericiNo <= 0) {
    throw new HttpError(400, "gondericiNo gerekli.");
  }
  if (!Array.isArray(rules)) throw new HttpError(400, "rules dizi olmalı.");

  const cleaned = rules
    .map((row) => ({
      fieldGroup: String(row.fieldGroup ?? "").trim(),
      fieldName: String(row.fieldName ?? "").trim(),
      primarySource: String(row.primarySource ?? "").trim(),
      fallbackSource: String(row.fallbackSource ?? "").trim(),
      status: row.status === "Pasif" ? ("Pasif" as const) : ("Aktif" as const),
    }))
    .filter((row) => row.fieldGroup && row.fieldName && (row.primarySource || row.fallbackSource));

  await IthalatDeclarationFieldRuleModel.deleteMany({
    companyId,
    customerId: cid,
    gondericiNo,
  });

  if (cleaned.length > 0) {
    await IthalatDeclarationFieldRuleModel.insertMany(
      cleaned.map((row) => ({
        companyId,
        customerId: cid,
        gondericiNo,
        ...row,
      }))
    );
  }

  return listIthalatDeclarationFieldRules(companyId, cid, gondericiNo);
}
