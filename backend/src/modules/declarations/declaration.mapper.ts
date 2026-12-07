import type { DeclarationDoc, OperationMetaDoc } from "./declaration.model.js";

export interface OperationMetaDto {
  ref: string;
  customerId?: string;
  customerName: string;
  customerCity: string;
  fileStatus: string;
  operationType: string;
  isArchived: boolean;
  transportMode: string | null;
  line: string | null;
  declarationNo: string | null;
  tescilNo: string | null;
  assigneeName: string | null;
  escalation: boolean;
  missingDocuments: string[];
  lastActivity: string;
  closedAt: string | null;
  receivedAt: string;
  cutoffAt: string | null;
  tescilStatus: string | null;
  tescilRisk: string;
  hasSecondNotif: boolean;
  tescilDays: number;
  kapanisStatus: string | null;
  tescilDurumu: string;
  kapanicDurumu: string;
  mailRecipient: string;
  mailSubject: string;
  mailBody: string;
  holdPreviousStatus: string;
  holdNote: string;
  returnNotice: string;
  gondericiNo: number | null;
  gondericiAdi: string | null;
  workflowHistory: Array<{ action:string; fromStatus:string; toStatus:string; actorUserId:string; override:boolean; reason?:string; at:string }>;
}

export interface DeclarationDto {
  _id: string;
  companyId: string;
  status: string;
  operation?: OperationMetaDto;
  normalizedData?: unknown;
  sourceTrace?: DeclarationDoc["sourceTrace"];
  generatedXmlPath?: string;
  approvalWorkflow?: {
    status: "FIRST_PENDING" | "SECOND_PENDING" | "APPROVED" | "RETURNED";
    requiresSecondApproval: boolean;
    note: string;
    history: Array<{ action:string; fromStatus:string; toStatus:string; actorUserId:string; note?:string; at:string }>;
    updatedAt: string | null;
  };
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

function toIso(d: Date | string | undefined | null): string | null {
  if (!d) return null;
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toOperationDto(op?: OperationMetaDoc): OperationMetaDto | undefined {
  if (!op) return undefined;
  return {
    ref: op.ref,
    customerId: op.customerId,
    customerName: op.customerName ?? "—",
    customerCity: op.customerCity ?? "—",
    fileStatus: op.fileStatus ?? "yeni-talep",
    operationType: op.operationType ?? "ihracat",
    isArchived: Boolean(op.isArchived),
    transportMode: op.transportMode ?? null,
    line: op.line ?? null,
    declarationNo: op.declarationNo ?? null,
    tescilNo: op.tescilNo ?? null,
    assigneeName: op.assigneeName ?? null,
    escalation: Boolean(op.escalation),
    missingDocuments: op.missingDocuments ?? [],
    lastActivity: op.lastActivity ?? "Oluşturuldu",
    closedAt: toIso(op.closedAt),
    receivedAt: toIso(op.receivedAt) ?? new Date().toISOString(),
    cutoffAt: toIso(op.cutoffAt),
    tescilStatus: op.tescilStatus ?? null,
    tescilRisk: op.tescilRisk ?? "",
    hasSecondNotif: Boolean(op.hasSecondNotif),
    tescilDays: op.tescilDays ?? 0,
    kapanisStatus: op.kapanisStatus ?? null,
    tescilDurumu: op.tescilDurumu ?? "",
    kapanicDurumu: op.kapanicDurumu ?? "",
    mailRecipient: op.mailRecipient ?? "",
    mailSubject: op.mailSubject ?? "",
    mailBody: op.mailBody ?? "",
    holdPreviousStatus: op.holdPreviousStatus ?? "",
    holdNote: op.holdNote ?? "",
    returnNotice: op.returnNotice ?? "",
    gondericiNo: (() => {
      if (op.gondericiNo == null || op.gondericiNo === ("" as unknown)) return null;
      const n = Number(op.gondericiNo);
      return Number.isFinite(n) && n > 0 ? n : null;
    })(),
    gondericiAdi: op.gondericiAdi?.trim() ? op.gondericiAdi : null,
    workflowHistory: (op.workflowHistory ?? []).map((h) => ({
      action: h.action,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      actorUserId: h.actorUserId ? String(h.actorUserId) : "",
      override: Boolean(h.override),
      reason: h.reason ?? "",
      at: toIso(h.at) ?? new Date(0).toISOString()
    }))
  };
}

export function toDeclarationDto(doc: DeclarationDoc | Record<string, unknown>): DeclarationDto {
  const d = doc as DeclarationDoc & { _id: { toString(): string }; companyId: { toString(): string } };
  return {
    _id: String(d._id),
    companyId: String(d.companyId),
    status: d.status,
    operation: toOperationDto(d.operation),
    normalizedData: d.normalizedData,
    sourceTrace: d.sourceTrace,
    generatedXmlPath: d.generatedXmlPath,
    approvalWorkflow: d.approvalWorkflow ? {
      status: d.approvalWorkflow.status ?? "FIRST_PENDING",
      requiresSecondApproval: Boolean(d.approvalWorkflow.requiresSecondApproval),
      note: d.approvalWorkflow.note ?? "",
      history: (d.approvalWorkflow.history ?? []).map((h) => ({
        action: h.action,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        actorUserId: String(h.actorUserId),
        note: h.note ?? "",
        at: toIso(h.at) ?? new Date(0).toISOString()
      })),
      updatedAt: toIso(d.approvalWorkflow.updatedAt)
    } : undefined,
    createdBy: d.createdBy ? String(d.createdBy) : undefined,
    createdAt: toIso(d.createdAt) ?? undefined,
    updatedAt: toIso(d.updatedAt) ?? undefined
  };
}
