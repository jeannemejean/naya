// Branchements réels de « quand X, alors Y » : règles, IA, création des tâches, message du compagnon.
import { and, eq, gte, isNotNull, isNull, lt, ne, or } from "drizzle-orm";
import { milestoneTriggers, quickCaptureEntries, tasks, taskWorkspaceEntries } from "@shared/schema";
import { horsViePerso, SOURCE_VIE_PERSO } from "@shared/vie-perso";
import { db } from "../../db";
import { storage } from "../../storage";
import { callClaudeWithContext, CLAUDE_MODELS } from "../claude";
import { isolerJson } from "../ai/json-modele";
import { imposerLangueDuCompte, langueDuCompte } from "../garde-langue";
import { filtrerTachesGenerees } from "../filtre-taches-generees";
import { marquerTachesDesJalonsVerrouilles } from "../jalons-verrouilles";
import { creerTache } from "../taches/ecrire-tache";
import { projetsDuWeekend } from "../weekend/hors-semaine";
import { declencherRegles, type Candidate, type DepsQuandAlors, type Evenement, type TacheSuite } from "./declencher";

const suivie = (userId: string, id: number) => and(eq(milestoneTriggers.id, id), eq(milestoneTriggers.userId, userId));

/**
 * Ce que l'IA a déjà refusé : la relecture de deux jours ne repose pas la même question chaque matin.
 * Gardé en mémoire ; un redémarrage repose la question une fois, sans plus.
 */
const refusees = new Set<string>();
const cleRefus = ({ regle, evenement }: Candidate) => `${regle.id}|${evenement.tacheId ?? ""}|${evenement.texte.slice(0, 300)}`;

export const depsQuandAlors: DepsQuandAlors = {
  async regles(userId) {
    return (await storage.getMilestoneTriggers(userId, "watching")).map((r) => ({
      id: r.id, projectId: r.projectId, condition: r.rawCondition, resume: r.conditionSummary || r.rawCondition, mode: r.schedulingMode, creeLe: r.createdAt,
      motsCles: Array.isArray(r.conditionKeywords) ? (r.conditionKeywords as string[]) : [],
      taches: (Array.isArray(r.tasksToUnlock) ? (r.tasksToUnlock as TacheSuite[]) : []).filter((t) => typeof t?.title === "string" && t.title.trim()),
    }));
  },

  async confirmer(userId, candidates) {
    const aLire = candidates.map((c, rang) => ({ ...c, rang })).filter((c) => !refusees.has(cleRefus(c)));
    if (aLire.length === 0) return new Set();
    const lignes = aLire.map(({ regle, evenement, rang }) =>
      `- cas ${rang} : « ${regle.condition} » (condition : ${regle.resume}). Ce qui vient d'arriver : ${evenement.tacheId != null ? "tâche terminée" : "note déposée"} « ${evenement.texte.slice(0, 300)} »`);
    const brut = await callClaudeWithContext({
      userId, projectId: aLire[0].regle.projectId, model: CLAUDE_MODELS.fast, max_tokens: 200,
      userMessage: `L'utilisatrice a écrit des règles « quand ceci arrive, alors faire cela ». Pour chaque cas, dis si ce qui vient d'arriver prouve que la condition est remplie.
Préparer, envoyer ou relancer n'est pas obtenir : « Envoyer le devis » ne veut pas dire « devis signé ». Dans le doute, la condition n'est pas remplie.

${lignes.join("\n")}

Réponds seulement avec ce JSON : {"remplis":[numéros des cas remplis]}`,
    });
    const lu = JSON.parse(isolerJson(brut));
    if (!Array.isArray(lu?.remplis)) throw new Error("réponse illisible : « remplis » absent");
    const rangs = new Set(aLire.map((c) => c.rang));
    const remplis = new Set<number>(lu.remplis.map(Number).filter((r: number) => rangs.has(r)));
    if (refusees.size > 2000) refusees.clear();
    for (const c of aLire) if (!remplis.has(c.rang)) refusees.add(cleRefus(c));
    return remplis;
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
    const rappel = fr ? `${cause} Tu m'avais dit : « ${regle.condition} ».` : `${cause} You had told me: “${regle.condition}”.`;
    const suite = titres.length > 0
      ? (fr ? `J'ai donc ajouté à ta semaine : ${liste}.` : `So I added to your week: ${liste}.`)
      : (fr ? "C'est le moment : je n'ai rien ajouté à ta semaine, la suite est entre tes mains." : "Now is the time: I added nothing to your week, the next step is yours.");
    const message = `${rappel} ${suite}`;
    await storage.createPendingMessage({ userId, message, triggerType: "quand_alors", lien: "/semaine" } as any);
  },
};

