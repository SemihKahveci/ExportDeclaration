import dotenv from "dotenv";
import path from "node:path";

dotenv.config();

const defaultParserDir = path.join(process.cwd(), "backend", "scripts", "invoice_parser");

function bool(v: string | undefined, fallback = false): boolean {
  if (v === undefined || v === "") return fallback;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}

function num(v: string | undefined, fallback: number): number {
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function splitCsv(v: string | undefined): string[] {
  return (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function defaultPythonBin(): string {
  return process.platform === "win32" ? "python" : "python3";
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: num(process.env.PORT, 3000),
  mongoUri: process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/export_declaration",
  uploadDir: process.env.UPLOAD_DIR ?? "uploads",
  jsonBodyLimit: process.env.JSON_BODY_LIMIT ?? "2mb",
  /**
   * Virgülle ayrılmış izinli kökler (CORS_ORIGIN). Boş dizi → tarayıcı Origin reddedilir.
   * Eski anahtar CORS_ORIGINS hâlâ okunur (geriye dönük).
   */
  corsAllowedOrigins: splitCsv(process.env.CORS_ORIGIN ?? process.env.CORS_ORIGINS),

  /** Python fatura parser (PaddleOCR / PyMuPDF) */
  invoiceParserEnabled: bool(process.env.INVOICE_PARSER_ENABLED),
  invoiceParserPython: process.env.INVOICE_PARSER_PYTHON ?? defaultPythonBin(),
  invoiceParserDir: process.env.INVOICE_PARSER_DIR ?? defaultParserDir,
  invoiceParserTimeoutMs: num(process.env.INVOICE_PARSER_TIMEOUT_MS, 10 * 60 * 1000),
  ocrIdleTimeoutMs: num(process.env.OCR_IDLE_TIMEOUT_MS, 2 * 60 * 1000),
  ocrTotalTimeoutMs: num(process.env.OCR_TOTAL_TIMEOUT_MS, 15 * 60 * 1000),
  ocrBatchSize: Math.max(1, Math.floor(num(process.env.OCR_BATCH_SIZE, 10))),
  licenseEnabled: bool(process.env.LICENSE_ENABLED, false),

  authJwtSecret: process.env.AUTH_JWT_SECRET ?? "dev-only-change-this-auth-secret-at-least-32-chars",
  authCookieName: process.env.AUTH_COOKIE_NAME ?? "export_decl_session",
  // Release paketleri HTTP (localhost/LAN) ile açılır; Secure cookie oturumu düşürür.
  // AUTH_COOKIE_SECURE=true ile zorla açılabilir. Varsayılan: production'da false değilse env'e bak.
  authCookieSecure: (() => {
    const raw = process.env.AUTH_COOKIE_SECURE?.trim().toLowerCase();
    if (raw === "true" || raw === "1") return true;
    if (raw === "false" || raw === "0") return false;
    return false;
  })(),
  authSessionHours: num(process.env.AUTH_SESSION_HOURS, 12),
  superAdminEmail: process.env.SUPERADMIN_EMAIL ?? "",
  superAdminPassword: process.env.SUPERADMIN_PASSWORD ?? "",
  superAdminName: process.env.SUPERADMIN_NAME ?? "Süper Admin",
  installationCompanyId: process.env.INSTALLATION_COMPANY_ID ?? "",

  redisUrl: process.env.REDIS_URL ?? "redis://redis:6379",  
  idpWorkerConcurrency: num(process.env.IDP_WORKER_CONCURRENCY, 2),
  idpJobAttempts: num(process.env.IDP_JOB_ATTEMPTS, 3),
  idpJobBackoffMs: num(process.env.IDP_JOB_BACKOFF_MS, 5000),
  idpProcessorVersion: process.env.IDP_PROCESSOR_VERSION ?? "foundation-1",

  // LLM resolve provider. Disabled by default; runtime must opt in explicitly.
  llmEnabled: bool(process.env.LLM_ENABLED, false),
  llmBaseUrl: process.env.LLM_BASE_URL ?? "",
  llmApiKey: process.env.LLM_API_KEY ?? "",
  llmModel: process.env.LLM_MODEL ?? "Qwen3",
  llmTimeoutMs: num(process.env.LLM_TIMEOUT_MS, 120000),
  // Vision invoice extraction is an explicit capability gate. A text-only LLM
  // must never make the product believe PAGE_IMAGE extraction is available.
  llmVisionEnabled: bool(process.env.LLM_VISION_ENABLED, false),
  llmVisionModel: process.env.LLM_VISION_MODEL ?? "",
  // Vision inference can be materially slower than text-only LLM calls. Keep
  // its budget explicit so PAGE_IMAGE work is not silently governed by the
  // generic text timeout.
  llmVisionTimeoutMs: num(process.env.LLM_VISION_TIMEOUT_MS, num(process.env.LLM_TIMEOUT_MS, 120000)),
  // Per-attempt guardrail. Keep this separate from the broader vision budget so a
  // wedged local runtime cannot hold a worker slot for 30 minutes.
  llmVisionAttemptTimeoutMs: Math.max(1000, Math.floor(num(process.env.LLM_VISION_ATTEMPT_TIMEOUT_MS, 5 * 60 * 1000))),
  llmVisionConcurrency: Math.max(1, Math.floor(num(process.env.LLM_VISION_CONCURRENCY, 1))),
  // Keep the primary Vision request close to the proven pre-8.24 runtime budget.
  // Foundation 8 no longer injects the full specialist skill corpus into every page prompt;
  // the shared invoiceExtractionSkill remains the semantic instruction source.
  llmVisionNumCtx: Math.max(8192, Math.floor(num(process.env.LLM_VISION_NUM_CTX, 8192))),
  llmVisionNumPredict: Math.max(2048, Math.floor(num(process.env.LLM_VISION_NUM_PREDICT, 4096))),
  llmVisionMaxPages: Math.max(1, Math.floor(num(process.env.LLM_VISION_MAX_PAGES, 12))),
  llmVisionMaxImageBytes: Math.max(256 * 1024, Math.floor(num(process.env.LLM_VISION_MAX_IMAGE_BYTES, 8 * 1024 * 1024))),
  // Foundation 8 specialist execution is shadow-only and opt-in. Keep disabled by default.
  foundation8ShadowModelEnabled: bool(process.env.FOUNDATION8_SHADOW_MODEL_ENABLED, false),
  // Bounded text specialists remain available only as an explicit experiment/recovery lane.
  // They are disabled by default so the normal path never swaps Qwen-VL <-> Qwen3 on Spark.
  foundation8TextSpecialistsEnabled: bool(process.env.FOUNDATION8_TEXT_SPECIALISTS_ENABLED, false),
  // Text-only model used by Foundation 8 bounded specialists. Kept separate from the vision model.
  foundation8SpecialistModel: process.env.FOUNDATION8_SPECIALIST_MODEL?.trim() || process.env.LLM_MODEL || "Qwen3",
  foundation8SpecialistNumCtx: Math.max(16384, Math.floor(num(process.env.FOUNDATION8_SPECIALIST_NUM_CTX, 32768))),
  foundation8SpecialistNumPredict: Math.max(4096, Math.floor(num(process.env.FOUNDATION8_SPECIALIST_NUM_PREDICT, 12288))),
  foundation8ReconciledPromotionEnabled: bool(process.env.FOUNDATION8_RECONCILED_PROMOTION_ENABLED, false),
  
  superAdminResetPassword: bool(process.env.SUPERADMIN_RESET_PASSWORD, false),
  
  licenseFilePath:
    process.env.LICENSE_FILE_PATH ??
    path.join(process.cwd(), "licenses", "license.json"),

  licensePublicKeyPath:
    process.env.LICENSE_PUBLIC_KEY_PATH ??
    path.join(process.cwd(), "backend", "license", "public-key.pem"),

  installationIdPath:
    process.env.INSTALLATION_ID_PATH ??
    path.join(process.cwd(), "license-data", "installation-id.txt"),
    mailEnabled: bool(process.env.MAIL_ENABLED),

    /**
     * Mail taşıyıcı: `graph` | `smtp` | `auto`.
     * `auto` → Graph kimlik bilgileri doluysa Graph, değilse SMTP.
     */
    mailProvider: (process.env.MAIL_PROVIDER ?? "auto").trim().toLowerCase(),

    smtpHost: process.env.SMTP_HOST ?? "",
    smtpPort: num(process.env.SMTP_PORT, 587),
    smtpSecure: bool(process.env.SMTP_SECURE),
    smtpUser: process.env.SMTP_USER ?? "",
    smtpPass: (process.env.SMTP_PASS ?? "").replace(/\s+/g, ""),

    /** Entra ID (Azure AD) app registration — Microsoft Graph client credentials. */
    msGraphTenantId: (process.env.MS_GRAPH_TENANT_ID ?? "").trim(),
    msGraphClientId: (process.env.MS_GRAPH_CLIENT_ID ?? "").trim(),
    msGraphClientSecret: (process.env.MS_GRAPH_CLIENT_SECRET ?? "").trim(),
    /** Graph ile gönderen mailbox UPN (örn. adel360@adelgumruk.com). Boşsa MAIL_FROM. */
    msGraphSender: (process.env.MS_GRAPH_SENDER ?? "").trim(),

    mailFrom: process.env.MAIL_FROM ?? "",
    mailFromName: process.env.MAIL_FROM_NAME ?? "Export Declaration",
    newUserNotifyEmail: process.env.NEW_USER_NOTIFY_EMAIL ?? "serdarkahveci88@gmail.com",
} as const;
