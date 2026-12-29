// « Ce projet se fait le week-end » (spec 2026-12-29) : Naya n'invente plus rien pour lui en semaine.
// Allumer range les tâches qu'elle avait prévues et arrête ses créneaux réguliers ; éteindre rend
// exactement cela. Rien n'est supprimé, et une demande explicite sur le projet marche comme avant.
import { jourPlus } from "@shared/strategie/jours";
import type { JourISO } from "@shared/strategie/types";
import { rangeeParLeWeekend } from "../projets/origine";
import type { PauseProjet } from "../projets/pause";
import { jourDeRetour } from "../projets/retour";
import { aujourdhuiParis } from "../repack-from";
import type { Issue } from "./types";

/** `le` : l'instant du rangement, écrit aussi dans `archivedAt`. Il dit qui a rangé une tâche. */
export interface MemoireWeekend { propose: boolean; taches: number[]; rituels: number[]; le: string | null }
export interface ProjetWeekend { id: number; seFaitLeWeekend: boolean; weekendMemoire: MemoireWeekend | null; projectStatus: string | null; pause: PauseProjet | null }
export interface TacheDuProjet { id: number; title: string; source: string | null; contentId: number | null; taskType: string | null; actionData?: unknown }
export interface TacheRangee { id: number; scheduledDate: string | null; ritualId: number | null }
export interface RituelDuProjet { id: number; title: string; days: string; startTime: string }

export interface OpsProjetWeekend {
  /** Dans une transaction, la ligne est verrouillée : deux appels passent l'un après l'autre. */
  projet(userId: string, projectId: number): Promise<ProjetWeekend | undefined>;
  /** Ni cochées ni archivées. */
  tachesOuvertes(userId: string, projectId: number): Promise<TacheDuProjet[]>;
  rituelsActifs(userId: string, projectId: number): Promise<RituelDuProjet[]>;
  ecrire(userId: string, projectId: number, patch: { seFaitLeWeekend?: boolean; weekendMemoire: MemoireWeekend; pause?: PauseProjet }): Promise<unknown>;
  /** Archive à cet instant celles qui sont encore ouvertes. */
  ranger(userId: string, ids: number[], le: Date): Promise<unknown>;
  /** Donne cet instant à celles déjà archivées : le week-end les rendra. */
  marquer(userId: string, ids: number[], le: Date): Promise<unknown>;
  arreterRituels(userId: string, ids: number[]): Promise<unknown>;
  /** Parmi ces ids, celles archivées à cet instant précis et pas cochées. */
  rangees(userId: string, ids: number[], le: Date): Promise<TacheRangee[]>;
  /** Tous les jours déjà pris par ces créneaux : la base n'accepte qu'une occurrence par jour. */
  joursDesRituels(userId: string, rituels: number[]): Promise<{ ritualId: number; jour: string }[]>;
  remettre(userId: string, id: number, patch: { archivedAt: null; scheduledDate?: string; scheduledTime?: null; scheduledEndTime?: null }): Promise<unknown>;
  relancerRituels(userId: string, ids: number[]): Promise<unknown>;
}
export interface DepsProjetWeekend extends OpsProjetWeekend {
  transaction<T>(faire: (ops: OpsProjetWeekend) => Promise<T>): Promise<T>;
  joursTravailles(userId: string, depuis: JourISO): Promise<(iso: JourISO) => boolean>;
  replacer(userId: string, depuis: JourISO): Promise<unknown>;
  /** Null sans l'option, ou si aucun projet de cuisine n'est donné. */
  projetCuisine(userId: string): number | null;
  maintenant(): Date;
}

/** Naya prépare-t-elle d'elle-même des tâches de semaine pour ce projet ? */
export const prepareEnSemaine = (p: { projectStatus?: string | null; seFaitLeWeekend?: boolean | null }) =>
  p.projectStatus !== "paused" && p.seFaitLeWeekend !== true;

const OK: Issue = { ok: true };
const INTROUVABLE: Issue = { ok: false, erreur: "introuvable" };
const VIDE: MemoireWeekend = { propose: false, taches: [], rituels: [], le: null };

async function aRanger(userId: string, projectId: number, ops: OpsProjetWeekend) {
  const taches = await ops.tachesOuvertes(userId, projectId);
  return { taches: taches.filter(rangeeParLeWeekend), rituels: await ops.rituelsActifs(userId, projectId) };
}

export async function apercu(userId: string, projectId: number, d: DepsProjetWeekend): Promise<{
  proposer: boolean; taches: { id: number; titre: string }[]; rituels: { id: number; titre: string; jours: string; heure: string }[];
}> {
  const p = await d.projet(userId, projectId);
  if (!p) return { proposer: false, taches: [], rituels: [] };
  const { taches, rituels } = await aRanger(userId, projectId, d);
  return {
    proposer: d.projetCuisine(userId) === projectId && !p.seFaitLeWeekend && !p.weekendMemoire?.propose && taches.length + rituels.length > 0,
    taches: taches.map((t) => ({ id: t.id, titre: t.title })),
    rituels: rituels.map((r) => ({ id: r.id, titre: r.title, jours: r.days, heure: r.startTime })),
  };
}

