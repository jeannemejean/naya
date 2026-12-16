// Ranger et rendre, en base. Chaque geste est une seule transaction : tout est mis de côté (ou
// rendu), ou rien. Aucun post ni aucune tâche n'est supprimé ici.
import { and, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { agentActions, campaigns, content, historiquePost, tasks, type Campaign } from "@shared/schema";
import { db, type DbExecutor } from "../../db";
import { parisTodayString, wallClockToInstant } from "../../utils/timezone";
import { contenuSupprimable, statutALaCorbeille } from "../campagne/gardes-sql";
import {
  OUTIL_PAUSE, OUTIL_REDEMARRAGE, calendrierAuRetour, decalageAuRetour, memeHeurePlusSemaines, rangeEnRedemarrant, type Rangement,
} from "./pur";

const ouvert = sql`${agentActions.lignes}->>'closLe' is null`;

async function clore(x: DbExecutor, id: number, r: Rangement, maintenant: Date): Promise<void> {
  await x.update(agentActions).set({ lignes: { ...r, closLe: maintenant.toISOString() } }).where(eq(agentActions.id, id));
}

/** L'historique du post, écrit au mieux : il ne fait jamais échouer le geste. */
async function noterHistorique(userId: string, ids: number[], evenement: "supprime" | "restaure", details: Record<string, unknown>): Promise<void> {
  if (ids.length === 0) return;
  await db.insert(historiquePost).values(ids.map((contentId) => ({ userId, contentId, evenement, details })))
    .catch((e: any) => console.error(`[Rangement] historique (${evenement}) non écrit :`, e?.message ?? e));
}

/** Les tâches de `ids` encore rangées par ce rangement (ni faites, ni déjà ressorties). */
const encoreRangees = (userId: string, ids: number[], le: Date) =>
  and(eq(tasks.userId, userId), inArray(tasks.id, ids), eq(tasks.archivedAt, le), eq(tasks.completed, false));

/** Ressort ces tâches à leur nouveau jour, en une écriture. */
async function ressortir(
  x: DbExecutor, taches: Array<{ id: number; scheduledDate: string | null }>, semaines: number, aujourdhui: string,
): Promise<number> {
  if (taches.length === 0) return 0;
  const places = calendrierAuRetour(taches, semaines, aujourdhui);
  const sansHeure = places.filter((p) => !p.garderHeure).map((p) => p.id);
  const jour = sql`case ${tasks.id} ${sql.join(places.map((p) => sql`when ${p.id} then ${p.jour}::text`), sql` `)} end`;
  await x.update(tasks).set({ archivedAt: null, scheduledDate: jour } as any).where(inArray(tasks.id, places.map((p) => p.id)));
  if (sansHeure.length) await x.update(tasks).set({ scheduledTime: null, scheduledEndTime: null }).where(inArray(tasks.id, sansHeure));
  return places.length;
}

// ─── Campagne : pause et reprise ─────────────────────────────────────────────

/**
 * Met la campagne en pause et range ses posts à venir (corbeille : ils ne partent plus) et leurs tâches,
 * avec celles de la campagne. Jamais un post publié ou en train de partir. null : elle n'était pas active.
 */
export async function mettreCampagneEnPause(
  userId: string, campagneId: number, note: string | null, maintenant = new Date(),
): Promise<{ campaign: Campaign; posts: number; taches: number } | null> {
  const aujourdhui = parisTodayString(maintenant);
  const fait = await db.transaction(async (tx) => {
    const [campaign] = await tx.update(campaigns).set({ status: "paused", pauseNote: note, updatedAt: maintenant })
      .where(and(eq(campaigns.id, campagneId), eq(campaigns.userId, userId), eq(campaigns.status, "active"))).returning();
    if (!campaign) return null;
    const posts = await tx.select({ id: content.id, autoPost: content.autoPost }).from(content).where(and(
      eq(content.userId, userId), eq(content.campaignId, campagneId), isNull(content.supprimeLe), contenuSupprimable(),
      gte(content.scheduledFor, wallClockToInstant("Europe/Paris", aujourdhui, "00:00")),
    )).for("update");
    const ids = posts.map((p) => p.id);
    if (ids.length) {
      await tx.update(content).set({ supprimeLe: maintenant, autoPost: false, contentStatus: statutALaCorbeille(), updatedAt: maintenant } as any)
        .where(inArray(content.id, ids));
    }
    const deLaCampagne = and(eq(tasks.campaignId, campagneId), gte(tasks.scheduledDate, aujourdhui));
    const taches = await tx.update(tasks).set({ archivedAt: maintenant })
      .where(and(eq(tasks.userId, userId), eq(tasks.completed, false), isNull(tasks.archivedAt),
        ids.length ? or(inArray(tasks.contentId, ids), deLaCampagne) : deLaCampagne))
      .returning({ id: tasks.id });
    const lignes: Rangement = {
      le: maintenant.toISOString(), campagneId, posts: ids, taches: taches.map((t) => t.id),
      programmes: posts.filter((p) => p.autoPost).map((p) => p.id),
    };
    await tx.insert(agentActions).values({ userId, outil: OUTIL_PAUSE, resume: `Campagne « ${campaign.name} » mise en pause`, lignes });
    return { campaign, ids, taches: taches.length };
  });
  if (!fait) return null;
  await noterHistorique(userId, fait.ids, "supprime", { pause: campagneId });
  return { campaign: fait.campaign, posts: fait.ids.length, taches: fait.taches };
}

/** Le rangement de la dernière pause de cette campagne, tant qu'il n'a pas été rendu. */
const lirePause = (x: DbExecutor, userId: string, campagneId: number) =>
  x.select({ id: agentActions.id, lignes: agentActions.lignes }).from(agentActions)
    .where(and(eq(agentActions.userId, userId), eq(agentActions.outil, OUTIL_PAUSE), ouvert, sql`${agentActions.lignes}->>'campagneId' = ${String(campagneId)}`))
    .orderBy(desc(agentActions.id)).limit(1);

/** La même, verrouillée : deux reprises en même temps ne la rendent pas deux fois. */
async function dernierePause(x: DbExecutor, userId: string, campagneId: number) {
  const [a] = await lirePause(x, userId, campagneId).for("update");
  return a ? { id: a.id, r: a.lignes as Rangement } : null;
}

/** Ce qui attend la reprise, tel que c'est encore rangé. null : rien (pause d'avant ce rangement, ou déjà rendue). */
export async function deCotePendantPause(userId: string, campagneId: number): Promise<{ posts: number; taches: number } | null> {
  const [a] = await lirePause(db, userId, campagneId);
  if (!a) return null;
  const r = a.lignes as Rangement, le = new Date(r.le), n = sql<number>`count(*)::int`;
  const [[p], [t]] = await Promise.all([
    r.posts?.length ? db.select({ n }).from(content).where(and(eq(content.userId, userId), inArray(content.id, r.posts), eq(content.supprimeLe, le))) : [{ n: 0 }],
    r.taches.length ? db.select({ n }).from(tasks).where(encoreRangees(userId, r.taches, le)) : [{ n: 0 }],
  ]);
  return { posts: p.n, taches: t.n };
}

export interface Retour { posts: number; taches: number; aRevalider: number; semaines: number }

/**
 * Rend ce que la pause avait rangé, décalé s'il le faut (voir `decalageAuRetour`). Un post qu'elle a
 * entre-temps ressorti, ou supprimé, n'est pas touché. Les posts reviennent en brouillon, jamais programmés :
 * rien ne part sans qu'elle l'ait revalidé. `auMoins` : les semaines qu'elle a demandées. `planReecrit` : sa
 * note a changé les tâches du plan, les anciennes restent rangées. null : rien n'avait été rangé (pause
 * d'avant ce rangement).
 */
export async function rendrePause(
  userId: string, campagneId: number, o: { planReecrit?: boolean; auMoins?: number; maintenant?: Date } = {},
): Promise<Retour | null> {
  const maintenant = o.maintenant ?? new Date();
  const fait = await db.transaction(async (tx) => {
    const pause = await dernierePause(tx, userId, campagneId);
    if (!pause) return null;
    const le = new Date(pause.r.le);
    const voulus = pause.r.posts ?? [];
    const posts = voulus.length === 0 ? [] : await tx.select({ id: content.id, scheduledFor: content.scheduledFor }).from(content)
      .where(and(eq(content.userId, userId), inArray(content.id, voulus), eq(content.supprimeLe, le))).for("update");
    const dates = posts.flatMap((p) => (p.scheduledFor ? [p.scheduledFor] : []));
    const semaines = decalageAuRetour({ posts: dates, le, maintenant, auMoins: o.auMoins });
    if (posts.length) {
      const quand = sql`case ${content.id} ${sql.join(posts.map((p) =>
        sql`when ${p.id} then ${p.scheduledFor ? memeHeurePlusSemaines(p.scheduledFor, semaines).toISOString() : null}::timestamp`), sql` `)} end`;
      await tx.update(content).set({ supprimeLe: null, updatedAt: maintenant, ...(semaines ? { scheduledFor: quand } : {}) } as any)
        .where(inArray(content.id, posts.map((p) => p.id)));
    }
    const rangees = pause.r.taches.length === 0 ? [] : await tx
      .select({ id: tasks.id, scheduledDate: tasks.scheduledDate, source: tasks.source, contentId: tasks.contentId }).from(tasks)
      .where(encoreRangees(userId, pause.r.taches, le));
    // Les étapes d'un post qu'elle a retiré pendant la pause restent avec lui.
    const rendus = new Set(posts.map((p) => p.id));
    const taches = rangees.filter((t) => (t.contentId != null ? rendus.has(t.contentId) : !(o.planReecrit && t.source === "campaign")));
    await ressortir(tx, taches, semaines, parisTodayString(maintenant));
    await clore(tx, pause.id, pause.r, maintenant);
    return { ids: posts.map((p) => p.id), taches: taches.length, aRevalider: posts.filter((p) => pause.r.programmes?.includes(p.id)).length, semaines };
  });
  if (!fait) return null;
  await noterHistorique(userId, fait.ids, "restaure", { pause: campagneId, semaines: fait.semaines });
  return { posts: fait.ids.length, taches: fait.taches, aRevalider: fait.aRevalider, semaines: fait.semaines };
}

/**
 * Plan repensé pendant la pause : ses anciens posts ne reviennent plus tout seuls. Ils restent dans la
 * corbeille, sans date, pour que leurs sujets ne comptent pas comme déjà écrits dans le nouveau plan.
 */
export async function oublierPause(x: DbExecutor, userId: string, campagneId: number, maintenant = new Date()): Promise<void> {
  const pause = await dernierePause(x, userId, campagneId);
  if (!pause) return;
  if (pause.r.posts?.length) {
    await x.update(content).set({ scheduledFor: null })
      .where(and(eq(content.userId, userId), inArray(content.id, pause.r.posts), eq(content.supprimeLe, new Date(pause.r.le))));
  }
  await clore(x, pause.id, pause.r, maintenant);
}

// ─── « Redémarrer » la planification ─────────────────────────────────────────

/** Range les tâches à venir que le redémarrage remplace (voir `rangeEnRedemarrant`). Rend leur nombre. */
export async function rangerAVenir(userId: string, aujourdhui: string, maintenant = new Date()): Promise<number> {
  return db.transaction(async (tx) => {
    const lues = await tx.select({
      id: tasks.id, source: tasks.source, type: tasks.type, taskType: tasks.taskType, schedulingMode: tasks.schedulingMode,
      completed: tasks.completed, archivedAt: tasks.archivedAt, ritualId: tasks.ritualId, contentId: tasks.contentId, leadId: tasks.leadId,
    }).from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.completed, false), isNull(tasks.archivedAt), gte(tasks.scheduledDate, aujourdhui)));
    const ids = lues.filter(rangeEnRedemarrant).map((t) => t.id);
    if (ids.length === 0) return 0;
    const rangees = await tx.update(tasks).set({ archivedAt: maintenant })
      .where(and(inArray(tasks.id, ids), eq(tasks.completed, false), isNull(tasks.archivedAt))).returning({ id: tasks.id });
    const lignes: Rangement = { le: maintenant.toISOString(), taches: rangees.map((t) => t.id) };
    await tx.insert(agentActions).values({ userId, outil: OUTIL_REDEMARRAGE, resume: `Planification redémarrée : ${rangees.length} tâche(s) rangée(s)`, lignes });
    return rangees.length;
  });
}

