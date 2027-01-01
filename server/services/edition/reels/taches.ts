// Les Reels de L'édito : la tâche du matin et les alertes (PUR). Naya les range, Jeanne seule les coche.
import { SOURCE_ALERTE_REELS, SOURCE_REELS_MATIN } from "@shared/edition";
import type { ReelEdito, SujetEdition } from "@shared/schema";
import { parisTodayString } from "../../../utils/timezone";
import { enCours } from "./etats";
import { minuteParis } from "./horaires";

export const SOURCE_MATIN = SOURCE_REELS_MATIN;
export const SOURCE_ALERTE = SOURCE_ALERTE_REELS;
const DEBUT_MIN = 7 * 60 + 30;
const ALERTE_MIN = 9 * 60 + 30;

export interface TacheEdito { id: number; source: string; completed: boolean; archivee: boolean; jour: string | null; reelId: number | null; /** Rangée par Naya, pas par Jeanne. */ rangee: boolean }
export interface NouvelleTache { source: string; title: string; description: string; estimatedDuration: number; scheduledDate: string; actionData: { lien: string; jour: string; reelId?: number } }
type Ouvert = { r: ReelEdito; s: Pick<SujetEdition, "jour" | "rang" | "etat"> };

/** Claude n'a pris aucun des Reels du matin, alors que des textes l'attendent. */
export const rienCommence = (reels: ReelEdito[]): boolean => reels.some((r) => r.etat === "a_monter") && !reels.some((r) => r.reserveJusqua || r.videoLe);

export function planTaches(a: { maintenant: Date; /** Un jour réglé, hors vacances. */ travaille: boolean; ouverts: Ouvert[]; taches: TacheEdito[] }): { creer: NouvelleTache[]; ranger: number[]; ressortir: number[] } {
  const jour = parisTodayString(a.maintenant), minute = minuteParis(a.maintenant);
  const vivants = a.ouverts.filter((x) => (x.s.etat === "a_relire" || x.s.etat === "valide") && enCours(x.r, jour));
  const ouvertes = a.taches.filter((t) => !t.completed && !t.archivee);
  const p = { creer: [] as NouvelleTache[], ranger: [] as number[], ressortir: [] as number[] };

  /** Une tâche par jour : posée tant que `besoin`, rangée sinon ; celle que Jeanne a cochée ou rangée ne revient pas. */
  const suivre = (source: string, besoin: boolean, depuis: number, title: string, description: string, estimatedDuration: number) => {
    const miennes = (l: TacheEdito[]) => l.filter((t) => t.source === source && t.reelId === null);
    p.ranger.push(...miennes(ouvertes).filter((t) => t.jour !== jour || !besoin).map((t) => t.id));
    if (!besoin || !a.travaille || minute < depuis) return;
    const [duJour] = miennes(a.taches).filter((t) => t.jour === jour);
    if (!duJour) p.creer.push({ source, title, description, estimatedDuration, scheduledDate: jour, actionData: { lien: "/edito", jour } });
    else if (duJour.archivee && duJour.rangee && !duJour.completed) p.ressortir.push(duJour.id);
  };
  suivre(SOURCE_MATIN, vivants.some((x) => x.r.etat === "a_regarder"), DEBUT_MIN, "Regarder les Reels du matin", "Les vidéos sont prêtes dans L'édito : corrige, valide ou écarte.", 10);
  suivre(SOURCE_ALERTE, rienCommence(vivants.filter((x) => x.r.jour === jour).map((x) => x.r)), ALERTE_MIN, "Les vidéos de L'édito n'ont pas commencé", "Claude n'a pris aucun Reel ce matin. Ouvre l'app Claude pour voir si sa tâche du matin est arrêtée.", 5);

  // Un message sans échec : Metricool n'a pas voulu le retirer, il faut le faire à la main.
  const rates = new Set(vivants.filter((x) => x.r.etat === "valide" && (x.r.postStatus === "failed" || x.r.lastError)).map((x) => x.r.id));
  p.ranger.push(...ouvertes.filter((t) => t.reelId !== null && !rates.has(t.reelId)).map((t) => t.id));
  return p;
}
