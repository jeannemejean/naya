// Annuler un geste de Claude (specs 2026-12-21-claude-modifie-tout-etape-1 et -2) : lire, remettre ou
// retirer les lignes des tables que seuls ces gestes écrivent, pour services/agent/journal.ts.
// Lecture TOUJOURS bornée à userId. Jamais de revalidation d'un post : seul son texte revient.
import { storage } from "../../storage";
import type { LigneJournal } from "../agent/depot";

type Table = LigneJournal["table"];
type Ligne = Record<string, unknown>;

/** Les champs de `avant` à réécrire, et seulement eux ; les instants redeviennent des Date. */
export function choisir(avant: Ligne, cles: readonly string[], instants: readonly string[] = []): Ligne {
  const sortie: Ligne = {};
  for (const k of cles) {
    if (!(k in avant)) continue;
    const v = avant[k];
    sortie[k] = instants.includes(k) && typeof v === "string" ? new Date(v) : v;
  }
  return sortie;
}

export const RESTAURABLES = {
  projects: ["name", "description", "type", "projectStatus", "priorityLevel", "category", "dailyTimeBudgetHours", "monetizationIntent",
    "statusNote", "clientName", "clientContact", "clientBrief", "icon", "color"],
  project_goals: ["title", "description", "goalType", "successMode", "targetValue", "currentValue", "timeframe", "dueDate", "status"],
  project_milestones: ["title", "description", "order", "targetDate", "goalId", "pourquoi", "critique", "status", "activatedAt"],
  quick_capture_entries: ["content", "projectId", "routingStatus"],
  task_list_items: ["title", "completed", "order"],
  // Jamais autoPost, contentStatus ni postStatus : une annulation ne revalide ni ne programme.
  content: ["title", "body", "scheduledFor", "postFormat", "premierCommentaire", "campaignId"],
  // Jamais le statut : lancer, mettre en pause, reprendre restent à elle.
  campaigns: ["name", "objective", "coreMessage", "targetAudience", "startDate", "endDate"],
  target_personas: ["name", "industry", "jobTitle", "companySize", "motivations", "frustrations", "decisionTriggers", "persuasionDrivers", "preferredChannels"],
  clients: ["name", "contactName", "email", "website", "lifecycleStage", "urgencyLevel", "monthlyRetainer", "notes", "isActive"],
} as const;

const vide = (l: unknown[]) => l.length > 0;

export async function lire(table: Table, userId: string, id: number): Promise<Ligne | undefined> {
  switch (table) {
    case "project_milestones": {
      const m = await storage.getMilestone(id);
      return m && m.userId === userId ? (m as any) : undefined;
    }
    case "task_list_items": return ((await storage.getTaskListItem(id, userId)) ?? undefined) as any;
    case "content": return (await storage.getContentByIdMemeSupprime(id, userId)) as any;
    case "campaigns": return (await storage.getCampaign(id, userId)) as any;
    case "target_personas": return (await storage.getTargetPersona(id, userId)) as any;
    case "clients": {
      const c = await storage.getClient(id);
      return c && c.userId === userId ? (c as any) : undefined;
    }
    // L'offre d'un projet (id = projet) : son texte et son statut, comparés ensemble.
    case "fondations": {
      const f = await storage.getFondations(userId, id);
      return f ? { offre: f.offre ?? null, statutOffre: (f.statuts as any)?.offre ?? "vide" } : undefined;
    }
    default: throw new Error(`gestes : lecture non prise en charge pour ${table}`);
  }
}