export interface VueRangement { id: number; le: string; taches: Array<{ id: number; titre: string; jour: string | null }> }

/** Jours pendant lesquels le planning propose de remettre ce qu'un redémarrage a rangé. */
const JOURS_VISIBLES = 14;

/** Ce que les derniers redémarrages ont rangé et qui l'est encore, le plus récent d'abord. */
export async function rangementsOuverts(userId: string, maintenant = new Date()): Promise<VueRangement[]> {
  const actions = await db.select({ id: agentActions.id, lignes: agentActions.lignes }).from(agentActions)
    .where(and(eq(agentActions.userId, userId), eq(agentActions.outil, OUTIL_REDEMARRAGE), ouvert,
      gte(agentActions.createdAt, new Date(maintenant.getTime() - JOURS_VISIBLES * 86_400_000))))
    .orderBy(desc(agentActions.id));
  const ids = actions.flatMap((a) => (a.lignes as Rangement).taches);
  if (ids.length === 0) return [];
  const lues = await db.select({ id: tasks.id, titre: tasks.title, jour: tasks.scheduledDate, archivedAt: tasks.archivedAt }).from(tasks)
    .where(and(eq(tasks.userId, userId), inArray(tasks.id, ids), eq(tasks.completed, false))).orderBy(tasks.scheduledDate, tasks.id);
  return actions.flatMap((a) => {
    const r = a.lignes as Rangement;
    const siennes = new Set(r.taches);
    const le = Date.parse(r.le);
    const taches = lues.filter((t) => siennes.has(t.id) && t.archivedAt?.getTime() === le).map(({ id, titre, jour }) => ({ id, titre, jour }));
    return taches.length ? [{ id: a.id, le: r.le, taches }] : [];
  });
}

