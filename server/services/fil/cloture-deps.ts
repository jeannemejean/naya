// Les vraies sources de la clôture du vendredi (base, tâches).
// Séparées de cloture.ts pour que ses tests n'importent pas la base.
import { and, eq, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "../../db";
import { tasks } from "@shared/schema";
import { creerTache } from "../taches/ecrire-tache";
import { SOURCE_CLOTURE, type DepsCloture } from "./cloture";

export const depsCloture: DepsCloture = {
  async tachesOuvertes(userId, creeesAvant, aujourdhui) {
    return db.select().from(tasks).where(and(
      eq(tasks.userId, userId), eq(tasks.completed, false), isNull(tasks.archivedAt), lt(tasks.createdAt, creeesAvant),
      // Une tâche déjà placée plus tard n'est pas à trancher.
      or(isNull(tasks.scheduledDate), lte(tasks.scheduledDate, aujourdhui)),
    ));
  },
  async clotureDejaPosee(userId, semaine) {
    // Toute tâche de clôture de la semaine, faite ou archivée comprise.
    const [t] = await db.select({ id: tasks.id }).from(tasks).where(and(
      eq(tasks.userId, userId), eq(tasks.source, SOURCE_CLOTURE),
      sql`${tasks.actionData} -> 'cloture' ->> 'semaine' = ${semaine}`,
    )).limit(1);
    return !!t;
  },
  creerTache: (userId, donnees) => creerTache(userId, donnees),
};
