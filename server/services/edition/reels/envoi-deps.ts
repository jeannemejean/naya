// Les vraies dépendances du départ des Reels (base, Metricool, tâches), et son passage de toutes les deux minutes.
import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { reelsEdito, sujetsEdition, tasks, type ReelEdito } from "@shared/schema";
import { passage } from "../../../arret-propre";
import { depsEnvoi, heureProche } from "../../metricool/envoi/deps";
import { enVacances } from "../../vacances/jours";
import { reelsEnDirect, utilisatricesReels } from "../interrupteur";
import { reglagesDe } from "../stockage";
import { annulerReel, passageReels, suivreReel, validerReel, type DepsDepart, type ResultatDepart } from "./envoi";
import { jourSemaine } from "./horaires";
import * as s from "./stockage";
import { planTaches, SOURCE_ALERTE, SOURCE_MATIN, type NouvelleTache, type TacheEdito } from "./taches";
import { parisTodayString } from "../../../utils/timezone";

const mien = (id: number, userId: string) => and(eq(reelsEdito.id, id), eq(reelsEdito.userId, userId));

// ─── Les tâches ─────────────────────────────────────────────────────────────

async function tachesDe(userId: string): Promise<TacheEdito[]> {
  const l = await db.select({ id: tasks.id, source: tasks.source, completed: tasks.completed, archivedAt: tasks.archivedAt, actionData: tasks.actionData }).from(tasks)
    .where(and(eq(tasks.userId, userId), inArray(tasks.source, [SOURCE_MATIN, SOURCE_ALERTE]))).orderBy(tasks.id);
  return l.map((t) => {
    const a = (t.actionData ?? {}) as { jour?: string; reelId?: number; rangee?: boolean };
    return { id: t.id, source: t.source!, completed: t.completed, archivee: !!t.archivedAt, jour: a.jour ?? null, reelId: a.reelId ?? null, rangee: a.rangee === true };
  });
}

async function creer(userId: string, projectId: number, t: NouvelleTache): Promise<void> {
  const heure = heureProche();
  await storage.createTask({ userId, projectId, type: "content", category: "planning", priority: 1, ...t, ...(heure ? { scheduledTime: heure } : {}) } as any);
}

/** Rangée, jamais cochée : la marque dit que c'est Naya, pas Jeanne. */
async function basculer(userId: string, ids: number[], rangee: boolean): Promise<void> {
  for (const id of ids) {
    const [t] = await db.select({ actionData: tasks.actionData }).from(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, userId)));
    await db.update(tasks).set({ archivedAt: rangee ? new Date() : null, actionData: { ...((t?.actionData as object | null) ?? {}), rangee } } as any)
      .where(and(eq(tasks.id, id), eq(tasks.userId, userId), eq(tasks.completed, false)));
  }
}

async function suivreTaches(userId: string, maintenant = new Date()): Promise<void> {
  const reglages = await reglagesDe(userId);
  if (!reglages) return;
  const [ouverts, taches, conge] = await Promise.all([s.reelsOuverts(userId), tachesDe(userId), enVacances(userId, parisTodayString(maintenant))]);
  const p = planTaches({ maintenant, travaille: reglages.jours.includes(jourSemaine(maintenant)) && !conge, ouverts, taches });
  for (const t of p.creer) await creer(userId, reglages.projectId, t);
  await basculer(userId, p.ranger, true);
  await basculer(userId, p.ressortir, false);
}

const alertes = async (userId: string, r: ReelEdito) => (await tachesDe(userId)).filter((t) => t.reelId === r.id && !t.completed && !t.archivee);

// ─── Le départ ──────────────────────────────────────────────────────────────

