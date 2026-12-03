/**
 * Profil de journée (spec 2026-12-02, §4) : à quel moment l'utilisatrice préfère chaque nature de
 * travail. Pour Jeanne : prospection le matin, création l'après-midi. PUR.
 */
import { z } from "zod";

export const NATURES = ["prospection", "creation", "reflexion", "admin"] as const;
export type Nature = (typeof NATURES)[number];
export const MOMENTS = ["matin", "apres_midi", "indifferent"] as const;
export type Moment = (typeof MOMENTS)[number];
export type ProfilJournee = Partial<Record<Nature, Moment>>;

const moment = z.enum(MOMENTS);
export const schemaProfilJournee = z.object({
  prospection: moment.optional(), creation: moment.optional(), reflexion: moment.optional(), admin: moment.optional(),
}).strip();

/** Le type d'énergie écrit sur une tâche d'une nature donnée (relu par `natureDe`). */
export const ENERGIE_DE_NATURE: Record<Nature, string> = {
  prospection: "social", creation: "creative", reflexion: "deep_work", admin: "admin",
};

/** La nature d'une tâche, ou null si rien ne la dit. Aller vers les autres passe avant tout. */
export function natureDe(t: { type?: string | null; taskEnergyType?: string | null; source?: string | null }): Nature | null {
  const e = t.taskEnergyType ?? null;
  if (t.source === "prospection" || t.source === "relance_prospect" || t.type === "outreach" || e === "social") return "prospection";
  if (e === "creative" || t.type === "content") return "creation";
  if (e === "deep_work") return "reflexion";
  if (e === "admin" || e === "logistics" || t.type === "admin") return "admin";
  return null;
}

/** La plage (minutes depuis minuit) d'un moment. Sans pause déjeuner, la frontière est son début. */
export function fenetreDu(
  m: Moment, j: { debut: number; fin: number; dejeunerDebut: number; dejeunerFin: number; dejeuner: boolean },
): { debut: number; fin: number } {
  if (m === "matin") return { debut: j.debut, fin: Math.max(j.debut, Math.min(j.fin, j.dejeunerDebut)) };
  if (m === "apres_midi") return { debut: Math.min(j.fin, Math.max(j.debut, j.dejeuner ? j.dejeunerFin : j.dejeunerDebut)), fin: j.fin };
  return { debut: j.debut, fin: j.fin };
}
