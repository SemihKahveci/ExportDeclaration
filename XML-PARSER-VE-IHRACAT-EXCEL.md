# XML Parser + İhracat Excel Ayarları

Son güncelleme: 2026-12-02  
Amaç: Bu iki özelliğe dokunan biri, tüm projeyi taramadan **nereye bakacağını**, **ne yaptığını** ve **nasıl test edeceğini** bilsin.  
Genel ürün / IDP handoff: `.cursor-context.md`.

---

## 1. İki özellik, tek ürün hattı

```
e-Fatura XML yükle
    → deterministik UBL parse (LLM yok)
    → fieldCandidates + extractedData
    → F6 / normalizedData
    → Beyanname yazım (XML chip / invoiceSummary)
    → Excel indirme
         ↕
Ayarlar › İhracat Excel Aktarımı  →  K (kap cinsi) + W (ambalaj) kolonları
```

| Özellik | Ne işe yarar | LLM? |
|---|---|---|
| **UBL / XML parser** | `E_INVOICE_XML` belgesinden satır, parti, note/shipment alanlarını çıkarır | Hayır — deterministik |
| **İhracat Excel ayarları** | Beyanname Excel’inde **K** ve **W** kolonlarına genel veya müşteriye özel değer yazar | Hayır |

**Kural:** XML’de güvenilir veri varsa vision/PDF ile aynı alanı yeniden “uydurmak” gerekmez. Kaynak önceliğinde XML genelde PDF’ten öndedir (`sourcePriority.rules.ts`).

---

## 2. UBL / XML parser

### 2.1 Feature özeti
- UBL-TR e-ihracat (`ProfileID=IHRACAT`) XML’ini parse eder.
- Türkçe encoding bozukluklarını onarır.
- `cbc:Note` içinden kap / kg / menşe / ödeme / taşıma gibi shipment alanlarını pattern ile çıkarır.
- Çıktıyı IDP candidate + `extractedData` formatına çevirir.
- Belge tipi: `E_INVOICE_XML`.

### 2.2 Nereye bakmalı (kod haritası)

| Katman | Dosya | Ne yapar |
|---|---|---|
| Giriş (extractor) | `backend/src/modules/extraction/extractors/invoiceXml.extractor.ts` | XML dosyasını okur → parse → candidates |
| Ana parser | `backend/src/modules/extraction/ubl/ublIhracatInvoice.parser.ts` | `parseUblIhracatInvoiceXml` — satır, parti, header, transport |
| Tipler | `backend/src/modules/extraction/ubl/ublIhracatInvoice.types.ts` | `UblParsedInvoice` / satır tipleri |
| Note kuralları | `backend/src/modules/extraction/ubl/ublIhracatNoteRules.ts` | `applyNoteShipmentRules`, menşe/imalatçı note kuralları |
| Encoding | `backend/src/modules/extraction/ubl/ublXmlTextEncoding.ts` | Bozuk TR karakter onarımı |
| Candidate köprüsü | `backend/src/modules/extraction/ubl/ublIhracatFieldCandidates.ts` | Parse → fieldCandidates + extractedData |
| Kaynak önceliği | `backend/src/modules/normalization/sourcePriority.rules.ts` | Çakışmada `E_INVOICE_XML` önde |
| Yazım özeti | `backend/src/modules/documents/invoiceSummary.ts` | UI chip overlay için ince özet (UBL adayları yüksek skor) |
| Ters yön (export XML) | `backend/src/modules/ubl-ihracat/` | Beyannameden UBL üretme — **parser değil** |
| Eski/yan yol | `backend/src/modules/xml/evrimXml.*` | Evrim XML üretimi; UBL fatura parse yolu değil |

### 2.3 Akış (kısa)
1. Belge `E_INVOICE_XML` olarak yüklenir / işlenir.
2. `invoiceXml.extractor` → `parseUblIhracatInvoiceXml`.
3. Note kuralları shipment / menşe boşluklarını doldurur.
4. `buildUblIhracatFieldCandidates` / `ublParsedToExtractedData` aday üretir.
5. Foundation 6 + normalize → `normalizedData`.
6. FE: yazımda XML chip + `invoiceSummary` (kap, kilo, alıcı, açıklama şablonu vb.).

