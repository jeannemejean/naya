import { and, eq } from "drizzle-orm";
import { strategies } from "@shared/schema";
import { db } from "../../db";
import { joursOuvres } from "./adopter";
import type { DepsCampagneValidee } from "./campagne-validee";
import { maj } from "./depot";
import { depsVue } from "./vue-deps";

export const depsCampagneValidee: DepsCampagneValidee = {
  strategieDuPlan: async (userId, planId) => (await db.select().from(strategies)
    .where(and(eq(strategies.userId, userId), eq(strategies.planId, planId), eq(strategies.statut, "en_cours"))))[0] ?? null,
  plan: depsVue.plan,
  ouvre: joursOuvres,
  maj,
};
