// La séance de tournage : lectures et geste « Tourné ». Tout est borné à l'utilisatrice.
import { and, eq, inArray, isNull, like, ne, or, sql } from "drizzle-orm";
import { db } from "../../db";
import { content, projects, tasks } from "@shared/schema";
import { storage } from "../../storage";
import { parisTodayString } from "../../utils/timezone";
import { PREFIXE_TOURNER, reelsATourner, type ReelATourner } from "@shared/tournage";

const REELS_LUS_MAX = 100;
const DUREE_TOURNER = 60;

export type ReelVu = ReelATourner & { projet: string | null };

export async function reelsDeLaSeance(userId: string, tacheId: number): Promise<{ reels: ReelVu[] } | null> {
  const tache = await storage.getTask(tacheId);
  if (!tache || tache.userId !== userId) return null;
  const lus = await db.select({ id: content.id, titre: content.title, projectId: content.projectId, scheduledFor: content.scheduledFor, script: content.script })
    .from(content).where(and(
      eq(content.userId, userId), eq(content.postFormat, "reel"), isNull(content.publishedAt), isNull(content.supprimeLe),
      sql`coalesce(trim(${content.script}), '') <> ''`,
      or(isNull(content.origine), ne(content.origine, "metricool")),
    )).limit(REELS_LUS_MAX);
  const ids = lus.map((r) => r.id);
  const tachesTourner = ids.length === 0 ? [] : await db.select({ id: tasks.id, contentId: tasks.contentId, completed: tasks.completed })
    .from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.contentId, ids), isNull(tasks.archivedAt), like(tasks.title, `${PREFIXE_TOURNER}%`)));
  const choisis = reelsATourner(
    lus.map((r) => ({ id: r.id, titre: r.titre ?? "Reel", projectId: r.projectId, scheduledFor: r.scheduledFor ? new Date(r.scheduledFor).toISOString() : null, script: r.script ?? "" })),
    tachesTourner.map((t) => ({ id: t.id, contentId: t.contentId, completed: !!t.completed })),
    tache.projectId ?? null,
  );
  const pids = Array.from(new Set(choisis.map((r) => r.projectId).filter((p): p is number => p != null)));
  const noms = pids.length === 0 ? new Map<number, string>()
    : new Map((await db.select({ id: projects.id, name: projects.name }).from(projects).where(and(eq(projects.userId, userId), inArray(projects.id, pids)))).map((p) => [p.id, p.name]));
  return { reels: choisis.map((r) => ({ ...r, projet: r.projectId != null ? noms.get(r.projectId) ?? null : null })) };
}

/** « Tourné » : coche sa tâche « Tourner — … », ou la crée déjà faite (le Reel passe au montage dans l'atelier). */
export async function marquerTourne(userId: string, contentId: number): Promise<{ ok: true; tacheId: number } | { ok: false; status: number; message: string }> {
  const post = await storage.getContentById(contentId, userId);
  if (!post || (post as any).postFormat !== "reel") return { ok: false, status: 404, message: "not_found" };
  const [ouverte] = await db.select({ id: tasks.id }).from(tasks).where(and(
    eq(tasks.userId, userId), eq(tasks.contentId, contentId), isNull(tasks.archivedAt), eq(tasks.completed, false), like(tasks.title, `${PREFIXE_TOURNER}%`),
  )).limit(1);
  if (ouverte) {
    await storage.updateTask(ouverte.id, { completed: true, completedAt: new Date() } as any);
    return { ok: true, tacheId: ouverte.id };
  }
  const t = await storage.createTask({
    userId, projectId: post.projectId ?? null, contentId, title: `${PREFIXE_TOURNER}${post.title ?? "Reel"}`,
    type: "content", category: "content", source: "tournage", estimatedDuration: DUREE_TOURNER,
    scheduledDate: parisTodayString(new Date()), completed: true, completedAt: new Date(),
  } as any);
  return { ok: true, tacheId: t.id };
}
