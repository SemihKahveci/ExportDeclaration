/**
 * Live Docker E2E (HTTP): kural 2.2 VKN’siz "gönderen tedarikçi" varyantları.
 * vekmar-1: "1. SATIRDAKİ … TARAFIMIZCA TEDARİK" → satır 1 T + gönderen, satır 2 T + boş
 * vekmar-2: "ÜRÜNLERDE TEDARİKÇİYİZ" → tüm satırlar T + gönderen
 * vekmar-3: "TEDARİKÇİ: <satıcı unvanı>" → tüm satırlar T + gönderen
 * Usage (backend container): npx tsx backend/scripts/ubl-ihracat/liveE2EVekmarTedarikciUpload.ts
 * Dosyalar silinmez; UI'da kontrol için ref yazdırılır.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import { lookupEvrimFirmaNoByVkn } from "../../src/modules/export-code-tables/evrimVeriTables.js";

const API = process.env.E2E_API_BASE ?? "http://localhost:3000";
const fixtures = path.resolve(process.cwd(), "backend/scripts/ubl-ihracat/fixtures");

async function login(): Promise<string> {
  const res = await fetch(`${API}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: process.env.SUPERADMIN_EMAIL, password: process.env.SUPERADMIN_PASSWORD }),
  });
  assert.equal(res.status, 200, "login başarısız");
  return (res.headers.get("set-cookie") ?? "").split(";")[0]!;
}

async function api(cookie: string, method: string, url: string, body?: unknown): Promise<any> {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { Cookie: cookie, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

async function runCase(cookie: string, existing: any, file: string, expected: Array<[string, number | ""]>): Promise<string> {
  const created = (await api(cookie, "POST", "/api/declarations", {
    operation: {
      customerId: existing.operation.customerId,
      customerName: existing.operation.customerName,
      customerCity: existing.operation.customerCity ?? "İstanbul",
      operationType: "ihracat",
      fileStatus: "yeni-talep",
    },
  })).data;
  const id = created.id ?? created._id;
  const form = new FormData();
  form.append("type", "E_INVOICE_XML");
  form.append("file", new Blob([fs.readFileSync(path.join(fixtures, file))], { type: "application/xml" }), file);
  const up = await fetch(`${API}/api/declarations/${id}/documents`, { method: "POST", headers: { Cookie: cookie }, body: form });
  assert.equal(up.status, 201, await up.text());

  let lines: any[] = [];
  for (let i = 0; i < 40 && lines.length < expected.length; i += 1) {
    await new Promise((r) => setTimeout(r, 3000));
    lines = (await api(cookie, "GET", `/api/declarations/${id}`)).data?.normalizedData?.goodsLines ?? [];
  }
  const actual = lines.map((l) => [l.manufacturerType ?? "", l.manufacturerNo ?? ""]);

  const xres = await fetch(`${API}/api/declarations/${id}/exports/declaration-excel`, { method: "POST", headers: { Cookie: cookie } });
  assert.equal(xres.status, 200, `excel ${xres.status}`);
  const sheet = XLSX.read(Buffer.from(await xres.arrayBuffer()), { type: "buffer" }).Sheets.Sayfa1!;
  const excel = expected.map((_, i) => [sheet[`T${i + 1}`]?.v ?? "", sheet[`P${i + 1}`]?.v ?? ""]);

  console.log(created.operation?.ref, file, { normalized: actual, excel });
  assert.deepEqual(actual, expected, `${file} normalizedData`);
  assert.deepEqual(excel, expected, `${file} excel T/P`);
  return created.operation?.ref;
}

async function main(): Promise<void> {
  const cookie = await login();
  const existing = ((await api(cookie, "GET", "/api/declarations")).data as any[])
    .find((d) => d.operation?.operationType === "ihracat" && d.operation?.customerId);
  assert.ok(existing, "müşterisi olan bir ihracat dosyası gerekli");
  const sender = lookupEvrimFirmaNoByVkn("9240241537", "VEKMAR");
  assert.ok(sender != null, "VEKMAR Evrim tablosunda olmalı");

  const refs = [
    await runCase(cookie, existing, "vekmar-1-tarafimizca-tedarik.xml", [["T", sender], ["T", ""]]),
    await runCase(cookie, existing, "vekmar-2-urunlerde-tedarikciyiz.xml", [["T", sender], ["T", sender]]),
    await runCase(cookie, existing, "vekmar-3-tedarikci-unvan.xml", [["T", sender], ["T", sender]]),
  ];
  console.log("liveE2EVekmarTedarikciUpload OK", refs);
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
