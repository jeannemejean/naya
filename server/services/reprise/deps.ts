// Reprise des tâches non faites — branchement réel (base, contexte, modèle).
import type { DepsAnnulation, DepsReprise } from "./index";
import { SCHEMA_REPRISE, SYSTEME_REPRISE, promptReprise } from "./decision";
import { SCHEMA_POSTS, SYSTEME_POSTS, promptPosts, type Campagne } from "./posts";

export async function depsReprise(): Promise<DepsReprise> {
  const { storage } = await import("../../storage");
  const s = storage as any;
  return {
    getUserPreferences: (u) => s.getUserPreferences(u),
    getDayAvailabilityRange: (u, a, b) => s.getDayAvailabilityRange(u, a, b),
    getTasksInRange: (u, a, b) => s.getTasksInRange(u, a, b),
    checkSlotAvailability: (u, d, h, m) => s.checkSlotAvailability(u, d, h, m),
    updateTask: (id, p) => s.updateTask(id, p),
    createTask: (t) => s.createTask(t),
    getContentById: (id, u) => s.getContentById(id, u),
    getPostsEntre: (u, a, b) => s.getPostsEntre(u, a, b),
    getTachesAtelier: (u, semaine) => s.getTachesAtelier(u, semaine),
    fixOverlappingTasks: (u, d) => s.fixOverlappingTasks(u, d),
    getActiveRituals: (u) => s.getActiveRituals(u),
    occurrenceDuRituel: (id, d) => s.getRitualTaskForDate(id, d),
    ajouterReprises: (l) => s.ajouterReprises(l),
    getTasksForContents: (u, ids) => s.getTasksForContents(u, ids),
    updateContent: (id, p) => s.updateContent(id, p),
    async aretesDependances(userId) {
      const [{ db }, { tasks, taskDependencies }, { and, eq, inArray }] = await Promise.all([
        import("../../db"), import("@shared/schema"), import("drizzle-orm"),
      ]);
      const ouvertes = await db.select({ id: tasks.id }).from(tasks)
        .where(and(eq(tasks.userId, userId), eq(tasks.completed, false)));
      const ids = ouvertes.map((t) => t.id);
      if (!ids.length) return [];
      const ens = new Set(ids);
      const l = await db.select({ taskId: taskDependencies.taskId, dependsOnTaskId: taskDependencies.dependsOnTaskId })
        .from(taskDependencies).where(inArray(taskDependencies.taskId, ids));
      return l.filter((a) => ens.has(a.dependsOnTaskId));
    },
    async cadencesDesPlans(userId, planIds) {
      const [{ db }, { plansObjectif }, { and, eq, inArray }, { planPrepareDe, cadencesDuPlan }, { friseDuPlan }] = await Promise.all([
        import("../../db"), import("@shared/schema"), import("drizzle-orm"), import("../fil/plan-placement"), import("../methodes/preparer"),
      ]);
      const m = new Map<number, { echeance: string; cadences: Map<string, { parSemaine: number; nom: string }> }>();
      if (!planIds.length) return m;
      const lignes = await db.select().from(plansObjectif)
        .where(and(eq(plansObjectif.userId, userId), inArray(plansObjectif.id, planIds), eq(plansObjectif.statut, "valide")));
      for (const l of lignes) {
        try { m.set(l.id, { echeance: String(l.echeance), cadences: cadencesDuPlan(friseDuPlan(planPrepareDe(l))) }); }
        catch (e: any) { console.warn(`[Reprise] plan ${l.id} illisible :`, e?.message ?? e); }
      }
      return m;
    },
    async suggererEcheance(planId, date) {
      const [{ db }, { sql }] = await Promise.all([import("../../db"), import("drizzle-orm")]);
      await db.execute(sql`update plans_objectif set echeance_suggeree = greatest(coalesce(echeance_suggeree, ${date}::date), ${date}::date) where id = ${planId}`);
    },
    async campagnes(userId) {
      const m = new Map<number, Campagne>();
      for (const c of await s.getCampaigns(userId)) m.set(c.id, { name: c.name, startDate: c.startDate ?? null, endDate: c.endDate ?? null });
      return m;
    },
    async salons(userId) {
      const [{ lireFiches }, { premierJour }] = await Promise.all([import("../salons/stockage"), import("@shared/salons")]);
      return new Map((await lireFiches(userId)).map((f) => [f.id, premierJour(f)]));
    },
    async placerAteliers(userId, posts, aujourdhui) {
      const { placerTachesProductionPosts } = await import("../campagne/placement");
      return placerTachesProductionPosts(storage as any, { userId, posts, aujourdhui });
    },
    async deciderPosts(userId, entree) {
      const [{ isAiBlocked }, { genererStructure }, { CLAUDE_MODELS }] = await Promise.all([
        import("../usage"), import("../ai/structure"), import("../claude"),
      ]);
      if (await isAiBlocked(userId)) return null;
      const jourParis = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(d));
      const { valeur } = await genererStructure({
        schema: SCHEMA_POSTS, system: SYSTEME_POSTS, model: CLAUDE_MODELS.smart, maxTokens: 3000,
        taskKind: "strategic_reasoning", etape: "reprise des posts jamais partis", userId,
        prompt: promptPosts({ ...entree, jourDe: (p) => jourParis(p.scheduledFor) }),
      });
      return valeur;
    },
    async evenementsAgenda(userId, debut, fin) {
      const { getCalendarEvents } = await import("../google-calendar");
      return getCalendarEvents(userId, debut, fin);
    },
    async libelles(userId) {
      const projets = new Map<number, string>();
      const objectifs = new Map<number, string>();
      for (const p of await s.getProjects(userId, 200)) {
        projets.set(p.id, p.name);
        for (const g of await s.getProjectGoals(p.id).catch(() => [])) {
          objectifs.set(g.id, `${g.title}${g.dueDate ? ` (échéance ${new Date(g.dueDate).toISOString().slice(0, 10)})` : ""}`);
        }
      }
      return { projets, objectifs };
    },
    async decider(userId, entree) {
      const [{ isAiBlocked }, { buildNayaContext }, { genererStructure }, { CLAUDE_MODELS }] = await Promise.all([
        import("../usage"), import("../naya-context"), import("../ai/structure"), import("../claude"),
      ]);
      if (await isAiBlocked(userId)) return null;
      const contexte = await buildNayaContext(userId, null, "Reprendre les tâches non faites au regard des objectifs");
      const { valeur } = await genererStructure({
        schema: SCHEMA_REPRISE, system: SYSTEME_REPRISE, model: CLAUDE_MODELS.smart, maxTokens: 8000,
        taskKind: "strategic_reasoning", etape: "reprise des tâches non faites", userId,
        prompt: promptReprise({ ...entree, contexte }),
      });
      return valeur;
    },
  };
}