/** Un élément créé par Claude porte-t-il quelque chose depuis ? Le supprimer l'effacerait : refus. */
export async function contenuAjoute(table: Table, userId: string, id: number): Promise<boolean> {
  switch (table) {
    case "projects": {
      const lots = await Promise.all([
        storage.getTasks(userId, undefined, id), storage.getArchivedTasks(userId, id), storage.getProjectGoals(id),
        storage.getMilestones(id, userId), storage.getContent(userId, 1, id), storage.getCampaigns(userId, id),
        storage.getTaskLists(userId, id),
        storage.getCaptureEntries(userId).then((l) => l.filter((n) => n.projectId === id)),
      ]);
      return lots.some(vide);
    }
    case "project_goals": {
      const g = await storage.getProjectGoal(id);
      if (!g) return false;
      const jalons = (await storage.getMilestones(g.projectId, userId)).filter((m) => m.goalId === id);
      if (jalons.length) return true;
      const { depsPlan } = await import("../fil/plan-deps");
      return !!(await depsPlan.planValide(userId, id));
    }
    case "project_milestones": {
      const [actives, archivees, conditions] = await Promise.all([storage.getTasks(userId), storage.getArchivedTasks(userId), storage.getMilestoneConditions(id)]);
      return [...actives, ...archivees].some((t) => t.milestoneId === id) || conditions.length > 0;
    }
    case "campaigns": {
      const [posts, taches] = await Promise.all([storage.getContent(userId, 1, undefined, id), storage.getTasks(userId, undefined, undefined, id)]);
      return posts.length > 0 || taches.length > 0;
    }
    default: return false;
  }
}

export async function restaurer(table: Table, userId: string, ligne: LigneJournal & { avant: Ligne }): Promise<void> {
  const id = Number(ligne.id);
  switch (table) {
    case "project_milestones":
      await storage.updateMilestone(id, choisir(ligne.avant, RESTAURABLES.project_milestones, ["activatedAt"]) as any);
      return;
    case "task_list_items":
      await storage.updateTaskListItem(id, userId, choisir(ligne.avant, RESTAURABLES.task_list_items) as any);
      return;
    case "content": {
      const { journaliser } = await import("../gestion-posts/historique");
      if ("supprimeLe" in ligne.avant) {
        if (ligne.avant.supprimeLe == null) {
          if (!(await storage.restaurerContenu(id, userId))) throw new Error("contenu : pas dans la corbeille");
          await journaliser(userId, id, "restaure", { annulation: true });
        } else {
          if (!(await storage.mettreALaCorbeille(id, userId))) throw new Error("contenu : publication en cours");
          await journaliser(userId, id, "supprime", { annulation: true });
        }
      }
      const champs = choisir(ligne.avant, RESTAURABLES.content, ["scheduledFor"]);
      if (Object.keys(champs).length) await storage.updateContent(id, champs as any);
      return;
    }
    case "campaigns":
      await storage.updateCampaign(id, userId, choisir(ligne.avant, RESTAURABLES.campaigns) as any);
      return;
    case "target_personas":
      await storage.updateTargetPersona(id, userId, choisir(ligne.avant, RESTAURABLES.target_personas) as any);
      return;
    case "clients":
      await storage.updateClient(id, choisir(ligne.avant, RESTAURABLES.clients) as any);
      return;
    // Le texte et le statut d'avant : une offre qu'elle avait validée le redevient.
    case "fondations":
      await storage.upsertFondations(userId, id, { offre: ligne.avant.offre ?? null, statuts: { offre: ligne.avant.statutOffre } } as any);
      return;
    default: throw new Error(`gestes : remise non prise en charge pour ${table}`);
  }
}

/** Retire un élément créé par Claude (annulation de la création), après `contenuAjoute`. */
export async function supprimer(table: Table, userId: string, id: number): Promise<void> {
  switch (table) {
    case "projects": await storage.deleteProject(id, userId); return;
    case "project_goals": await storage.deleteProjectGoal(id); return;
    case "project_milestones": await storage.deleteMilestone(id, userId); return;
    case "task_list_items": await storage.deleteTaskListItem(id, userId); return;
    case "campaigns": await storage.deleteCampaign(id, userId); return;
    case "target_personas": await storage.deleteTargetPersona(id, userId); return;
    // Comme « Supprimer » à l'écran : désactivé, jamais effacé (des tâches peuvent y renvoyer).
    case "clients": await storage.deleteClient(id); return;
    default: throw new Error(`gestes : ${table} n'est jamais créé par un geste`);
  }
}
