// Branchements réels de « quand X, alors Y » : règles, IA, création des tâches, message du compagnon.
import { and, eq, gte, isNotNull, lt, ne } from "drizzle-orm";
import { milestoneTriggers, quickCaptureEntries, tasks, taskWorkspaceEntries } from "@shared/schema";
import { db } from "../../db";
import { storage } from "../../storage";
import { callClaudeWithContext, CLAUDE_MODELS } from "../claude";
import { isolerJson } from "../ai/json-modele";
import { imposerLangueDuCompte, langueDuCompte } from "../garde-langue";
import { filtrerTachesGenerees } from "../filtre-taches-generees";
import { marquerTachesDesJalonsVerrouilles } from "../jalons-verrouilles";
import { creerTache } from "../taches/ecrire-tache";
import { declencherRegles, type DepsQuandAlors, type Evenement, type TacheSuite } from "./declencher";

const suivie = (userId: string, id: number) => and(eq(milestoneTriggers.id, id), eq(milestoneTriggers.userId, userId));

export const depsQuandAlors: DepsQuandAlors = {
  async regles(userId) {
    return (await storage.getMilestoneTriggers(userId, "watching")).map((r) => ({
      id: r.id, projectId: r.projectId, condition: r.rawCondition, resume: r.conditionSummary || r.rawCondition, mode: r.schedulingMode,
      motsCles: Array.isArray(r.conditionKeywords) ? (r.conditionKeywords as string[]) : [],
      taches: (Array.isArray(r.tasksToUnlock) ? (r.tasksToUnlock as TacheSuite[]) : []).filter((t) => typeof t?.title === "string" && t.title.trim()),
    }));
  },

  async confirmer(userId, candidates) {
    const lignes = candidates.map(({ regle, evenement }) =>
      `- règle ${regle.id} : « ${regle.condition} » (condition : ${regle.resume}). Ce qui vient d'arriver : ${evenement.tacheId != null ? "tâche terminée" : "note déposée"} « ${evenement.texte.slice(0, 300)} »`);
    const brut = await callClaudeWithContext({
      userId, projectId: candidates[0].regle.projectId, model: CLAUDE_MODELS.fast, max_tokens: 200,
      userMessage: `L'utilisatrice a écrit des règles « quand ceci arrive, alors faire cela ». Pour chacune, dis si ce qui vient d'arriver prouve que la condition est remplie.
Préparer, envoyer ou relancer n'est pas obtenir : « Envoyer le devis » ne veut pas dire « devis signé ». Dans le doute, la règle n'est pas remplie.

${lignes.join("\n")}

Réponds seulement avec ce JSON : {"remplies":[numéros des règles remplies]}`,
    });
    const lu = JSON.parse(isolerJson(brut));
    const connues = new Set(candidates.map((c) => c.regle.id));
    return new Set((Array.isArray(lu?.remplies) ? lu.remplies : []).map(Number).filter((id: number) => connues.has(id)));
  },

  async reserver(userId, regleId, tacheId) {
    const l = await db.update(milestoneTriggers).set({ status: "triggered", triggeredAt: new Date(), triggeredByTaskId: tacheId, updatedAt: new Date() })
      .where(and(suivie(userId, regleId), eq(milestoneTriggers.status, "watching"))).returning({ id: milestoneTriggers.id });
    return l.length > 0;
  },
  async rendre(userId, regleId) {
    await db.update(milestoneTriggers).set({ status: "watching", triggeredAt: null, triggeredByTaskId: null, updatedAt: new Date() }).where(suivie(userId, regleId));
  },

  async filtrer(userId, taches, projectId) {
    const copies = taches.map((t) => ({ ...t }));
    await marquerTachesDesJalonsVerrouilles(copies, userId, projectId);
    const gardees = filtrerTachesGenerees(copies, "règle quand-alors");
    await imposerLangueDuCompte(gardees as any[], userId);
    return gardees;
  },

  async creer(userId, t, { projectId, regleId, aPartirDu }) {
    const duree = t.estimatedDuration || 30;
    const creneau = await storage.findFirstFreeSlot(userId, aPartirDu, duree);
    const r = await creerTache(userId, {
      title: t.title, description: t.description ?? "", type: t.type || "admin", category: t.category || "planning", priority: t.priority || 3,
      estimatedDuration: duree, taskEnergyType: t.taskEnergyType || "execution", projectId, source: "milestone_trigger", milestoneTriggerId: regleId,
      scheduledDate: creneau.date, scheduledTime: creneau.time,
    });
    return r.ok ? { jour: r.tache.scheduledDate ?? null } : null;
  },

  async prevenir(userId, regle, evenement, titres) {
    const fr = (await langueDuCompte(userId)) !== "en";
    const liste = titres.map((x) => (fr ? `« ${x} »` : `“${x}”`)).join(", ");
    const dit = evenement.texte.replace(/\s+/g, " ").trim();
    const texte = dit.length > 120 ? `${dit.slice(0, 119).trimEnd()}…` : dit;
    const cause = evenement.tacheId != null
      ? (fr ? `Tu as terminé « ${texte} ».` : `You finished “${texte}”.`)
      : (fr ? `Tu as noté « ${texte} ».` : `You noted “${texte}”.`);
    const message = fr ? `${cause} Tu m'avais dit : « ${regle.condition} ». J'ai donc ajouté à ta semaine : ${liste}.` : `${cause} You had told me: “${regle.condition}”. So I added to your week: ${liste}.`;
    await storage.createPendingMessage({ userId, message, triggerType: "quand_alors", lien: "/semaine" } as any);
  },
};

/** Ce qui est arrivé depuis ce moment : tâches terminées, idées déposées, notes écrites dans une tâche. */
async function evenementsDepuis(userId: string, depuis: Date, jusqua: Date): Promise<Evenement[]> {
  const [faites, idees, notes] = await Promise.all([
    db.select({ id: tasks.id, texte: tasks.title, projectId: tasks.projectId }).from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.completed, true), isNotNull(tasks.completedAt), gte(tasks.completedAt, depuis), lt(tasks.completedAt, jusqua))),
    db.select({ texte: quickCaptureEntries.content, projectId: quickCaptureEntries.projectId }).from(quickCaptureEntries)
      .where(and(eq(quickCaptureEntries.userId, userId), gte(quickCaptureEntries.createdAt, depuis), lt(quickCaptureEntries.createdAt, jusqua))),
    db.select({ texte: taskWorkspaceEntries.content, projectId: taskWorkspaceEntries.projectId }).from(taskWorkspaceEntries)
      .where(and(eq(taskWorkspaceEntries.userId, userId), ne(taskWorkspaceEntries.source, "ai"), gte(taskWorkspaceEntries.updatedAt, depuis), lt(taskWorkspaceEntries.updatedAt, jusqua))),
  ]);
  return [
    ...faites.map((t): Evenement => ({ texte: t.texte, projectId: t.projectId, tacheId: t.id })),
    ...[...idees, ...notes].map((c): Evenement => ({ texte: c.texte, projectId: c.projectId, tacheId: null })),
  ];
}

/** Le seul point d'entrée : ces événements, ou tout ce qui est arrivé depuis deux jours. */
export async function verifierRegles(userId: string, quoi: Evenement[] | "48h", premierJour: string): Promise<{ regles: number; taches: number }> {
  const maintenant = new Date();
  const evenements = quoi === "48h" ? await evenementsDepuis(userId, new Date(maintenant.getTime() - 48 * 3_600_000), maintenant) : quoi;
  return declencherRegles(userId, evenements, premierJour, depsQuandAlors);
}
