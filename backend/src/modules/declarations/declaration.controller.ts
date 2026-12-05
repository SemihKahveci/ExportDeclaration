import type { Request, Response } from "express";
import {
  createDeclaration,
  getDeclaration,
  getGeneratedXmlPath,
  listDeclarations,
  patchDeclaration,
  runExtraction,
  runGenerateXml,
  runNormalize,
  runValidate
} from "./declaration.service.js";
import { parseDeclarationListScope } from "./declarationListScope.js";
import { transitionApprovalWorkflow } from "./declarationWorkflow.service.js";
import { transitionPreparationWorkflow } from "./declarationPreparationWorkflow.service.js";
import { transitionWritingWorkflow } from "./declarationWritingWorkflow.service.js";
import { transitionRegistrationWorkflow } from "./declarationRegistrationWorkflow.service.js";
import { transitionClosureWorkflow } from "./declarationClosureWorkflow.service.js";
import { transitionFileHold } from "./declarationHold.service.js";
import { listCompanyDocumentSummaries, listCompanyParseStatuses } from "../documents/document.service.js";
import fs from "node:fs/promises";
import {
  exportDeclarationAsEvrimExcel,
  exportDeclarationAsUnsignedUblIhracat,
  exportDeclarationWorkbook,
  type EvrimExcelExportInput,
  type UblIhracatExportInput
} from "../declaration-exports/declarationExport.service.js";
import { DeclarationModel } from "./declaration.model.js";
import { gtipFaultsCsv, listDeclarationGtipFaults } from "./customerGtip.service.js";
import { HttpError } from "../../common/middlewares/errorHandler.js";
import mongoose from "mongoose";

export async function postDeclaration(req: Request, res: Response): Promise<void> {
  const companyId = req.auth!.operationalCompanyId;
  const created = await createDeclaration(companyId, req.auth!.userId, req.body ?? {});
  res.status(201).json({ ok: true, data: created });
}

export async function getDeclarations(req: Request, res: Response): Promise<void> {
  const auth = req.auth!;
  const scope = parseDeclarationListScope(req.query.scope, auth.role, auth.systemRole);
  const list = await listDeclarations(auth.operationalCompanyId, {
    scope,
    userId: auth.userId,
    userName: auth.name,
    operationTypes: auth.operationTypes
  });
  res.json({ ok: true, data: list });
}

export async function getDeclarationParseStatuses(req: Request, res: Response): Promise<void> {
  const data = await listCompanyParseStatuses(req.auth!.operationalCompanyId);
  res.json({ ok: true, data });
}

export async function getDeclarationDocumentSummaries(req: Request, res: Response): Promise<void> {
  const data = await listCompanyDocumentSummaries(req.auth!.operationalCompanyId);
  res.json({ ok: true, data });
}

export async function getDeclarationById(req: Request, res: Response): Promise<void> {
  const row = await getDeclaration(req.auth!.operationalCompanyId, req.params.id!);
  res.json({ ok: true, data: row });
}

