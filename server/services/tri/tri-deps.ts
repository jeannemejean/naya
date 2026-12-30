// Branchement réel du tri des tâches qui traînent (tri.ts) : base, contexte complet, modèle.
import { and, desc, eq, gte, inArray, isNull, ne, or } from "drizzle-orm";
import { tasks } from "@shared/schema";
import { SOURCE_VIE_PERSO } from "@shared/vie-perso";
import { db } from "../../db";
import { storage } from "../../storage";
import { depot } from "../agent/depot";
import { proposerHorsConversation } from "../agent/propositions";
import { objectifTravaillable } from "../equipe/place-objectif";
import { chargerCarteMemo, etapesActives } from "../fil/carte";
import { filActifPour } from "../fil/interrupteur";
import { choisirRattachement } from "../fil/rattachement";
import { SYSTEME_TRI, lireReponseTri, promptTri, type DepsTri } from "./tri";

export const NOM_OUTIL_TRI = "trier_taches";

// Les moments perso ne regardent pas le tri ; une tâche sans source reste lue.
const travail = () => or(isNull(tasks.source), ne(tasks.source, SOURCE_VIE_PERSO));

export const depsTri: DepsTri = {
  actif: (userId) => filActifPour(userId),
  taches: (userId, ids) => ids
    ? (ids.length ? db.select().from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.id, ids), travail())) : Promise.resolve([]))
    : db.select().from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.completed, false), isNull(tasks.archivedAt), travail())),
  async objectifs(userId) {
    const carte = await chargerCarteMemo(userId, null);
    return carte.objectifs.filter((o) => objectifTravaillable(o.id, carte)).map((o) => ({
      id: o.id, titre: o.titre, projetId: o.projetId, echeance: o.dueDate ? new Date(o.dueDate).toISOString().slice(0, 10) : null,
      etapes: etapesActives(o.etapes).map((e) => e.titre),
    }));
  },
  projets: async (userId) => new Map((await storage.getProjects(userId, 200)).map((p) => [p.id, p.name])),
  faites: async (userId) => (await db.select({ titre: tasks.title }).from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.completed, true), gte(tasks.completedAt, new Date(Date.now() - 14 * 86_400_000)), travail()))
    .orderBy(desc(tasks.completedAt)).limit(40)).map((t) => t.titre),
  propositionsRecentes: (userId, depuis) => depot.propositionsCreeesDepuis(userId, [NOM_OUTIL_TRI], depuis),
  async demander(userId, e) {
    const [{ isAiBlocked, pilotageOuvertA }, { callClaudeWithContext }] = await Promise.all([import("../usage"), import("../claude")]);
    if (await isAiBlocked(userId)) return null;
    const brut = await callClaudeWithContext({
      userId, projectId: null, userMessage: promptTri(e), additionalSystemContext: SYSTEME_TRI, max_tokens: 8000,
      focus: e.objectifs.map((o) => o.titre).join(". ") || "Trier les tâches qui traînent",
      ...(await pilotageOuvertA(userId) ? { pilotage: { effort: "medium" as const, max_tokens: 16000, valide: (t: string) => lireReponseTri(t) !== null } } : {}),
    });
    return lireReponseTri(brut);
  },
  proposer: (userId, args, maintenant) => proposerHorsConversation(userId, NOM_OUTIL_TRI, args, maintenant),
  modifier: async (id, patch) => { await storage.updateTask(id, patch as any); },
  rattacher: async (userId, projectId, goalId) => choisirRattachement({ projectId, goalId }, await chargerCarteMemo(userId, null)),
  journaliser: (lignes) => storage.ajouterReprises(lignes),
  retasser: async (userId, depuis) => { await storage.fixOverlappingTasks(userId, depuis); },
};