### 2.4 Ne parse edilir (yüksek seviye)
- Fatura no / tarih / döviz / toplam
- Satıcı / alıcı (VKN, unvan, adres)
- `InvoiceLine` satırları (miktar, birim, fiyat, GTİP, açıklama…)
- Teslim şekli, taşıma kodu (UNECE → Karayolu/…)
- Note’lardan: toplam kap, kap cinsi, brüt/net kg, ödeme, banka, menşe, imalatçı vb.

### 2.5 Note / imalatçı edge-case’ler (PDF “Bulduk, yapmadık”)

Özet tablo → altında her maddenin **kök neden / müdahale / doğrulama** notu.

| Madde | Senaryo | Davranış | Fixture / live verify |
|---|---|---|---|
| **2** | Note’ta `… VE …` + satır listesi; unvan 80+ karakter | Liste → lokal imalatçı; diğer TR’de çıkarım yok → yalnız `I —` (gönderen/BARTEK yok) | `TEST-9-liste.xml` → `liveVerifyMadde2Test9.ts` |
| **1** | Aynı beyannamede birden fazla XML, her birinde kendi imalatçı notu | Extract belge-yerel; stack merge `manufacturerNo` ezmez; VKN→Evrim lookup extract’te | `TEST-7-eltas.xml` + `TEST-8-astor.xml` → `liveVerifyMadde1Test7Test8.ts` |
| **3** | Note’ta satır sonu + `#DOVIZ` / `OK` | Parser LF korur; tüm `cbc:Note` saklanır (`#DOVIZ` / `OK` dahil) | `TEST-2-cok-satirli-not.xml` → `liveVerifyMadde3Test2.ts` |
| **4** | Yazım “Fatura açıklaması” şablonla yanlış geliyor | Şablon yok; alan = ham `invoiceNotes` (`\n` birleşik, LF korunur) | `IHR-2026-0011` + `buildFaturaAciklamasi.test.ts` |
| **UI bağ** | Kalemde `manufacturerNo` doğru ama yalnız kod görünür | Göndericiden farklı Evrim ID’ler için unvan `/api/evrim-lookup/gonderen` ile çözülür → `3216 – ASTOR…` | Yazım `IHR-2026-0010` (Madde 1 dosyası) |

#### Madde 2 — VE / satır listesi + uzun unvan (`0c2279a`)

**Kök neden:** Note’taki `2 VE 5. SATIRDAKİ … VERGİ NO: …` kalıbı yeterince parse edilmiyordu; ayrıca belgede satır listesi varken `VERGİ NO` tüm TR satırlara yayılıyordu (satır 9 yanlış BARTEK). Üstüne TR + note’ta yokken **gönderen fallback** ile firma uyduruluyordu — firma unuttuysa / maildeyse çıkarım yok kuralına aykırı.

**Müdahale:**
- `ublIhracatNoteRules.ts`
  - `extractSatirManufacturerAssignments` — VE/liste/`1-5` kalıpları.
  - `applyManufacturerRules` — `I`: yalnız note VKN (liste veya global); note yoksa **`manufacturerNo` boş**, tip `I`. `T`: gönderen. Gönderen fallback TR’de **yok**.
- Excel: `declarationWorkbook.lineManufacturerNo` — tip `I` + explicit yok → boş hücre.
- UI: `ExportWritingKalemler` — `I` + id yok → `I —` / “TR · açıklamada yok” (gönderen doldurma yok).
- **Tek kaynak:** imalatçı no yalnız `applyManufacturerRules` (+ belge-yerel extract). UI `fromSender` uydurmaz; `writingDraft` boşken `previous.manufacturerNo` hortlatmaz; PDF `fillMissing` `manufacturerNo` yazmaz. Yazım `lineAuthoritySig` ile reprocess sonrası sunucu değerine döner (boş→eski dolma flash’ı yok).

**Doğrulama:** satır 2/5 → BARTEK; satır 9 → `I`, `manufacturerNo` undefined (gönderen/BARTEK değil).

#### "I" tipi kaldırıldı

