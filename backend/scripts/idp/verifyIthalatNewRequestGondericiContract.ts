/**
 * İthalat Yeni Talep: gönderici zorunlu + operation alanları wiring.
 * Usage: npx tsx backend/scripts/idp/verifyIthalatNewRequestGondericiContract.ts
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

const model = read("backend/src/modules/declarations/declaration.model.ts");
const mapper = read("backend/src/modules/declarations/declaration.mapper.ts");
const service = read("backend/src/modules/declarations/declaration.service.ts");
const drawer = read("frontend/src/pages/DosyaTakip/NewRequestDrawer.tsx");
const liveApi = read("frontend/src/services/liveApi.ts");
const files = read("frontend/src/services/files.ts");

assert.ok(/gondericiNo/.test(model));
assert.ok(/gondericiAdi/.test(model));
assert.ok(/gondericiNo/.test(mapper));
assert.ok(/gondericiAdi/.test(mapper));
assert.ok(/İthalat talebi için gönderici seçilmelidir/.test(service));
assert.ok(/isIthalat/.test(service));

assert.ok(/isIthalat/.test(drawer));
assert.ok(/getIthalatGondericiler/.test(drawer));
assert.ok(/Gönderici/.test(drawer));
assert.ok(/ithalatNeedsGonderici/.test(drawer));
assert.ok(/gondericiNo/.test(liveApi));
assert.ok(/gondericiAdi/.test(liveApi));
assert.ok(/gondericiNo/.test(files));

// İhracat path'inde gönderici UI zorunlu olmamalı
assert.ok(/operationType === 'İthalat'/.test(drawer) || /isIthalat = operationType === 'İthalat'/.test(drawer));
assert.ok(/\{isIthalat && \(/.test(drawer));

console.log(JSON.stringify({
  event: "ithalat-new-request.gonderici-contract.passed",
  backendEnforcesIthalatSender: true,
  frontendShowsSenderOnlyForIthalat: true,
}, null, 2));
