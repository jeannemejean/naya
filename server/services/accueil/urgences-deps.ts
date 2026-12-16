// Dépendances réelles du passage des urgences (accueil v2).
import { and, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { db } from "../../db";
import { content, tasks } from "@shared/schema";
import { storage } from "../../storage";
import { accueilV2ActifPour } from "../fil/interrupteur";
import { archiverTache, creerTache } from "../taches/ecrire-tache";
import { joursTravaillesSuivants } from "../fil/allegement";
import { plusJours } from "@shared/atelier";
import { SOURCE_URGENCE, type DepsUrgences, type GenreUrgence } from "./urgences";

const JOUR = 86400000;
const jourParis = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);

export const depsUrgences: DepsUrgences = {
  actif: (u) => accueilV2ActifPour(u),
  postsEntre: (userId, debut, fin) => storage.getPostsEntre(userId, debut, fin) as any,
  async postsParIds(userId, ids) {
    if (ids.length === 0) return [];
    return db.select().from(content).where(and(eq(content.userId, userId), inArray(content.id, ids))) as any;
  },
  async tachesUrgences(userId) {
    const lignes = await db.select({
      id: tasks.id, contentId: tasks.contentId, actionData: tasks.actionData, title: tasks.title,
      completed: tasks.completed, archivedAt: tasks.archivedAt, createdAt: tasks.createdAt,
    }).from(tasks).where(and(
      eq(tasks.userId, userId), eq(tasks.source, SOURCE_URGENCE),
      or(gte(tasks.createdAt, new Date(Date.now() - 8 * JOUR)), and(eq(tasks.completed, false), isNull(tasks.archivedAt))),
    ));
    return lignes.filter((l) => l.contentId != null).map((l) => ({
      id: l.id, contentId: l.contentId!,
      genre: (((l.actionData as any)?.genre as GenreUrgence | undefined) ?? (l.title.startsWith("Republier") ? "republier" : "valider")),
      ouverte: !l.completed && !l.archivedAt,
      creeLe: l.createdAt ? jourParis(new Date(l.createdAt)) : "",
    }));
  },
  async jourTravaille(userId, jour) {
    const prefs = await storage.getUserPreferences(userId).catch(() => null);
    return joursTravaillesSuivants(plusJours(jour, -1), prefs?.workDays, 1)[0] ?? jour;
  },
  async creerTache(userId, t) {
    // Date sans heure : le chemin d'écriture la pose au premier créneau libre du jour.
    const r = await creerTache(userId, t as unknown as Record<string, unknown>);
    if (!r.ok) { console.error(`[accueil] tâche urgente refusée (user=${userId}) : ${r.message}`); return false; }
    await storage.fixOverlappingTasks(userId, t.scheduledDate).catch((e: any) => console.error("[accueil] re-tassage :", e?.message ?? e));
    return true;
  },
  async archiverTache(userId, taskId) {
    const r = await archiverTache(userId, taskId);
    if (!r.ok) console.error(`[accueil] urgence non archivée (user=${userId}, tâche ${taskId}) : ${r.message}`);
  },
};