Sistem artık hiçbir kalemde `I` üretmez: imalatçı tipi her zaman `T`, "tarafımızca imal" satırlarında boş. Firma no mantığı aynı (TR → yalnız note’taki VKN, yoksa boş; yabancı → gönderen). Eski kayıtlarda kalan `I` Excel ve yazım ekranında `T` gösterilir. Aşağıdaki eski bölümlerde geçen `I` ifadeleri artık `T` olarak okunmalı.

#### Kural 2.2 / 2.3 — Tedarikçi = gönderen, "tarafımızca imal"

- **2.2:** Menşe TR + note’taki tedarikçi VKN’si gönderenin VKN’si (veya Evrim no’su gönderen) → `T` + gönderen (eskiden `I` + gönderen).
- **2.3:** Menşe TR + "tarafımızca / firmamızca / şirketimizce imal (üretilmiştir)" → **tip boş** + gönderen. Satır listesi varsa yalnız o satırlar, yoksa tüm TR satırlar; kalem notu da sayılır.
- Diğer durumlar aynı: başka TR tedarikçi → `I` + tedarikçi; note’ta yok → `I —`; yabancı menşe → `T` + gönderen.
- Excel/UI: tip yok + imalatçı no var → tip hücresi boş (menşeden `I` türetilmez); ikisi de yoksa (PDF) menşeden `I`/`T`.

**Doğrulama:** `TEST-10-tedarik-imal.xml` → `liveVerifyKural22Kural23Test10.ts`; HTTP upload + Excel → `liveE2EKural22Kural23Upload.ts` (satır 2 `T 3206`, satır 5 `I 3212`, satır 9 boş + `3206`).

#### Madde 1 — Çoklu XML / belge-yerel imalatçı (`fa48390`)

**Kök neden:** İmalatçı kuralı birleşik note + global satır sırası ile yeniden koşulursa, ikinci faturanın “1. SATIRDAKİ …” notu birinci faturanın kaydırılmış satırını ezebilir / VKN lookup extract sonrası kaybolurdu.

**Müdahale:**
- `backend/src/modules/extraction/extractors/invoiceXml.extractor.ts`
  - Her XML için `parse` → `ublParsedToExtractedData` / `buildUblIhracatFieldCandidates` çağrılırken `lookupManufacturer: lookupEvrimFirmaNoByVkn` **burada** verilir.
  - Yorum kuralı: imalatçı **bu belgenin** notları + kendi `lineNo`’su; çoklu XML birleşiminde note+global satır ile yeniden koşulmaz.
- `ublIhracatNoteRules.applyManufacturerRules` — tek-fatura sözleşmesi açıklandı (çoklu XML’e karşı).
- Stack: satırlar birleştirilirken mevcut `manufacturerNo` korunur (yeniden note parse yok) — `liveVerifyMadde1Test7Test8.ts` simüle eder.

**Doğrulama:** TEST-8 satır1 → ASTOR; TEST-7 satır1 → ELTAŞ; stack sonrası kaydırılmış ELTAŞ satırı hâlâ ELTAŞ.

#### Madde 3 — Note LF + tüm note saklama (`4258268`)

**Kök neden:** Note normalize `\s+` ile tüm whitespace’i (LF dahil) tek boşluğa indiriyordu; çok satırlı serbest not tek satıra yığılıyordu. `#DOVIZ` / kısa `OK` bazı yollarda düşüyordu.

**Müdahale:**
- `backend/src/modules/extraction/ubl/ublIhracatInvoice.parser.ts`
  - `normalizeInvoiceNoteText` — yalnız **yatay** boşluk sıkıştırılır; `\n` korunur (`[^\S\n]+`).
  - Tüm `cbc:Note` saklanır (`#DOVIZ` / `OK` dahil); shipment/imalatçı kendi filtrelerini kullanır.

**Doğrulama:** TEST-2 parse’da `TEST SATIR BİR\nTEST SATIR İKİ`; `#DOVIZ` ve `OK` `invoiceNotes` içinde.

#### Madde 4 — Fatura açıklaması = ham XML/fatura notu (`f0a2439`)

