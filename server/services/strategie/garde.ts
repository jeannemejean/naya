// Un objectif porté par une stratégie en cours : sa cible, sa date et son statut se changent en modifiant ou
// en concluant la stratégie, jamais à côté. Sinon la page et l'objectif se contrediraient (spec 2026-12-27).
import { parisTodayString } from "../../utils/timezone";
import { strategiesActivesPour } from "../fil/interrupteur";
import { refus, type RefusGeste } from "./refus";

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

/** Les projets en pause du compte. Hors interrupteur, « en pause » reste ce qu'il était : aucun. */
export async function projetsEnPause(userId: string, lire: (userId: string) => Promise<{ id: number }[]> = lireEnPause): Promise<Set<number>> {
  return strategiesActivesPour(userId) ? new Set((await lire(userId)).map((p) => p.id)) : new Set();
}
async function lireEnPause(userId: string): Promise<{ id: number }[]> {
  const [{ db }, { projects }, { and, eq }] = await Promise.all([import("../../db"), import("@shared/schema"), import("drizzle-orm")]);
  return db.select({ id: projects.id }).from(projects).where(and(eq(projects.userId, userId), eq(projects.projectStatus, "paused")));
}

/** Un geste sur une stratégie, sauf si son projet est en pause : une page restée ouverte le propose encore. */
export async function horsPause<R extends object>(
  userId: string, strategieId: number, faire: () => Promise<R>,
  enPause: (userId: string, strategieId: number) => Promise<boolean> = async (u, id) => {
    const st = await (await import("./depot")).lire(u, id);
    return !!st && (await projetsEnPause(u)).has(st.projectId);
  },
): Promise<R | RefusGeste> {
  return (await enPause(userId, strategieId)) ? refus(409, "en_pause", "Ce projet est en pause. Reprends-le d'abord.") : faire();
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
