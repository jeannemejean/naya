/**
 * Rangement du matin (spec 2026-12-02 §4, lot d). Sur les 7 prochains jours ouvrés :
 *  1. équilibre des leviers du plan : deux occurrences d'un levier le même jour, alors qu'un jour
 *     de l'horizon n'en a aucune, sont séparées ;
 *  2. moments (si le profil de journée a été donné) : chaque journée rangée par `rangerJournee`
 *     (critique d'abord, chaque nature à son moment, en blocs).
 * Une tâche liée par « doit exister avant » à une autre tâche ouverte ne bouge pas.
 * Un changement de jour, ou de demi-journée, laisse une ligne dans la reprise, annulable. Le
 * re-tassage passe ensuite : il reste le garant de l'absence de chevauchement.
 */
import { randomUUID } from "crypto";
import { echeanceAtelier } from "@shared/atelier";
import { natureDe, type Nature, type ProfilJournee } from "@shared/profil-journee";
import type { InsertRepriseTache } from "@shared/schema";
import { localWallClock, parisTodayString } from "../../utils/timezone";
import { comparerRang, contrainteDe } from "./contrainte";
import { equilibrerLevier } from "./equilibre";
import { rangerJournee, type ARanger } from "./moments";

export const HORIZON_JOURS = 7;
/** Marge après « maintenant » avant de ranger quoi que ce soit aujourd'hui. */
export const MARGE_MIN = 15;
const SOURCES_FIXES = new Set(["relance_prospect", "vie_perso", "fil_cloture"]);
const RE_OCCURRENCE = /\|\d{4}-\d{2}-\d{2}$/;

export interface PrefsJournee { debut: number; fin: number; dejeunerDebut: number; dejeunerFin: number; dejeuner: boolean; respiration: number }
export interface TacheRangement {
  id: number; title: string; completed?: boolean | null; archivedAt?: unknown; scheduledDate: string | null;
  scheduledTime: string | null; scheduledEndTime?: string | null; estimatedDuration?: number | null;
  schedulingMode?: string | null; ritualId?: number | null; contentId?: number | null; source?: string | null;
  type?: string | null; taskType?: string | null; taskEnergyType?: string | null; actionData?: unknown;
  critique?: boolean | null; workflowGroup?: string | null; priority?: number | null; dueDate?: Date | string | null;
  createdAt?: Date | string | null;
}
export interface DepsRangement {
  profil(userId: string): Promise<ProfilJournee | null>;
  /** Ses heures de travail ce jour-là (demi-journée comprise) ; sans jour, celles d'une journée complète. */
  prefs(userId: string, jour?: string): Promise<PrefsJournee>;
  /** Les `n` premiers jours ouvrés à partir de `depuis` (inclus s'il est ouvré). */
  joursOuvres(userId: string, depuis: string, n: number): Promise<string[]>;
  /** Rendez-vous de l'agenda ce jour-là (minutes), [] si indisponible. */
  agenda(userId: string, jour: string): Promise<{ start: number; end: number }[]>;
  taches(userId: string, de: string, a: string): Promise<TacheRangement[]>;
  deplacer(id: number, patch: { scheduledDate: string; scheduledTime: string | null; scheduledEndTime: string | null }): Promise<void>;
  journal(lignes: InsertRepriseTache[]): Promise<void>;
  fixOverlappingTasks(userId: string, depuis: string): Promise<unknown>;
  /** Liens « doit exister avant » entre tâches ouvertes. */
  dependances(userId: string): Promise<{ taskId: number; dependsOnTaskId: number }[]>;
}