**Kök neden:** Yazım bölüm 3 “Fatura açıklaması” HTML benzeri **şablon** üretiyordu:
1. Göndericiden uydurma `4. SATIRDAKİ ÜRÜNLER …'DEN TEDARİK EDİLMİŞTİR. VERGİ NO: …`
2. `packageInfo`’dan yeniden formatlı `TOPLAM N KAP · BRÜT KG: …`
XML’deki gerçek note (ör. `TOPLAM KAP:1`, `BANKA : …`, `#DOVIZ…`, `PEŞİN ÖDEME`, serbest satırlar) ya filtreleniyor ya da bu cümlelerle değiştiriliyordu — fatura/XML’de ne varsa o yazılmalıydı.

**Müdahale:**
- `frontend/src/api/adapters/buildFaturaAciklamasi.ts`
  - `formatInvoiceNotesAsAciklama` — note satırlarını temizleyip `\n` ile birleştirir (note içi LF korunur).
  - `buildFaturaAciklamasi` / `buildFaturaAciklamasiFromSummary` → **yalnız** bu ham döküm; tedarik/TOPLAM şablonu **üretilmez**.
  - `isTotalsOnlyAciklama` — eski şablon draft’ı (`^4. SATIRDAKİ … TEDARİK`) ve yalnız-TOPLAM satırını “ezilebilir” sayar; ham note hydrate olsun.
- `declarationAdapter.ts` / `invoiceSummaryToFieldOverlay` — açıklama kaynağı aynı builder.
- Unit: `buildFaturaAciklamasi.test.ts`, `invoiceSummaryOverlay.test.ts`.

**Doğrulama (yazım UI):** `IHR-2026-0011` → `TOPLAM KAP:1`, LF’li `TEST SATIR…`, `#DOVIZ…`, `OK`, `PEŞİN ÖDEME`; uydurma `4. SATIRDAKİ… VEKMAR… TEDARİK` **yok**.

#### UI bağ — kalem imalatçı ID → Evrim unvan (`6135b4e`)

**Kök neden:** Parse/extract `manufacturerNo`’yu doğru yazıyordu (örn. ASTOR `3216`, ELTAŞ `3401`). Yazım Kalemler kolonunda unvan `firmaAdByNo[id]` ile gösteriliyordu; bu map **yalnız gönderici eşleşince** dolduruluyordu. Göndericiden farklı satır imalatçılarında map boş → ekranda yalnız `I 3401` / `I 3216` (isim yok). `T 3206 – VEKMAR…` görünmesi gönderici olduğu içindi.

**Müdahale:**
- `frontend/src/pages/BeyannameYazim/ExportWritingPanel.tsx`
  - Kalemlerdeki sayısal `imalatci` ID’lerinden `firmaAdByNo`’da olmayanlar toplanır.
  - Her eksik ID için `GET /api/evrim-lookup/gonderen?q=<id>` (Evrim `searchEvrimGonderen` ID skorlu) → `unvan` `firmaAdByNo`’ya yazılır.
  - Gösterim: `ad ? `${id} – ${ad}` : id` (mevcut satır render’ı).
- API zaten vardı: `backend/.../evrimLookup.controller.ts` `getGonderen` + `evrimVeriTables.searchEvrimGonderen` / `getEvrimFirmaByNo`.

**Doğrulama (yazım UI):** `IHR-2026-0010` → `I 3216 – ASTOR ENERJİ…`, `I 3401 – ELTAŞ TRANSFORMATOR…`; gönderici satırları `T 3206 – VEKMAR…` aynı.

### 2.6 Doğrulama scriptleri

**Nasıl verify edildi (2026-12-02):**
1. Docker script: `liveVerifyMadde*.ts` (parse/extract + Evrim lookup).
2. **Site yolu:** API ile yeni talep + `E_INVOICE_XML` upload (Dosya Takip ile aynı endpoint) → idp-worker process → normalize → Beyanname Yazım UI.
   - Madde 2: `IHR-2026-0009` — kalem 2/5 `I 3212` (BARTEK); satır 9 `I —` (açıklamada yok, gönderen yok).
   - Madde 1: `IHR-2026-0010` (TEST-8+7) — `I 3216 – ASTOR…` ve `I 3401 – ELTAŞ…` (unvan bağından sonra).
   - Madde 3: `IHR-2026-0011` — extract’te LF + `#DOVIZ`/`OK` saklı.
   - Madde 4: aynı `0011` yazım açıklaması = ham notes (`f0a2439`); şablon yok.
   - UI bağ: `0010` dosyasında kod-only → `id – unvan` (`6135b4e`).
