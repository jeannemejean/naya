// Dépendances réelles de ce que Naya écrit pour le week-end : plafond d'appels, contexte, IA, vie perso.
import { and, eq, lt, sql } from "drizzle-orm";
import { weekends } from "@shared/schema";
import { db } from "../../db";
import { langueDuCompte } from "../garde-langue";
import { buildNayaContext } from "../naya-context";
import { isAiBlocked } from "../usage";
import { depsViePerso } from "../vie-perso/deps";
import { depsWeekend } from "./deps";
import type { DepsEcrire } from "./ecrire";
import type { DepsWeekend } from "./types";

const APPELS_MAX = 8;

export const depsEcrire: DepsWeekend & DepsEcrire = {
  ...depsWeekend,
  async reserverAppel(userId, samedi) {
    if (await isAiBlocked(userId)) return false;
    // Compté et vérifié dans la même requête : deux appels ensemble ne dépassent pas le plafond.
    const r = await db.update(weekends).set({ appelsIa: sql`${weekends.appelsIa} + 1` })
      .where(and(eq(weekends.userId, userId), eq(weekends.samedi, samedi), lt(weekends.appelsIa, APPELS_MAX)))
      .returning({ id: weekends.id });
    return r.length > 0;
  },
  contexte: (userId, projectId, destinataire) => buildNayaContext(userId, projectId, undefined, { destinataire }),
  langue: langueDuCompte,
  generer: depsViePerso.generer,
  recettes: depsViePerso.recettes,
  membres: depsViePerso.membres,
};
