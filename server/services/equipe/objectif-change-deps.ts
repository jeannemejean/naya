// « L'objectif a changé » : lectures et écritures réelles. Tout porte le userId.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../../db";
import { memoryEntries } from "@shared/schema";
import { storage } from "../../storage";
import { objectifPorte } from "../strategie/garde";
import { depsReponses } from "./reponses-deps";
import type { DepsObjectifChange } from "./objectif-change";

export const depsObjectifChange: DepsObjectifChange = {
  projet: depsReponses.projet,
  async objectif(userId, id) {
    const g = await storage.getProjectGoal(id);
    // L'objectif se lit sans compte : il n'est à elle que si son projet l'est.
    if (!g || !(await storage.getProject(g.projectId, userId))) return null;
    return {
      id: g.id, projetId: g.projectId, titre: g.title, description: g.description ?? null, cible: g.targetValue ?? null, actuel: g.currentValue ?? null,
      periode: g.timeframe ?? null, echeance: g.dueDate ?? null, statut: g.status, strategie: await objectifPorte(userId, g),
    };
  },
  retenir: depsReponses.retenir,
  async oublier(userId, projetId, types) {
    await db.update(memoryEntries).set({ supersededAt: new Date() }).where(and(
      eq(memoryEntries.userId, userId), eq(memoryEntries.projectId, projetId), inArray(memoryEntries.entryType, types), isNull(memoryEntries.supersededAt),
    ));
  },
  maj: (id, champs) => storage.updateProjectGoal(id, champs),
};
