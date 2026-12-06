// Dépendances réelles du passage des urgences (accueil v2).
import { storage } from "../../storage";
import { accueilV2ActifPour } from "../fil/interrupteur";
import { creerTache } from "../taches/ecrire-tache";
import type { DepsUrgences } from "./urgences";

export const depsUrgences: DepsUrgences = {
  actif: (u) => accueilV2ActifPour(u),
  postsEntre: (userId, debut, fin) => storage.getPostsEntre(userId, debut, fin) as any,
  async tachesOuvertesDesPosts(userId, ids) {
    if (ids.length === 0) return [];
    const taches = await storage.getTasksForContents(userId, ids);
    return taches.filter((t) => !t.completed && !t.archivedAt && t.contentId != null)
      .map((t) => ({ contentId: t.contentId!, source: t.source ?? null }));
  },
  async creerTache(userId, t) {
    // Date sans heure : le chemin d'écriture la pose au premier créneau libre du jour.
    const r = await creerTache(userId, t as unknown as Record<string, unknown>);
    if (!r.ok) { console.error(`[accueil] tâche urgente refusée (user=${userId}) : ${r.message}`); return false; }
    await storage.fixOverlappingTasks(userId, t.scheduledDate).catch((e: any) => console.error("[accueil] re-tassage :", e?.message ?? e));
    return true;
  },
};
