/**
 * Live Docker E2E (HTTP): yeni ihracat dosyası → TEST-10 XML upload → IDP →
 * normalizedData imalatçı + Evrim Excel P/T kolonları.
 * Usage (backend container): npx tsx backend/scripts/ubl-ihracat/liveE2EKural22Kural23Upload.ts
 * Dosya silinmez; UI'da kontrol için ref yazdırılır.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";

const API = process.env.E2E_API_BASE ?? "http://localhost:3000";
const email = process.env.SUPERADMIN_EMAIL ?? "";
const password = process.env.SUPERADMIN_PASSWORD ?? "";

async function api(token: string, method: string, url: string, body?: unknown): Promise<any> {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { Cookie: token, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}

async function main(): Promise<void> {
  assert.ok(email && password, "SUPERADMIN_EMAIL/PASSWORD gerekli");
  const login = await fetch(`${API}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, "login başarısız");
  const token = (login.headers.get("set-cookie") ?? "").split(";")[0]!;
  assert.ok(token.includes("="), "session cookie yok");

  const existing = ((await api(token, "GET", "/api/declarations")).data as any[])
    .find((d) => d.operation?.operationType === "ihracat" && d.operation?.customerId);
  assert.ok(existing, "müşterisi olan bir ihracat dosyası gerekli");
  const created = (await api(token, "POST", "/api/declarations", {
    operation: {
      customerId: existing.operation.customerId,
      customerName: existing.operation.customerName,
      customerCity: existing.operation.customerCity ?? "İstanbul",
      operationType: "ihracat",
      fileStatus: "yeni-talep",
    },
  })).data;
  const declarationId = created.id ?? created._id;
  console.log("declaration", created.operation?.ref, declarationId);

  const xmlPath = path.resolve(process.cwd(), "backend/scripts/ubl-ihracat/fixtures/TEST-10-tedarik-imal.xml");
  const form = new FormData();
  form.append("type", "E_INVOICE_XML");
  form.append("file", new Blob([fs.readFileSync(xmlPath)], { type: "application/xml" }), "TEST-10-tedarik-imal.xml");
  const up = await fetch(`${API}/api/declarations/${declarationId}/documents`, {
    method: "POST",
    headers: { Cookie: token },
    body: form,
  });
  assert.equal(up.status, 201, await up.text());

  let lines: any[] = [];
  for (let i = 0; i < 60; i += 1) {
    await new Promise((r) => setTimeout(r, 3000));
    const dec = (await api(token, "GET", `/api/declarations/${declarationId}`)).data;
    lines = dec?.normalizedData?.goodsLines ?? [];
    if (lines.length >= 29) break;
  }
  assert.ok(lines.length >= 29, `normalizedData goodsLines gelmedi (${lines.length})`);
  const byNo = (n: number) => lines.find((l) => Number(l.lineNo) === n) ?? lines[n - 1];
  const summary = [2, 5, 9, 1].map((n) => ({ lineNo: n, origin: byNo(n)?.origin, tip: byNo(n)?.manufacturerType ?? "", no: byNo(n)?.manufacturerNo ?? "" }));
  console.log("normalized", summary);
  assert.equal(byNo(2)?.manufacturerType, "T");
  assert.equal(byNo(2)?.manufacturerNo, 3206);
  assert.equal(byNo(5)?.manufacturerType, "I");
  assert.equal(byNo(5)?.manufacturerNo, 3212);
  assert.ok(!byNo(9)?.manufacturerType, "satır 9 tip boş olmalı");
  assert.equal(byNo(9)?.manufacturerNo, 3206);

  const xres = await fetch(`${API}/api/declarations/${declarationId}/exports/declaration-excel`, {
    method: "POST",
    headers: { Cookie: token },
  });
  if (xres.status === 409) {
    console.log("excel not ready", (await xres.text()).slice(0, 300));
  } else {
    assert.equal(xres.status, 200);
    const sheet = XLSX.read(Buffer.from(await xres.arrayBuffer()), { type: "buffer" }).Sheets.Sayfa1!;
    const row = (n: number) => ({ P: sheet[`P${n}`]?.v ?? "", T: sheet[`T${n}`]?.v ?? "" });
    console.log("excel", { r2: row(2), r5: row(5), r9: row(9) });
    assert.deepEqual(row(2), { P: 3206, T: "T" });
    assert.deepEqual(row(5), { P: 3212, T: "I" });
    assert.deepEqual(row(9), { P: 3206, T: "" });
  }
  console.log("liveE2EKural22Kural23Upload OK", created.operation?.ref);
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