export async function depsAnnulation(): Promise<DepsAnnulation> {
  const { storage } = await import("../../storage");
  const s = storage as any;
  return {
    getReprise: (id, u) => s.getReprise(id, u),
    marquerRepriseAnnulee: (id, u) => s.marquerRepriseAnnulee(id, u),
    getTask: (id) => s.getTask(id),
    occurrenceDuRituel: (id, d) => s.getRitualTaskForDate(id, d),
    updateTask: (id, p) => s.updateTask(id, p),
    fixOverlappingTasks: (u, d) => s.fixOverlappingTasks(u, d),
    getContentById: (id, u) => s.getContentById(id, u),
    updateContent: (id, p) => s.updateContent(id, p),
    async sujetDejaPrevu(userId, contentId) {
      const [{ db }, { content }, { and, eq, ne, isNotNull }] = await Promise.all([
        import("../../db"), import("@shared/schema"), import("drizzle-orm"),
      ]);
      const [p] = await db.select({ campaignId: content.campaignId, title: content.title }).from(content)
        .where(and(eq(content.id, contentId), eq(content.userId, userId))).limit(1);
      if (!p?.campaignId || !p.title) return false;
      const [autre] = await db.select({ id: content.id }).from(content).where(and(
        eq(content.userId, userId), eq(content.campaignId, p.campaignId), eq(content.title, p.title),
        ne(content.id, contentId), isNotNull(content.scheduledFor))).limit(1);
      return !!autre;
    },
    async retablirRattrapage(userId, strategieId, rattrapage) {
      const { maj } = await import("../strategie/depot");
      await maj(strategieId, userId, { rattrapage: rattrapage as any });
    },
    async retablirEtapes(userId, etats) {
      const [{ db }, { projectMilestones, milestoneConditions }, { and, eq, inArray }] = await Promise.all([
        import("../../db"), import("@shared/schema"), import("drizzle-orm"),
      ]);
      for (const e of etats) {
        await db.update(projectMilestones).set({
          status: e.status, completedAt: e.completedAt ? new Date(e.completedAt) : null, activatedAt: e.activatedAt ? new Date(e.activatedAt) : null,
        }).where(and(eq(projectMilestones.id, e.id), eq(projectMilestones.userId, userId)));
      }
      // Les tâches ouvertes du plan posées sur une étape redevenue verrouillée sortent du planning ;
      // marquées « annulee », elles reviendront avec la phase.
      const verrouillees = etats.filter((e) => e.status === "locked").map((e) => e.id);
      if (verrouillees.length) {
        const { tasks } = await import("@shared/schema");
        const { isNull, sql } = await import("drizzle-orm");
        await db.update(tasks).set({ archivedAt: new Date(), actionData: sql`coalesce(${tasks.actionData}, '{}'::jsonb) || '{"annulee": true}'::jsonb` })
          .where(and(eq(tasks.userId, userId), eq(tasks.source, "plan_rebours"), eq(tasks.completed, false), isNull(tasks.archivedAt), inArray(tasks.milestoneId, verrouillees)));
      }
      // Les conditions « après telle étape » redeviennent non remplies si cette étape ne l'est plus.
      const defaites = etats.filter((e) => e.status !== "completed" && e.status !== "skipped").map((e) => e.id);
      if (defaites.length) {
        await db.update(milestoneConditions).set({ isFulfilled: false, fulfilledAt: null })
          .where(inArray(milestoneConditions.blockedByMilestoneId, defaites));
      }
    },
  };
}