export async function getDeclarationGtipFaults(req: Request, res: Response): Promise<void> {
  const companyId = req.auth!.operationalCompanyId;
  const id = req.params.id!;
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Geçersiz beyanname id.");
  const declaration = await DeclarationModel.findOne({ _id: id, companyId });
  if (!declaration) throw new HttpError(404, "Beyanname bulunamadı.");
  const faults = await listDeclarationGtipFaults(declaration);
  if (String(req.query.format ?? "").toLowerCase() === "csv") {
    const csv = gtipFaultsCsv(faults);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="gtip-eksik-${id}.csv"`);
    res.send("\uFEFF" + csv);
    return;
  }
  res.json({ ok: true, data: { faults } });
}

export async function patchDeclarationById(req: Request, res: Response): Promise<void> {
  const updated = await patchDeclaration(req.auth!.operationalCompanyId, req.params.id!, req.body ?? {});
  res.json({ ok: true, data: updated });
}

export async function postExtract(req: Request, res: Response): Promise<void> {
  const data = await runExtraction(req.auth!.operationalCompanyId, req.params.id!);
  res.json({ ok: true, data });
}

export async function postNormalize(req: Request, res: Response): Promise<void> {
  const data = await runNormalize(req.auth!.operationalCompanyId, req.params.id!);
  res.json({ ok: true, data });
}

export async function postValidate(req: Request, res: Response): Promise<void> {
  const result = await runValidate(req.auth!.operationalCompanyId, req.params.id!);
  res.json({ ok: true, data: result });
}

export async function postGenerateXml(req: Request, res: Response): Promise<void> {
  const out = await runGenerateXml(req.auth!.operationalCompanyId, req.params.id!);
  res.json({ ok: true, data: out });
}

export async function getDownloadXml(req: Request, res: Response): Promise<void> {
  const filePath = await getGeneratedXmlPath(req.auth!.operationalCompanyId, req.params.id!);
  const buf = await fs.readFile(filePath);
  res.setHeader("Content-Type", "application/xml");
  res.setHeader("Content-Disposition", `attachment; filename="beyanname.xml"`);
  res.send(buf);
}

export async function postExportEvrimExcel(req: Request, res: Response): Promise<void> {
  const result = await exportDeclarationAsEvrimExcel(
    req.auth!.operationalCompanyId,
    req.params.id!,
    (req.body ?? {}) as EvrimExcelExportInput
  );

  if (!result.ready) {
    res.status(409).json({
      ok: false,
      code: "EXPORT_NOT_READY",
      issues: result.issues
    });
    return;
  }

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
  res.setHeader("X-Export-Row-Count", String(result.rowCount));
  res.send(result.buffer);
}

export async function postExportDeclarationWorkbook(req: Request, res: Response): Promise<void> {
  const result = await exportDeclarationWorkbook(req.auth!.operationalCompanyId, req.params.id!);
  if (!result.ready) {
    res.status(409).json({ ok: false, code: "EXPORT_NOT_READY", issues: result.issues });
    return;
  }
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
  res.setHeader("X-Export-Row-Count", String(result.rowCount));
  res.send(result.buffer);
}

export async function postExportIthalatDeclarationWorkbook(req: Request, res: Response): Promise<void> {
  const { exportIthalatDeclarationWorkbook } = await import("../ithalat-excel/ithalatExcelExport.service.js");
  const result = await exportIthalatDeclarationWorkbook(req.auth!.operationalCompanyId, req.params.id!);
  if (!result.ready) {
    res.status(409).json({ ok: false, code: "IMPORT_EXPORT_NOT_READY", issues: result.issues });
    return;
  }
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
  res.setHeader("X-Export-Row-Count", String(result.rowCount));
  res.send(result.buffer);
}

export async function postExportUblIhracat(req: Request, res: Response): Promise<void> {
  const result = await exportDeclarationAsUnsignedUblIhracat(
    req.auth!.operationalCompanyId,
    req.params.id!,
    (req.body ?? {}) as UblIhracatExportInput
  );

  if (!result.ready) {
    res.status(409).json({
      ok: false,
      code: "EXPORT_NOT_READY",
      issues: result.issues
    });
    return;
  }

  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
  res.setHeader("X-Export-Row-Count", String(result.lineCount));
  res.setHeader("X-UBL-Profile", result.profileId);
  res.setHeader("X-UBL-Signed", String(result.signed));
  res.send(result.buffer);
}

export async function postApprovalWorkflowTransition(req: Request, res: Response): Promise<void> {
  const data=await transitionApprovalWorkflow(
    req.auth!.operationalCompanyId,
    req.params.id!,
    req.auth!.userId,
    req.body??{}
  );
  res.json({ok:true,data});
}

export async function postPreparationWorkflowTransition(req: Request, res: Response): Promise<void> {
  const data=await transitionPreparationWorkflow(req.auth!.operationalCompanyId,req.params.id!,req.auth!.userId,req.body??{});
  res.json({ok:true,data});
}

export async function postWritingWorkflowTransition(req: Request, res: Response): Promise<void> {
  const data=await transitionWritingWorkflow(req.auth!.operationalCompanyId,req.params.id!,req.auth!.userId,req.body??{});
  res.json({ok:true,data});
}

export async function postRegistrationWorkflowTransition(req: Request, res: Response): Promise<void> {
  const data=await transitionRegistrationWorkflow(req.auth!.operationalCompanyId,req.params.id!,req.auth!.userId,req.body??{});
  res.json({ok:true,data});
}

export async function postClosureWorkflowTransition(req: Request, res: Response): Promise<void> {
  const data=await transitionClosureWorkflow(req.auth!.operationalCompanyId,req.params.id!,req.auth!.userId,req.body??{});
  res.json({ok:true,data});
}

export async function postFileHoldTransition(req: Request, res: Response): Promise<void> {
  const data = await transitionFileHold(
    req.auth!.operationalCompanyId,
    req.params.id!,
    req.auth!.userId,
    req.body ?? {}
  );
  res.json({ ok: true, data });
}
