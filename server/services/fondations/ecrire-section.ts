// Écrire une section des fondations, comme PUT /api/fondations/:projectId/sections/:section :
// la route et les gestes de Claude (offre) passent par ici. Le projet est déjà vérifié.
import { storage } from "../../storage";
import { routineEtiquetagePour } from "./etiquetage";
import { statutsDe, validerSection } from "./sections";
import type { SECTIONS } from "./catalogues";

type Section = (typeof SECTIONS)[number];

export type ResultatSection =
  | { ok: true; statuts: ReturnType<typeof statutsDe> }
  | { ok: false; status: 400; message: string };

export async function ecrireSection(
  userId: string, projectId: number, section: Section, corps: { valeur?: unknown; statut?: unknown },
): Promise<ResultatSection> {
  const { valeur, statut } = corps;
  if (statut !== undefined && statut !== "propose" && statut !== "valide") return { ok: false, status: 400, message: "statut_invalide" };
  const f = await storage.getFondations(userId, projectId);
  const statuts = statutsDe(f);
  const patch: Record<string, unknown> = {};
  if (valeur !== undefined) {
    const v = validerSection(section, valeur);
    if (!v.ok) return { ok: false, status: 400, message: v.erreur };
    patch[section] = v.valeur;
  } else if (!(f as any)?.[section] || (Array.isArray((f as any)[section]) && !(f as any)[section].length)) {
    return { ok: false, status: 400, message: "section_vide" };
  }
  // Modifier garde le statut ; une section encore vide devient une proposition. Seul le
  // statut de CETTE section est envoyé (fusion clé par clé dans le stockage).
  const nouveau = statut ?? (statuts[section] === "vide" ? "propose" : statuts[section]);
  const maj = await storage.upsertFondations(userId, projectId, { ...patch, statuts: { [section]: nouveau } } as any);
  if (section === "motivations" && nouveau === "valide") {
    await storage.ensureRoutine(routineEtiquetagePour({ userId, projectId }, new Date()) as any);
  }
  return { ok: true, statuts: statutsDe(maj) };
}
