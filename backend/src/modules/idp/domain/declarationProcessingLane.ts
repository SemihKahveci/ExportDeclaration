/**
 * Declaration işlem şeridi (lane).
 * İhracat UBL/Vision knowledge ile ithalat extract birbirine karışmasın diye
 * operationType erken ayrılır.
 */
export const DeclarationProcessingLane = {
  IHRACAT: "ihracat",
  ITHALAT: "ithalat",
  OTHER: "other",
} as const;

export type DeclarationProcessingLaneValue =
  (typeof DeclarationProcessingLane)[keyof typeof DeclarationProcessingLane];

export function resolveDeclarationProcessingLane(
  operationType: string | null | undefined
): DeclarationProcessingLaneValue {
  const raw = String(operationType ?? "").trim().toLowerCase();
  if (raw === "ithalat" || raw === "import") return DeclarationProcessingLane.ITHALAT;
  if (raw === "ihracat" || raw === "export" || raw === "") return DeclarationProcessingLane.IHRACAT;
  if (raw === "transit" || raw === "antrepo") return DeclarationProcessingLane.OTHER;
  // Bilinmeyen tipler güvenli tarafta ihracat varsayılanına düşmesin; other = özel kurallar yok.
  return DeclarationProcessingLane.OTHER;
}

export function isIhracatProcessingLane(lane: DeclarationProcessingLaneValue): boolean {
  return lane === DeclarationProcessingLane.IHRACAT;
}

export function isIthalatProcessingLane(lane: DeclarationProcessingLaneValue): boolean {
  return lane === DeclarationProcessingLane.ITHALAT;
}