export function allumer(userId: string, projectId: number, d: DepsProjetWeekend): Promise<Issue> {
  return d.transaction(async (ops) => {
    const p = await ops.projet(userId, projectId);
    if (!p) return INTROUVABLE;
    if (p.seFaitLeWeekend) return OK; // déjà fait : sa mémoire ne se réécrit pas
    const { taches, rituels } = await aRanger(userId, projectId, ops);
    const le = d.maintenant(), idsTaches = taches.map((t) => t.id), idsRituels = rituels.map((r) => r.id);
    // La liste d'abord, puis le rangement.
    await ops.ecrire(userId, projectId, { seFaitLeWeekend: true, weekendMemoire: { propose: true, taches: idsTaches, rituels: idsRituels, le: le.toISOString() } });
    await ops.ranger(userId, idsTaches, le);
    await ops.arreterRituels(userId, idsRituels);
    return OK;
  });
}

export async function eteindre(userId: string, projectId: number, d: DepsProjetWeekend): Promise<Issue> {
  const aujourdhui = aujourdhuiParis(d.maintenant());
  const ouvre = await d.joursTravailles(userId, aujourdhui);
  let rendues = 0;
  const issue = await d.transaction(async (ops) => {
    const p = await ops.projet(userId, projectId);
    if (!p) return INTROUVABLE;
    if (!p.seFaitLeWeekend) return OK;
    const m = p.weekendMemoire ?? VIDE;
    let pause: PauseProjet | undefined;
    if (m.le) {
      const le = new Date(m.le), depuis = aujourdhuiParis(le);
      let taches = await ops.rangees(userId, m.taches, le);
      if (p.projectStatus === "paused") {
        // En pause : rien ne se rouvre. La pause les prend dans sa liste et les rendra avec le reste.
        const deja = p.pause ?? { depuis: aujourdhui, taches: [], campagnes: [] };
        pause = { ...deja, taches: [...new Set([...deja.taches, ...taches.map((t) => t.id)])] };
        taches = [];
      }
      const cle = (rituel: number, jour: string) => `${rituel}|${jour}`;
      const pris = new Set((await ops.joursDesRituels(userId, taches.flatMap((t) => t.ritualId ?? []))).map((x) => cle(x.ritualId, x.jour)));
      for (const t of taches) {
        if (t.scheduledDate == null || t.scheduledDate >= aujourdhui) { await ops.remettre(userId, t.id, { archivedAt: null }); continue; }
        // Jamais rendue dans le passé : même règle qu'au retour d'une pause.
        let jour = jourDeRetour(t.scheduledDate, { depuis, aujourdhui, ouvre });
        if (t.ritualId != null) {
          while (pris.has(cle(t.ritualId, jour))) jour = jourDeRetour(jourPlus(jour, 1), { depuis: aujourdhui, aujourdhui, ouvre });
          pris.add(cle(t.ritualId, jour));
        }
        await ops.remettre(userId, t.id, { archivedAt: null, scheduledDate: jour, scheduledTime: null, scheduledEndTime: null });
      }
      rendues = taches.length;
      await ops.relancerRituels(userId, m.rituels);
    }
    // La question a eu sa réponse : elle ne revient pas.
    await ops.ecrire(userId, projectId, { seFaitLeWeekend: false, weekendMemoire: { ...VIDE, propose: true }, ...(pause && { pause }) });
    return OK;
  });
  if (rendues > 0) await d.replacer(userId, aujourdhui).catch((e: any) => console.error("[week-end] rangement au retour :", e?.message ?? e));
  return issue;
}

/** « Non » à la proposition : la question ne revient pas, le réglage reste dans la page du projet. */
export function refuser(userId: string, projectId: number, d: DepsProjetWeekend): Promise<Issue> {
  return d.transaction(async (ops) => {
    const p = await ops.projet(userId, projectId);
    if (!p) return INTROUVABLE;
    await ops.ecrire(userId, projectId, { weekendMemoire: { ...(p.weekendMemoire ?? VIDE), propose: true } });
    return OK;
  });
}

/** Reprise d'une pause, projet au week-end : ces tâches restent rangées et passent de la pause à lui. */
export function confier(userId: string, projectId: number, ids: number[], d: Pick<DepsProjetWeekend, "transaction">): Promise<boolean> {
  return d.transaction(async (ops) => {
    const p = await ops.projet(userId, projectId);
    const m = p?.weekendMemoire;
    if (!p?.seFaitLeWeekend || !m?.le) return false;
    await ops.ecrire(userId, projectId, { weekendMemoire: { ...m, taches: [...new Set([...m.taches, ...ids])] } });
    await ops.marquer(userId, ids, new Date(m.le));
    return true;
  });
}