3. **Dikkat:** Kod değişince `idp-worker` restart edilmezse eski extract kalır; upload sonrası yanlış sonuç görülebilir. Reprocess: `POST …/documents/:id/process` + normalize.

```powershell
# Not / shipment kuralları
npx tsx backend/scripts/evrim-excel/verifyUblNoteShipmentRules.ts

# Encoding
npx tsx backend/scripts/ubl-ihracat/verifyUblXmlTextEncoding.ts

# Edge-case (Madde 1–3 birlikte, offline assert)
npx tsx backend/scripts/ubl-ihracat/verifyUblNoteManufacturerEdgeCases.ts

# Live (Docker backend + Evrim tablosu)
npx tsx backend/scripts/ubl-ihracat/liveVerifyMadde2Test9.ts
npx tsx backend/scripts/ubl-ihracat/liveVerifyMadde1Test7Test8.ts
npx tsx backend/scripts/ubl-ihracat/liveVerifyMadde3Test2.ts
```
Docker içinde: `docker compose -f compose.dev.yaml exec -T backend npx tsx …`

### 2.7 Bilinçli sınırlar
- Tedarikçiye özel `if (firma === …)` yok.
- Vision/LLM bu yolda yok.
- `backend/src/modules/ubl-ihracat/` çıktı (unsigned UBL export); girdi parser’ı `extraction/ubl/` altında.
- Fatura açıklaması = ham `invoiceNotes` (şablon yok). Kap/kilo alanları ayrı form alanlarında; açıklamaya yeniden formatlanmaz.

---

## 3. Ayarlar › İhracat Excel Aktarımı (K / W)

### 3.1 Feature özeti
UI: **Ayarlar → İhracat Excel Aktarımı** (`excel-ayar` sekmesi).

| Bölüm | Ne zaman uygulanır | Excel |
|---|---|---|
| **Genel Değerler** | O taşıma şekli için müşteriye özel kural yoksa → tüm müşteriler | K + W |
| **Müşteriye özel** | Evrim gönderen no + taşıma şekli eşleşirse (öncelikli) | K + W |

- **K kolonu (kap cinsi):** `fatura` → satır/fatura packageType (Evrim koduna map); `sabit` → ayardaki kap kodu (örn. `1A`, `1B`).
- **W kolonu (ambalaj / kap marka):** ayardaki serbest metin; boşsa yazılmaz.
- Öncelik: **müşteri kuralı > genel kural > kural yok** (K faturadan, W boş).

### 3.2 Nereye bakmalı

| Katman | Dosya |
|---|---|
| UI | `frontend/src/pages/Ayarlar/ExcelAyarTab.tsx` |
| Ayarlar kabuğu | `frontend/src/pages/Ayarlar/index.tsx` (`excel-ayar`) |
| FE API | `frontend/src/api/ihracatExcelAyarApi.ts` |
| BE route | `backend/src/modules/ihracat-excel-ayar/ihracatExcelAyar.routes.ts` → `/api/ihracat-excel-ayar` |
| Resolve + CRUD | `backend/src/modules/ihracat-excel-ayar/ihracatExcelAyar.service.ts` |
| Tipler | `…/ihracatExcelAyar.types.ts` |
| Model | `…/ihracatExcelAyar.model.ts` |
| Excel satır yazımı | `backend/src/modules/evrim-excel/declarationWorkbook.ts` (`packageType`=K, `packageBrand`=W) |
| İndirme sınırı | `backend/src/modules/declaration-exports/declarationExport.service.ts` → `exportDeclarationWorkbook` |
| FE indirme | `downloadDeclarationExcel` → `/api/declarations/:id/exports/declaration-excel` |

### 3.3 Resolve mantığı (`resolveKapAmbalajForExport`)
Girdi:
- `companyId`
- `gonderenNo` — yazımdaki **Gönderici Evrim No** (draft) yoksa VKN → Evrim firma lookup
- `tasimaSekli` — yazım `transport.mode` veya dosya `operation.transportMode`

`normalizeTasimaSekli`: `karayolu` ↔ `Karayolu`, `havayolu` ↔ `Havayolu`, …  
(Eşleşmezse kural bulunamazdı; 2026-11-29 fix.)

