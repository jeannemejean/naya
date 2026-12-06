// Dépendances réelles de la reprise unique (spec 2026-12-06, objectif 2d).
import { and, desc, eq, inArray, isNull, notLike } from "drizzle-orm";
import { agentPropositions, memoryEntries } from "@shared/schema";
import { db } from "../../db";
import { storage } from "../../storage";
import { PREFIXE_RYTHME } from "../campagne/rythme";
import { MAX_SOUVENIRS, SCHEMA_REPRISE, type DepsReprise } from "./reprise";

export const depsReprise: DepsReprise = {
  async dejaProposee(userId) {
    // Quel que soit son statut (en attente, validée, annulée, expirée) : la reprise n'a lieu qu'une fois.
    const [l] = await db.select({ id: agentPropositions.id }).from(agentPropositions)
      .where(and(eq(agentPropositions.userId, userId), eq(agentPropositions.outil, "reprendre_regles"))).limit(1);
    return !!l;
  },
  async marquerTentee(userId) {
    // Une ligne close (statut « annulee », déjà expirée) : jamais montrée, elle suffit à dejaProposee.
    const maintenant = new Date();
    await db.insert(agentPropositions).values({
      userId, outil: "reprendre_regles", arguments: { regles: [], tentative: true }, changements: [], empreinte: [],
      statut: "annulee", expireA: maintenant,
    });
  },
  async souvenirs(userId) {
    const lignes = await db.select({ content: memoryEntries.content }).from(memoryEntries).where(and(
      eq(memoryEntries.userId, userId),
      inArray(memoryEntries.fil, ["cap", "founder"]),
      inArray(memoryEntries.entryType, ["préférence", "décision"]),
      isNull(memoryEntries.supersededAt),
      // Le rythme a son propre réglage : il n'est pas repris comme règle de texte.
      notLike(memoryEntries.content, `${PREFIXE_RYTHME}%`),
    )).orderBy(desc(memoryEntries.createdAt)).limit(MAX_SOUVENIRS);
    return lignes.map((l) => l.content);
  },
  async projets(userId) {
    return (await storage.getProjects(userId)).map((p) => ({ id: p.id, nom: p.name }));
  },
  async generer(system, prompt, userId) {
    const [{ isAiBlocked }, { genererStructure }, { CLAUDE_MODELS }] = await Promise.all([
      import("../usage"), import("../ai/structure"), import("../claude"),
    ]);
    if (await isAiBlocked(userId)) return null;
    const { valeur } = await genererStructure({
      schema: SCHEMA_REPRISE, system, prompt, model: CLAUDE_MODELS.fast, maxTokens: 2000,
      taskKind: "classification", etape: "reprise des règles de contenu", userId,
    });
    return valeur;
  },
  async proposer(userId, args) {
    const { proposerHorsConversation } = await import("../agent/propositions");
    return proposerHorsConversation(userId, "reprendre_regles", args, new Date());
  },
};
