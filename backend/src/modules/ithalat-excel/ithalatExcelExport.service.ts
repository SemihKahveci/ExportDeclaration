import mongoose from "mongoose";
import { HttpError } from "../../common/middlewares/errorHandler.js";
import { DeclarationModel } from "../declarations/declaration.model.js";
import { isIthalatOperationType } from "../material-records/importMaterialGtipResolver.js";
import type { NormalizedDeclaration } from "../normalization/normalizedDeclaration.types.js";
import { buildIthalatDeclarationWorkbook } from "./declarationWorkbook.js";

export type IthalatExcelExportResult =
  | { ready: false; issues: Array<{ code: string; message: string }> }
  | { ready: true; buffer: Buffer; filename: string; rowCount: number };

function safeFilenamePart(value: string | undefined): string {
  const cleaned = (value ?? "beyanname").trim().replace(/[^a-zA-Z0-9._-]+/g, "-");
  return cleaned || "beyanname";
}

export async function exportIthalatDeclarationWorkbook(
  companyId: mongoose.Types.ObjectId,
  declarationId: string
): Promise<IthalatExcelExportResult> {
  if (!mongoose.isValidObjectId(declarationId)) throw new HttpError(400, "Geçersiz beyanname id.");

  const declaration = await DeclarationModel.findOne({ _id: declarationId, companyId });
  if (!declaration) throw new HttpError(404, "Beyanname bulunamadı.");
  if (!isIthalatOperationType(declaration.operation?.operationType)) {
    throw new HttpError(409, "İthalat Excel yalnız ithalat dosyaları için üretilir.");
  }
  if (!declaration.normalizedData) throw new HttpError(409, "Beyanname henüz normalize edilmemiş.");

  const normalized = declaration.normalizedData as NormalizedDeclaration;
  if ((normalized.goodsLines ?? []).length === 0) {
    return {
      ready: false,
      issues: [{ code: "NO_GOODS_LINES", message: "İthalat Excel için kalem satırı yok." }],
    };
  }

  const workbook = buildIthalatDeclarationWorkbook(normalized);
  const refName = safeFilenamePart(
    declaration.operation?.ref || normalized.header?.invoiceNo || "ithalat"
  );
  return {
    ready: true,
    buffer: workbook.buffer,
    filename: `${refName}_ithalat_evrim.xlsx`,
    rowCount: workbook.rowCount,
  };
}
