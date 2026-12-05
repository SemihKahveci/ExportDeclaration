/**
 * Lane → Vision skill seçimi.
 * İhracat ve ithalat knowledge/skill birbirini import etmez; yalnız burada dallanır.
 */
import {
  DeclarationProcessingLane,
  type DeclarationProcessingLaneValue,
} from "../domain/declarationProcessingLane.js";
import {
  INVOICE_EXTRACTION_SKILL_VERSION,
  INVOICE_EXTRACTION_SYSTEM_PROMPT,
} from "./invoiceExtractionSkill.js";
import {
  IMPORT_EXTRACTION_SKILL_VERSION,
  IMPORT_EXTRACTION_SYSTEM_PROMPT,
} from "./importExtractionSkill.js";

export type ExtractionSkillBundle = {
  lane: DeclarationProcessingLaneValue;
  skillVersion: string;
  systemPrompt: string;
};

export function resolveExtractionSkillByLane(
  lane: DeclarationProcessingLaneValue | string | null | undefined
): ExtractionSkillBundle {
  const normalized = String(lane ?? "").trim().toLowerCase();
  if (normalized === DeclarationProcessingLane.ITHALAT || normalized === "import") {
    return {
      lane: DeclarationProcessingLane.ITHALAT,
      skillVersion: IMPORT_EXTRACTION_SKILL_VERSION,
      systemPrompt: IMPORT_EXTRACTION_SYSTEM_PROMPT,
    };
  }
  // transit/antrepo/unknown → mevcut ihracat skill (bugünkü varsayılan davranış).
  return {
    lane: DeclarationProcessingLane.IHRACAT,
    skillVersion: INVOICE_EXTRACTION_SKILL_VERSION,
    systemPrompt: INVOICE_EXTRACTION_SYSTEM_PROMPT,
  };
}
