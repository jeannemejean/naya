// Accès en base de l'agent omniscient. Isolé dans un objet `depot` pour être mockable dans
// les tests : aucune requête ici n'échappe au filtre sur user_id.
import { and, desc, eq, gt, gte, inArray, isNotNull, like, or } from "drizzle-orm";
import { db } from "../../db";
import {
  agentActions,
  agentPropositions,
  type AgentAction,
  type AgentProposition,
} from "@shared/schema";
import type { Changement } from "@shared/agent";

// Une ligne touchée par une action directe : de quoi la remettre en l'état (annulation).
export interface LigneJournal {
  table: "tasks" | "quick_capture_entries" | "task_lists" | "memory_entries" | "user_preferences"
    | "projects" | "brand_dna" | "project_goals" | "project_proofs" | "recurring_rituals" | "envois" | "task_workspace_entries" | "livrables"
    // Gestes de Claude par le connecteur (services/gestes).
    | "project_milestones" | "task_list_items" | "content" | "campaigns"
    | "target_personas" | "clients" | "fondations";
  id: number | string;
  avant: Record<string, unknown> | null; // null = créée par l'action
  apres: Record<string, unknown>;
}

export type MajProposition = Partial<Pick<AgentProposition, "statut" | "resultat">>;

export const depot = {
  async ajouterAction(userId: string, outil: string, resume: string, lignes: LigneJournal[]): Promise<AgentAction> {
    const [a] = await db.insert(agentActions).values({ userId, outil, resume, lignes }).returning();
    return a;
  },

  async getAction(id: number, userId: string): Promise<AgentAction | undefined> {
    const [a] = await db.select().from(agentActions)
      .where(and(eq(agentActions.id, id), eq(agentActions.userId, userId)))
      .limit(1);
    return a;
  },

  async marquerAnnulee(id: number, userId: string, quand: Date): Promise<void> {
    await db.update(agentActions).set({ annuleeAt: quand })
      .where(and(eq(agentActions.id, id), eq(agentActions.userId, userId)));
  },

  // Parmi ces actions, celles que l'utilisatrice a annulées (une seule requête, bornée à elle).
  async actionsAnnulees(userId: string, ids: number[]): Promise<{ id: number; resume: string }[]> {
    if (ids.length === 0) return [];
    return db.select({ id: agentActions.id, resume: agentActions.resume }).from(agentActions)
      .where(and(eq(agentActions.userId, userId), inArray(agentActions.id, ids), isNotNull(agentActions.annuleeAt)));
  },

  // Actions annulées depuis `depuis` (bornée à l'utilisatrice), la plus récente d'abord.
  async annuleesDepuis(userId: string, depuis: Date): Promise<{ resume: string; annuleeAt: Date }[]> {
    const l = await db.select({ resume: agentActions.resume, annuleeAt: agentActions.annuleeAt }).from(agentActions)
      .where(and(eq(agentActions.userId, userId), gte(agentActions.annuleeAt, depuis)))
      .orderBy(desc(agentActions.annuleeAt)).limit(10);
    return l.filter((x): x is { resume: string; annuleeAt: Date } => !!x.annuleeAt);
  },

  // Gestes de Claude par le connecteur, et ceux que Naya fait d'elle-même (« naya: », les stories
  // réécrites), depuis `depuis` (bornée à l'utilisatrice), le plus récent d'abord.
  async actionsDuConnecteur(userId: string, depuis: Date): Promise<{ id: number; outil: string; resume: string; createdAt: Date | null; annuleeAt: Date | null }[]> {
    return db.select({ id: agentActions.id, outil: agentActions.outil, resume: agentActions.resume, createdAt: agentActions.createdAt, annuleeAt: agentActions.annuleeAt })
      .from(agentActions)
      .where(and(eq(agentActions.userId, userId), or(like(agentActions.outil, "connecteur:%"), like(agentActions.outil, "naya:%")), gte(agentActions.createdAt, depuis)))
      .orderBy(desc(agentActions.createdAt), desc(agentActions.id)).limit(30);
  },

  async ajouterProposition(
    userId: string,
    outil: string,
    args: unknown,
    changements: Changement[],
    empreinte: unknown,
    expireA: Date,
  ): Promise<AgentProposition> {
    const [p] = await db.insert(agentPropositions).values({
      userId, outil, arguments: args, changements, empreinte, statut: "en_attente", expireA,
    }).returning();
    return p;
  },

  // Propositions encore ouvertes de ces outils (en attente et pas expirées), la plus récente d'abord.
  async propositionsEnAttente(userId: string, outils: string[], maintenant: Date): Promise<AgentProposition[]> {
    if (outils.length === 0) return [];
    return db.select().from(agentPropositions)
      .where(and(
        eq(agentPropositions.userId, userId),
        eq(agentPropositions.statut, "en_attente"),
        inArray(agentPropositions.outil, outils),
        gt(agentPropositions.expireA, maintenant),
      ))
      .orderBy(desc(agentPropositions.createdAt));
  },

  // Propositions de ces outils créées depuis `depuis`, QUEL QUE SOIT leur statut (en attente,
  // validées, annulées, expirées), la plus récente d'abord : « déjà proposée aujourd'hui ? ».
  async propositionsCreeesDepuis(userId: string, outils: string[], depuis: Date): Promise<AgentProposition[]> {
    if (outils.length === 0) return [];
    return db.select().from(agentPropositions)
      .where(and(
        eq(agentPropositions.userId, userId),
        inArray(agentPropositions.outil, outils),
        gte(agentPropositions.createdAt, depuis),
      ))
      .orderBy(desc(agentPropositions.createdAt));
  },

  // Le sort de ces propositions (une seule requête, bornée à elle), pour l'historique du modèle.
  async etatsPropositions(userId: string, ids: number[]): Promise<{ id: number; statut: string; expireA: Date; echecs: number }[]> {
    if (ids.length === 0) return [];
    const l = await db.select({ id: agentPropositions.id, statut: agentPropositions.statut, expireA: agentPropositions.expireA, resultat: agentPropositions.resultat })
      .from(agentPropositions)
      .where(and(eq(agentPropositions.userId, userId), inArray(agentPropositions.id, ids)));
    return l.map((p) => ({ id: p.id, statut: p.statut ?? "en_attente", expireA: p.expireA, echecs: ((p.resultat as any)?.echecs ?? []).length }));
  },

  async getProposition(id: number, userId: string): Promise<AgentProposition | undefined> {
    const [p] = await db.select().from(agentPropositions)
      .where(and(eq(agentPropositions.id, id), eq(agentPropositions.userId, userId)))
      .limit(1);
    return p;
  },

  async majProposition(id: number, userId: string, patch: MajProposition): Promise<AgentProposition | undefined> {
    const [p] = await db.update(agentPropositions).set(patch)
      .where(and(eq(agentPropositions.id, id), eq(agentPropositions.userId, userId)))
      .returning();
    return p;
  },

  // Complète les arguments d'une proposition encore en attente (un texte long écrit après coup).
  // Déjà validée, annulée ou expirée : rien ne change.
  async completerArguments(id: number, userId: string, args: unknown): Promise<boolean> {
    const lignes = await db.update(agentPropositions).set({ arguments: args })
      .where(and(
        eq(agentPropositions.id, id),
        eq(agentPropositions.userId, userId),
        eq(agentPropositions.statut, "en_attente"),
      ))
      .returning({ id: agentPropositions.id });
    return lignes.length > 0;
  },

  // Fait sortir une proposition de l'attente, ATOMIQUEMENT : la mise à jour ne touche la ligne
  // que si elle est encore `en_attente`. Deux clics simultanés sur « Valider » : un seul
  // obtient `true` et exécute, l'autre `false` (déjà traitée). Jamais deux exécutions.
  async reclamerProposition(
    id: number,
    userId: string,
    statut: "validee" | "annulee" | "expiree",
  ): Promise<boolean> {
    const lignes = await db.update(agentPropositions).set({ statut })
      .where(and(
        eq(agentPropositions.id, id),
        eq(agentPropositions.userId, userId),
        eq(agentPropositions.statut, "en_attente"),
      ))
      .returning({ id: agentPropositions.id });
    return lignes.length > 0;
  },
};
