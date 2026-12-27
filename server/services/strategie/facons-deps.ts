// Branchement en base et à l'IA des façons et de leur plan (facons.ts reste testable).
import { and, count, eq, inArray } from "drizzle-orm";
import { projectMilestones } from "@shared/schema";
import { db } from "../../db";
import { callClaudeWithContext, CLAUDE_MODELS } from "../claude";
import { depsChoix, familleDeLObjectif } from "../methodes/choisir";
import { depsPreparer, preparerPlan } from "../methodes/preparer";
import { isAiBlocked } from "../usage";
import { joursOuvres } from "./adopter";
import { conclues } from "./depot";
import type { DepsFacons } from "./facons";
import { depsVue } from "./vue-deps";

export const depsFacons: DepsFacons = {
  iaBloquee: isAiBlocked,
  famille: (o) => familleDeLObjectif(o, depsChoix),
  demander: ({ userId, projectId, consigne, focus }) => callClaudeWithContext({
    userId, projectId, userMessage: consigne, focus, model: CLAUDE_MODELS.smart, max_tokens: 1200, temperature: 0.6,
  }),
  lecons: async (userId, projectId) => (await conclues(userId, projectId)).filter((s) => s.lecon?.trim())
    .map((s) => ({ but: s.but, facon: s.facon?.titre ?? null, verdict: s.verdict ?? null, lecon: s.lecon!.trim() })),
  preparer: (o, maintenant, options) => preparerPlan(o, maintenant, depsPreparer, options),
  ouvre: joursOuvres,
  vacances: depsVue.vacances,
  async etapesOuvertes(userId, goalId) {
    const [l] = await db.select({ n: count() }).from(projectMilestones)
      .where(and(eq(projectMilestones.userId, userId), eq(projectMilestones.goalId, goalId), inArray(projectMilestones.status, ["locked", "unlocked", "active"])));
    return Number(l?.n ?? 0);
  },
};
