// Un objectif porté par une stratégie en cours : sa cible, sa date et son statut se changent en modifiant ou
// en concluant la stratégie, jamais à côté. Sinon la page et l'objectif se contrediraient (spec 2026-12-27).
import { parisTodayString } from "../../utils/timezone";
import { strategiesActivesPour } from "../fil/interrupteur";

type LireEnCours = (userId: string, projectId: number) => Promise<{ goalId: number | null } | null>;
const lireEnCours: LireEnCours = async (userId, projectId) => (await import("./depot")).enCours(userId, projectId);

export async function objectifPorte(userId: string, objectif: { id: number; projectId: number }, lire: LireEnCours = lireEnCours): Promise<boolean> {
  return strategiesActivesPour(userId) && (await lire(userId, objectif.projectId))?.goalId === objectif.id;
}

/** Les objectifs de tout le compte qui portent une stratégie en cours. */
export async function objectifsPortes(
  userId: string, lire: (userId: string) => Promise<{ statut: string; goalId: number | null }[]> = async (u) => (await import("./depot")).duCompte(u),
): Promise<Set<number>> {
  if (!strategiesActivesPour(userId)) return new Set();
  return new Set((await lire(userId)).flatMap((s) => (s.statut === "en_cours" && s.goalId !== null ? [s.goalId] : [])));
}

const jour = (v: unknown): string => {
  if (v === null || v === "") return "";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const d = new Date(v as string | Date);
  return Number.isNaN(d.getTime()) ? "illisible" : parisTodayString(d);
};
const LIRE: Record<string, (v: unknown) => string> = {
  targetValue: (v) => String(v ?? "").trim(),
  dueDate: (v) => jour(v ?? null),
  status: (v) => String(v ?? "active"),
};

/** PURE. Un champ absent (`undefined`) ou renvoyé tel quel ne change rien : un formulaire renvoie tout. */
export function changeLeCap(avant: Record<string, unknown>, champs: Record<string, unknown>): boolean {
  return Object.entries(LIRE).some(([cle, lire]) => champs[cle] !== undefined && lire(champs[cle]) !== lire(avant[cle]));
}
