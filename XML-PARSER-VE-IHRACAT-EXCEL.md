# XML Parser + İhracat Excel Ayarları

Son güncelleme: 2026-11-30  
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

| Madde | Senaryo | Davranış | Fixture / verify |
|---|---|---|---|
| **2** | Note’ta `… VE …` + satır no listesi; unvan 80+ karakter | Liste satırlarına lokal imalatçı; diğer TR satırlara `globalTax` **yayılmaz** | `TEST-9-*.xml` → `liveVerifyMadde2.ts` |
| **1** | Aynı beyannamede birden fazla XML, her birinde kendi imalatçı notu | Extract’te belge-yerel satır no; stack merge önceki atamaları ezmez; VKN lookup extract’te | `TEST-7` + `TEST-8` → `liveVerifyMadde1.ts` |
| **3** | Note’ta satır sonu + `#DOVIZ` / `OK` satırları | Parser LF korur; `#DOVIZ…` / yalnız `OK` şablona girmez; diğer serbest notlar `faturaAciklamasi` sonuna eklenir | `TEST-2-*.xml` → `liveVerifyMadde3.ts` |

Kod: `ublIhracatNoteRules.ts` (`extractSatirManufacturerAssignments`), `invoiceXml.extractor.ts` (VKN lookup), `ublIhracatInvoice.parser.ts` (`normalizeInvoiceNoteText`), `buildFaturaAciklamasi.ts` (`freeFormInvoiceNotes`).

### 2.6 Doğrulama scriptleri
```powershell
# Not / shipment kuralları
npx tsx backend/scripts/evrim-excel/verifyUblNoteShipmentRules.ts

# Encoding
npx tsx backend/scripts/ubl-ihracat/verifyUblXmlTextEncoding.ts

# Edge-case (Madde 1–3 birlikte)
npx tsx backend/scripts/ubl-ihracat/verifyUblNoteManufacturerEdgeCases.ts

# Live (Docker backend; phase=all hepsini çalıştırır)
npx tsx backend/scripts/ubl-ihracat/liveVerifyMadde2.ts
npx tsx backend/scripts/ubl-ihracat/liveVerifyMadde1.ts
npx tsx backend/scripts/ubl-ihracat/liveVerifyMadde3.ts
```
Docker içinde: `docker compose -f compose.dev.yaml exec -T backend npx tsx …`

### 2.7 Bilinçli sınırlar
- Tedarikçiye özel `if (firma === …)` yok.
- Vision/LLM bu yolda yok.
- `backend/src/modules/ubl-ihracat/` çıktı (unsigned UBL export); girdi parser’ı `extraction/ubl/` altında.
- `#DOVIZ` / yalnız `OK` note satırları fatura açıklama şablonuna **bilinçli** alınmaz; diğer serbest note satırları eklenir.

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
4. **Excel K/W yanlış veya boş** → önce Ayarlar kaydı; sonra `resolveKapAmbalajForExport` (gönderen no + taşıma normalize); sonra `declarationWorkbook.ts`
5. **Kod değişti, Excel eski** → backend restart

---

## 6. İlgili commit ipuçları (tarihçe)
- UBL parse + Evrim kolon / note promote: `c585aa8`, `a6f8549`, `3bfd5ba`, `33244e6`
- Excel ayar UI / menşe-kap: `d8baeee`, `0f669d1`, …
- K/W export + `karayolu` normalize + draft Evrim ID: `3da303e`
- Note VE-list + globalTax kes: `0c2279a`
- Extract’te belge-yerel imalatçı + VKN lookup: `fa48390`
- Note LF + `#DOVIZ`/`OK` açıklamada: `4258268`