/**
 * Remet des tâches rangées à leur jour (aujourd'hui si ce jour est passé) : celles de `ids`, ou toutes.
 * Toutes, le jour même du redémarrage : le plan généré depuis se range à son tour, sinon la journée
 * porterait les deux. null : ce rangement n'est pas à elle, ou il est clos.
 */
export async function remettreRangees(userId: string, id: number, ids: number[] | null, maintenant = new Date()): Promise<number | null> {
  return db.transaction(async (tx) => {
    const [a] = await tx.select({ lignes: agentActions.lignes }).from(agentActions)
      .where(and(eq(agentActions.id, id), eq(agentActions.userId, userId), eq(agentActions.outil, OUTIL_REDEMARRAGE), ouvert)).for("update");
    if (!a) return null;
    const r = a.lignes as Rangement;
    const le = new Date(r.le);
    const voulues = ids ? r.taches.filter((t) => ids.includes(t)) : r.taches;
    const aujourdhui = parisTodayString(maintenant);
    const rangees = voulues.length === 0 ? [] : await tx.select({ id: tasks.id, scheduledDate: tasks.scheduledDate }).from(tasks)
      .where(encoreRangees(userId, voulues, le));
    if (!ids) {
      if (parisTodayString(le) === aujourdhui) {
        const depuis = await tx.update(tasks).set({ archivedAt: maintenant }).where(and(
          eq(tasks.userId, userId), eq(tasks.source, "generated"), eq(tasks.completed, false), isNull(tasks.archivedAt), gte(tasks.createdAt, le)))
          .returning({ id: tasks.id });
        // Noté aussi, déjà clos : rien ne se range sans trace.
        if (depuis.length) {
          const lignes: Rangement = { le: maintenant.toISOString(), taches: depuis.map((t) => t.id), closLe: maintenant.toISOString() };
          await tx.insert(agentActions).values({ userId, outil: OUTIL_REDEMARRAGE, resume: `Redémarrage annulé : ${depuis.length} tâche(s) du nouveau plan rangée(s)`, lignes });
        }
      }
      await clore(tx, id, r, maintenant);
    }
    return ressortir(tx, rangees, 0, aujourdhui);
  });
}

/** « C'est bon » : la ligne disparaît du planning, les tâches restent archivées. */
export async function fermerRangement(userId: string, id: number, maintenant = new Date()): Promise<boolean> {
  const [a] = await db.select({ lignes: agentActions.lignes }).from(agentActions)
    .where(and(eq(agentActions.id, id), eq(agentActions.userId, userId), eq(agentActions.outil, OUTIL_REDEMARRAGE), ouvert));
  if (!a) return false;
  await clore(db, id, a.lignes as Rangement, maintenant);
  return true;
}
