// Les signaux que TOUT plan du jour doit recevoir, d'où qu'il parte (matin ou à la demande) : ce qu'elle
// a refusé, ce qu'elle mène au bout, ses notes, son énergie du jour. Le passage du matin n'en recevait aucun.
import { horsViePerso } from "@shared/vie-perso";
import { ligneContexteRefus } from "../refus/pur";

export const TYPES_REFUS = ["deleted", "dismissed", "deferred", "refused"];

/** Ses refus récents, une ligne chacun (15 au plus). */
export const refusRecents = (retours: any[]): string =>
  retours.filter((f) => TYPES_REFUS.includes(f.feedbackType)).slice(0, 15).map((f) => ligneContexteRefus(f)).join("\n");

/** Le contenu et la prospection se planifient ailleurs : les citer ici pousserait l'IA à en recréer. */
const AILLEURS = ["content", "outreach"];
const NOM_TYPE: Record<string, string> = { admin: "administratives", planning: "de réflexion et de décision", execution: "d'exécution" };

/** Ce qu'elle mène régulièrement au bout, par type de tâche. Vide sous trois tâches faites du même type. */
export function reussitesRegulieres(faites: any[]): string {
  if (!faites || faites.length < 3) return "";
  const parType: Record<string, { n: number; retard: number; ecart: number; nEcart: number }> = {};
  for (const f of faites) {
    if (AILLEURS.includes(f.taskType)) continue;
    const cle = f.taskType || "general";
    const t = (parType[cle] ??= { n: 0, retard: 0, ecart: 0, nEcart: 0 });
    t.n++;
    if (typeof f.completionDelayDays === "number") t.retard += f.completionDelayDays;
    if (typeof f.actualDurationVariance === "number") { t.ecart += f.actualDurationVariance; t.nEcart++; }
  }
  const lignes: string[] = [];
  for (const [type, t] of Object.entries(parType)) {
    if (t.n < 3) continue;
    const retard = t.retard / t.n;
    const ecart = t.nEcart > 0 ? t.ecart / t.nEcart : 0;
    let l = `Elle termine régulièrement ses tâches ${NOM_TYPE[type] ?? `de type « ${type} »`}`;
    if (retard <= 0) l += ", à l'heure ou en avance";
    else if (retard <= 1) l += ", parfois avec un jour de retard";
    if (t.nEcart > 0 && ecart < -10) l += " ; elles lui prennent moins de temps que prévu";
    else if (t.nEcart > 0 && ecart > 15) l += " ; elles lui prennent plus de temps que prévu";
    lignes.push(l);
  }
  return lignes.length ? `${lignes.join(". ")}.` : "";
}

/** Ses notes récentes, par projet (« general » : sans projet). */
export function notesParProjet(entrees: any[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const e of entrees) {
    const cle = e.projectId?.toString() || "general";
    m.set(cle, [...(m.get(cle) ?? []), e.title ? `${e.title}: ${e.content}` : e.content]);
  }
  return m;
}

/** L'énergie ne vaut que pour le jour où elle a été réglée : un « à plat » d'il y a deux semaines pesait encore. */
export const energieDuJour = (prefs: any, jour: string): { niveau: string; emotion?: string } =>
  (prefs?.energyUpdatedDate === jour && prefs?.currentEnergyLevel
    ? { niveau: prefs.currentEnergyLevel, emotion: prefs.currentEmotionalContext || undefined }
    : { niveau: "high" });

export interface Signaux { refus: string; reussites: string; notes: Map<string, string[]> }

/** Lecture au mieux : une panne rend des signaux vides, jamais une journée sans plan. */
export async function chargerSignaux(userId: string): Promise<Signaux> {
  const { storage } = await import("../../storage");
  const lire = async (f: () => Promise<any[]>) => { try { return (await f()) ?? []; } catch { return []; } };
  const [retours, notes] = await Promise.all([
    lire(() => storage.getRecentTaskFeedback(userId, undefined, 30)),
    lire(() => storage.getRecentWorkspaceEntries(userId, undefined, 20)),
  ]);
  // Le titre d'un moment perso (supprimé, reporté, fait) n'entre dans le plan d'aucun projet.
  const deTravail = horsViePerso(retours.map((f) => ({ ...f, source: f.taskSource })));
  return { refus: refusRecents(deTravail), reussites: reussitesRegulieres(deTravail.filter((f) => f.feedbackType === "completed")), notes: notesParProjet(notes) };
}