### 3.4 Evrim Excel kolonları (ilgili olanlar)
Kaynak: `declarationWorkbook.ts` yorumları.

| Kolon | Alan | Ayardan mı? |
|---|---|---|
| K | Kap cinsi | Evet (`kapKaynak` / `kapSabit`) |
| W | Kap marka / ambalaj | Evet (`ambalaj`) |
| D / I / P / … | Birim, menşe, imalatçı… | Hayır — normalize + Evrim tabloları |

Ekranda ham metin (`PALET`, `TÜRKİYE`); Excel’de Evrim kodu. Tedarikçi özel dal yok.

### 3.5 Doğrulama
```powershell
npx tsx backend/scripts/ihracat-excel-ayar/verifyIhracatExcelAyar.ts
npx tsx backend/scripts/evrim-excel/verifyDeclarationWorkbook.ts
```

Canlı kontrol (özet):
1. Ayarlar’da Genel: Karayolu → sabit kap + ambalaj metni kaydet.
2. İsteğe bağlı: müşteri Evrim ID + taşıma için ayrı K/W.
3. Beyanname yazımda gönderici Evrim No + taşıma şekli doğru olsun.
4. Excel indir → satırda **K** ve **W** beklenen değer.
5. Backend kod değiştiyse `docker compose -f compose.dev.yaml restart backend` (tsx watch bazen Windows volume’u kaçırır).

---

## 4. İkisinin kesişimi (sık soru)

| Soru | Cevap |
|---|---|
| XML’deki kap, Excel K’ye gider mi? | Kural `kapKaynak=fatura` ise evet (map’lenmiş kod). `sabit` ise ayar kazanır. |
| XML note’taki “66 PALET”, ayarı ezer mi? | Normalize / packageInfo’ya girebilir; Excel’de sabit kural varsa K yine ayardan gelir. |
| W XML’den mi gelir? | Hayır — yalnızca Ayarlar `ambalaj` (veya boş). |
| PDF-only beyanname? | Excel ayarları yine çalışır; XML şart değil. |
| UBL export (`ubl-ihracat`) bu ayarları kullanır mı? | Hayır — K/W yalnızca Evrim **XLSX** workbook yolunda. |

---

## 5. Hızlı “bug burada mı?” kontrol listesi

1. **XML yanlış / eksik alan** → `ublIhracatInvoice.parser.ts` + `ublIhracatNoteRules.ts` + `invoiceXml.extractor.ts`
2. **XML var ama PDF kazanıyor** → `sourcePriority.rules.ts` / F6 resolution
3. **Yazımda XML chip boş** → `invoiceSummary.ts` + `document.service` (listDocuments / document-summaries)
4. **Fatura açıklaması uydurma / şablon** → `buildFaturaAciklamasi.ts` (ham `invoiceNotes` olmalı; Madde 4)
5. **Kalemde imalatçı yalnız kod, unvan yok** → `ExportWritingPanel` `firmaAdByNo` + `/api/evrim-lookup/gonderen?q=<id>` (parse OK olabilir)
6. **Excel K/W yanlış veya boş** → önce Ayarlar kaydı; sonra `resolveKapAmbalajForExport` (gönderen no + taşıma normalize); sonra `declarationWorkbook.ts`
7. **Kod değişti, Excel eski** → backend restart; XML extract eskiyse `idp-worker` restart + reprocess

---

## 6. İlgili commit ipuçları (tarihçe)
- UBL parse + Evrim kolon / note promote: `c585aa8`, `a6f8549`, `3bfd5ba`, `33244e6`
- Excel ayar UI / menşe-kap: `d8baeee`, `0f669d1`, …
- K/W export + `karayolu` normalize + draft Evrim ID: `3da303e`
- Note VE-list + globalTax kes: `0c2279a`; TR note yoksa gönderen fallback kaldır (yalnız `I —`)
- Extract’te belge-yerel imalatçı + VKN lookup: `fa48390`
- Note LF + `#DOVIZ`/`OK` saklama: `4258268`
- Fatura açıklaması ham `invoiceNotes` (şablon kaldır, Madde 4): `f0a2439`
- Yazımda kalem imalatçı ID → Evrim unvan bağ: `6135b4e`
