/** Yazım UI / Excel indirme için operationType lane. Rejim koduna bakılmaz. */

export function normalizeOperationType(value: string | null | undefined): string {
  return String(value ?? "").trim().toLocaleLowerCase("tr-TR");
}

export function isImportOperation(operationType: string | null | undefined): boolean {
  const op = normalizeOperationType(operationType);
  return op === "ithalat" || op === "import";
}

export function isExportOperation(operationType: string | null | undefined): boolean {
  const op = normalizeOperationType(operationType);
  // Boş = mevcut varsayılan ihracat davranışı (UBL/legacy dosyalar).
  return op === "" || op === "ihracat" || op === "export";
}
