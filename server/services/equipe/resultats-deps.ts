// Résultats de tâche : lectures et écritures réelles. Tout porte le userId.
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "../../db";
import { livrables, taskDependencies, tasks } from "@shared/schema";
import { storage } from "../../storage";
import { livrablesDeps } from "../livrables/deps";
import { creerLivrable } from "../livrables/service";
import { rangerSouvenir } from "../memory/ranger";
import { masques } from "../atelier/ce-qui-marche-deps";
import { depsReponses } from "./reponses-deps";
import { TYPE_RESULTAT } from "./reponses";
import type { DepsResultats } from "./resultats";

export const depsResultats: DepsResultats = {
  async tache(userId, id) {
    const [t] = await db.select({ id: tasks.id, title: tasks.title, projectId: tasks.projectId, goalId: tasks.goalId, actionData: tasks.actionData })
      .from(tasks).where(and(eq(tasks.id, id), eq(tasks.userId, userId))).limit(1);
    return t ?? null;
  },
  objectifsActifs: (projetId) => storage.getActiveGoalsForProject(projetId),
  async nomProjet(userId, id) { return (await storage.getProject(id, userId))?.name ?? null; },
  async souvenir(userId, projetId, contenu) { return (await rangerSouvenir(userId, projetId, contenu, "founder", TYPE_RESULTAT)).id; },
  async livrable(tache, userId, texte, souvenirId) {
    await creerLivrable({ ...livrablesDeps, deposerMemoire: async () => ({ morceaux: 1, ids: [souvenirId] }) }, {
      userId, taskId: tache.id, taskTitle: tache.title, projectId: tache.projectId, kind: "texte", content: texte,
    });
  },
  reponses: depsReponses,
};

/** Ce que les tâches dont celle-ci dépend ont déjà donné : elle n'a pas à aller le rechercher. */
export async function relaisDe(userId: string, tacheId: number): Promise<{ titre: string; texte: string }[]> {
  const l = await db.select({ taskId: livrables.taskId, titre: tasks.title, texte: livrables.content })
    .from(taskDependencies)
    .innerJoin(tasks, and(eq(tasks.id, taskDependencies.dependsOnTaskId), eq(tasks.userId, userId)))
    .innerJoin(livrables, and(eq(livrables.taskId, tasks.id), eq(livrables.userId, userId), isNotNull(livrables.content)))
    .where(eq(taskDependencies.taskId, tacheId)).orderBy(desc(livrables.createdAt)).limit(12);
  const vues = new Set<number>();
  return l.filter((x) => x.texte?.trim() && x.taskId != null && !vues.has(x.taskId) && !!vues.add(x.taskId))
    .slice(0, 4).map((x) => ({ titre: x.titre, texte: x.texte!.trim().slice(0, 1200) }));
}

/** Met des questions en sommeil jusqu'à une date ; les anciennes mises en sommeil échues sont retirées. */
export async function endormir(userId: string, aujourdhui: string, jusqua: Record<string, string>): Promise<void> {
  const actuels = Object.fromEntries(Object.entries(await masques(userId)).filter(([cle, jour]) => !cle.startsWith("question:") || jour > aujourdhui));
  await storage.upsertUserPreferences(userId, { constatsMasques: { ...actuels, ...jusqua } });
}
export { masques };