/** Ce qui est arrivé depuis ce moment : tâches terminées, idées déposées, notes écrites dans une tâche. */
async function evenementsDepuis(userId: string, depuis: Date, jusqua: Date): Promise<Evenement[]> {
  const [faites, idees, notes] = await Promise.all([
    db.select({ id: tasks.id, texte: tasks.title, projectId: tasks.projectId, le: tasks.completedAt }).from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.completed, true), isNotNull(tasks.completedAt), gte(tasks.completedAt, depuis), lt(tasks.completedAt, jusqua),
        or(isNull(tasks.source), ne(tasks.source, SOURCE_VIE_PERSO)))),
    db.select({ texte: quickCaptureEntries.content, projectId: quickCaptureEntries.projectId, le: quickCaptureEntries.createdAt }).from(quickCaptureEntries)
      .where(and(eq(quickCaptureEntries.userId, userId), gte(quickCaptureEntries.createdAt, depuis), lt(quickCaptureEntries.createdAt, jusqua))),
    db.select({ texte: taskWorkspaceEntries.content, projectId: taskWorkspaceEntries.projectId, le: taskWorkspaceEntries.updatedAt }).from(taskWorkspaceEntries)
      .innerJoin(tasks, eq(tasks.id, taskWorkspaceEntries.taskId))
      .where(and(eq(taskWorkspaceEntries.userId, userId), ne(taskWorkspaceEntries.source, "ai"), gte(taskWorkspaceEntries.updatedAt, depuis), lt(taskWorkspaceEntries.updatedAt, jusqua),
        // Ni ce qu'elle écrit dans un moment perso.
        or(isNull(tasks.source), ne(tasks.source, SOURCE_VIE_PERSO)))),
  ]);
  return [
    ...faites.map((t): Evenement => ({ texte: t.texte, projectId: t.projectId, tacheId: t.id, le: t.le })),
    ...[...idees, ...notes].map((c): Evenement => ({ texte: c.texte, projectId: c.projectId, tacheId: null, le: c.le })),
  ];
}

/** Le seul point d'entrée : ces événements, ou tout ce qui est arrivé depuis deux jours. `projetDemande` : celui qu'elle fait préparer, même s'il se fait le week-end. */
export async function verifierRegles(userId: string, quoi: Evenement[] | "48h", premierJour: string, projetDemande?: number | null): Promise<{ regles: number; taches: number }> {
  const maintenant = new Date();
  // Un moment perso coché ne remplit aucune règle.
  const evenements = quoi === "48h" ? await evenementsDepuis(userId, new Date(maintenant.getTime() - 48 * 3_600_000), maintenant) : horsViePerso(quoi);
  if (evenements.length === 0) return { regles: 0, taches: 0 };
  // Un projet qui se fait le week-end ne reçoit pas de tâche en semaine : ses règles restent suivies.
  const weekend = await projetsDuWeekend(userId);
  const deSemaine = (x: { projectId: number | null }) => x.projectId == null || x.projectId === projetDemande || !weekend.has(x.projectId);
  return declencherRegles(userId, evenements.filter(deSemaine), premierJour, {
    ...depsQuandAlors, regles: async (u) => (await depsQuandAlors.regles(u)).filter(deSemaine),
  });
}