export const depsDepart: DepsDepart = {
  metricool: depsEnvoi, maintenant: () => new Date(), direct: () => reelsEnDirect(),
  reel: s.reelDe, ouverts: s.reelsOuverts, occupees: (u, p) => s.heuresPrises(u, p, new Date()),
  async maj(id, userId, patch) {
    const [r] = await db.update(reelsEdito).set({ ...s.propre(patch), updatedAt: new Date() }).where(mien(id, userId)).returning();
    return r ?? null;
  },
  async verrouiller(id, userId, patch, lu) {
    const memeEnvoi = lu.envoiMetricool ? sql`${reelsEdito.envoiMetricool} = ${JSON.stringify(lu.envoiMetricool)}::jsonb` : isNull(reelsEdito.envoiMetricool);
    const [r] = await db.update(reelsEdito).set({ ...s.propre(patch), updatedAt: new Date() }).where(and(
      mien(id, userId), inArray(reelsEdito.etat, ["a_regarder", "valide"]), ne(reelsEdito.postStatus, "uploading"),
      eq(reelsEdito.legende, lu.legende), eq(reelsEdito.versionTexte, lu.versionTexte), lu.mediaId ? eq(reelsEdito.mediaId, lu.mediaId) : isNull(reelsEdito.mediaId),
      lu.prevuLe ? eq(reelsEdito.prevuLe, lu.prevuLe) : isNull(reelsEdito.prevuLe), memeEnvoi,
    )).returning();
    return r ?? null;
  },
  video: async (userId, mediaId) => (await storage.getMediaItemById(mediaId, userId))?.url ?? null,
  sujet: async (id, etat) => { await db.update(sujetsEdition).set({ etat, updatedAt: new Date() }).where(eq(sujetsEdition.id, id)); },
  async signaler(userId, r, message) {
    try {
      const [deja] = await alertes(userId, r);
      const description = `Reel d'essai Instagram : ${message}`;
      if (deja) { await db.update(tasks).set({ description }).where(eq(tasks.id, deja.id)); return; }
      const jour = parisTodayString(new Date());
      await creer(userId, r.projectId, { source: SOURCE_ALERTE, title: `Reel à revoir : ${(r.texte?.titre ?? "L'édito").slice(0, 80)}`, description, estimatedDuration: 10, scheduledDate: jour, actionData: { lien: "/edito", jour, reelId: r.id } });
    } catch (e: any) {
      console.error(`[edito/reels] alerte du Reel ${r.id} non créée :`, e?.message ?? e);
    }
  },
  async apaiser(userId, r) {
    try { await basculer(userId, (await alertes(userId, r)).map((t) => t.id), true); } catch (e: any) { console.error(`[edito/reels] alerte du Reel ${r.id} non rangée :`, e?.message ?? e); }
  },
};

/** Le geste de Jeanne, puis la tâche du matin remise d'aplomb (sans jamais casser le geste). */
async function puisTaches(userId: string, geste: Promise<ResultatDepart>): Promise<ResultatDepart> {
  const r = await geste;
  await suivreTaches(userId).catch((e: any) => console.error("[edito/reels] tâches :", e?.message ?? e));
  return r;
}
export const valider = (userId: string, id: number, affiche: Parameters<typeof validerReel>[3]) => puisTaches(userId, validerReel(depsDepart, userId, id, affiche));
export const annuler = (userId: string, id: number) => puisTaches(userId, annulerReel(depsDepart, userId, id));
export const suivre = (userId: string, id: number) => suivreReel(depsDepart, userId, id);

/** Toutes les deux minutes : Metricool relu après l'heure prévue, envois interrompus, tâche du matin. */
export function scheduleEnvoiReels(): void {
  let enCours = false;
  setInterval(passage("edito/reels-envoi", async () => {
    if (enCours) return;
    enCours = true;
    try {
      for (const userId of utilisatricesReels()) {
        try {
          const b = await passageReels(depsDepart, userId);
          if (b.publies || b.rates) console.log(`[edito/reels] user=${userId} : ${JSON.stringify(b)}`);
          await suivreTaches(userId);
        } catch (e: any) {
          console.error(`[edito/reels] passage user=${userId} :`, e?.message ?? e);
        }
      }
    } finally {
      enCours = false;
    }
  }), 2 * 60_000);
  console.log("[edito/reels] départ des Reels suivi (toutes les 2 min ; EDITO_REELS_USERS)");
}