const enMin = (h: string | null | undefined) => (h && /^\d{2}:\d{2}$/.test(h) ? Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)) : null);
const enHeure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const ad = (t: { actionData?: unknown }) => (t.actionData && typeof t.actionData === "object" && !Array.isArray(t.actionData) ? t.actionData as Record<string, unknown> : {});
const jourLong = (j: string) => new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${j}T12:00:00Z`));
const NOM_NATURE: Record<Nature, string> = { prospection: "la prospection", creation: "la création", reflexion: "la réflexion", admin: "l'administratif" };

/**
 * PURE. Le rangement a-t-il le droit de déplacer cette tâche ? Une heure choisie par l'utilisatrice
 * (`heureChoisie` = le jour où elle l'a posée) ne vaut que tant que la tâche est sur ce jour.
 */
export function estRangeable(t: TacheRangement, aujourdhui: string, plancherAujourdhui: number): boolean {
  if (t.completed || t.archivedAt || !t.scheduledDate) return false;
  if (t.schedulingMode === "fixed" || t.ritualId != null || t.contentId != null) return false;
  if (echeanceAtelier({ taskType: t.taskType, actionData: t.actionData })) return false;
  if (t.source && SOURCES_FIXES.has(t.source)) return false;
  if (t.type === "milestone" || ad(t).heureChoisie === t.scheduledDate) return false;
  if (t.scheduledDate === aujourdhui) {
    const m = enMin(t.scheduledTime);
    if (m != null && m < plancherAujourdhui) return false;
  }
  return true;
}

const etat = (t: TacheRangement) => ({ title: t.title, scheduledDate: t.scheduledDate, scheduledTime: t.scheduledTime, scheduledEndTime: t.scheduledEndTime ?? null });

export async function rangerLeMatin(userId: string, maintenant: Date, deps: DepsRangement): Promise<{ deplacees: number }> {
  const aujourdhui = parisTodayString(maintenant);
  const jours = await deps.joursOuvres(userId, aujourdhui, HORIZON_JOURS);
  if (!jours.length) return { deplacees: 0 };
  const plancher = localWallClock("Europe/Paris", maintenant).minuteOfDay + MARGE_MIN;
  const taches = await deps.taches(userId, jours[0], jours[jours.length - 1]);
  const avant = new Map(taches.map((t) => [t.id, etat(t)]));
  // Une tâche liée par « doit exister avant » à une autre tâche ouverte garde sa place : le
  // re-tassage impose l'ordre, et le rangement le combattrait chaque matin (revue du 3 déc.).
  const liees = new Set<number>();
  for (const a of await deps.dependances(userId).catch(() => [])) { liees.add(a.taskId); liees.add(a.dependsOnTaskId); }
  const rangeable = (t: TacheRangement, plancherDuJour: number) => !liees.has(t.id) && estRangeable(t, aujourdhui, plancherDuJour);
  const lot = randomUUID();
  const lignes: InsertRepriseTache[] = [];
  const reequilibrees = new Set<number>();

  // 1. Équilibre des leviers du plan (aujourd'hui exclu : la journée est entamée).
  const horizon = jours.filter((j) => j > aujourdhui);
  // Les occurrences qui ne bougent pas (faites, épinglées, liées) occupent leur jour.
  const parLevier = new Map<string, { mobiles: TacheRangement[]; fixes: string[] }>();
  for (const t of taches) {
    const a = ad(t);
    if (t.source !== "plan_rebours" || !RE_OCCURRENCE.test(String(a.cle ?? ""))) continue;
    if (!t.scheduledDate || !horizon.includes(t.scheduledDate)) continue;
    const cle = `${a.planId}|${a.noeud}`;
    const g = parLevier.get(cle) ?? { mobiles: [], fixes: [] };
    if (a.jourChoisi !== t.scheduledDate && rangeable(t, plancher)) g.mobiles.push(t); else g.fixes.push(t.scheduledDate);
    parLevier.set(cle, g);
  }
  for (const { mobiles, fixes } of parLevier.values()) {
    for (const d of equilibrerLevier(mobiles.map((t) => ({ id: t.id, date: t.scheduledDate! })), horizon, fixes)) {
      const t = mobiles.find((x) => x.id === d.id)!;
      Object.assign(t, { scheduledDate: d.date, scheduledTime: null, scheduledEndTime: null });
      reequilibrees.add(t.id);
      lignes.push({ userId, lot, taskId: t.id, action: "equilibre",
        raison: `« ${t.title} » tombait deux fois le même jour : je l'ai mise au ${jourLong(d.date)}.`,
        avant: avant.get(t.id)!, apres: etat(t) });
    }
  }

  // 2. Moments, critique d'abord, blocs.
  const profil = await deps.profil(userId);
  if (profil) {
    for (const jour of jours) {
      const p = await deps.prefs(userId, jour);
      const moitie = (m: number) => (m < p.dejeunerDebut ? "matin" : "apres_midi");
      const duJour = taches.filter((t) => t.scheduledDate === jour && !t.archivedAt);
      const rangeables = duJour.filter((t) => rangeable(t, jour === aujourdhui ? plancher : 0));
      const ids = new Set(rangeables.map((t) => t.id));
      // Le re-tassage ajoute la respiration après toute tâche flexible non faite qu'il place : on la
      // réserve aussi, sinon le rangement colle à elle et le re-tassage décale chaque matin.
      const occupees = duJour.filter((t) => !ids.has(t.id)).flatMap((t) => {
        const s = enMin(t.scheduledTime);
        if (s == null) return [];
        const fin = enMin(t.scheduledEndTime) ?? s + (t.estimatedDuration || 30);
        const flexible = !t.completed && t.schedulingMode !== "fixed";
        return [{ start: s, end: fin + (flexible ? p.respiration : 0), souple: flexible }];
      });
      occupees.push(...(await deps.agenda(userId, jour).catch(() => [])).map((r) => ({ ...r, souple: false })));
      const rangs = rangeables
        .map((t) => ({ t, priority: t.priority, scheduledDate: t.scheduledDate, critique: t.critique === true, contrainte: contrainteDe(t, { aujourdhui }) }))
        .sort((a, b) => comparerRang(a, b) || a.t.id - b.t.id); // stable d'un matin à l'autre
      const aRanger: ARanger[] = rangs.map(({ t }, i) => ({
        id: t.id, duree: t.estimatedDuration || 30, nature: natureDe(t), critique: t.critique === true,
        groupe: t.workflowGroup ?? null, rang: i, debutActuel: enMin(t.scheduledTime),
      }));
      const debuts = rangerJournee(aRanger, {
        debut: p.debut, fin: p.fin, dejeunerDebut: p.dejeunerDebut, dejeunerFin: p.dejeunerFin, dejeuner: p.dejeuner,
        plancher: jour === aujourdhui ? plancher : p.debut, respiration: p.respiration, occupees,
      }, profil);
      for (const x of aRanger) {
        const s = debuts.get(x.id);
        if (s == null) continue;
        const t = rangeables.find((r) => r.id === x.id)!;
        const ancien = x.debutActuel;
        Object.assign(t, { scheduledTime: enHeure(s), scheduledEndTime: enHeure(s + x.duree) });
        if (reequilibrees.has(t.id)) continue;
        const prefere = x.nature ? profil[x.nature] ?? "indifferent" : "indifferent";
        const visible = ancien == null ? prefere !== "indifferent" : moitie(ancien) !== moitie(s);
        if (!visible) continue;
        const ou = moitie(s) === "matin" ? "au matin" : "à l'après-midi";
        const raison = x.critique ? `Critique : placée en premier, ${ou}.`
          : x.nature && prefere === moitie(s) ? `Passée ${ou} : c'est ton moment pour ${NOM_NATURE[x.nature]}.`
          : `Passée ${ou} pour laisser la place à ce qui va mieux à l'autre moment.`;
        lignes.push({ userId, lot, taskId: t.id, action: "moment", raison, avant: avant.get(t.id)!, apres: etat(t) });
      }
    }
  }

  // 3. Écritures : seulement ce qui a changé.
  let deplacees = 0;
  for (const t of taches) {
    const a = avant.get(t.id)!, b = etat(t);
    if (a.scheduledDate === b.scheduledDate && a.scheduledTime === b.scheduledTime && a.scheduledEndTime === b.scheduledEndTime) continue;
    await deps.deplacer(t.id, { scheduledDate: b.scheduledDate!, scheduledTime: b.scheduledTime, scheduledEndTime: b.scheduledEndTime });
    deplacees++;
  }
  if (lignes.length) await deps.journal(lignes);
  if (deplacees) await deps.fixOverlappingTasks(userId, aujourdhui);
  return { deplacees };
}
