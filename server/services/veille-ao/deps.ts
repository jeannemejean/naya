// Veille AO : les vraies dépendances (réseau, base, IA, budget).
import { CLAUDE_MODELS } from "../claude";
import { genererStructure } from "../ai/structure";
import { isAiBlocked } from "../usage";
import { appliquerModification, existantsPourVeille, rafraichirDepuisVeille, upsertDepuisVeille } from "../appels-offres-store";
import { parisTodayString } from "../../utils/timezone";
import { tacheModification } from "./tache-modification";
import { storage } from "../../storage";
import { MAX_TOKENS_QUALIFICATION, SCHEMA_QUALIFICATION, SYSTEME_QUALIFICATION, extraitContexte, promptQualification } from "./qualification";
import type { DepsVeilleAO } from "./pipeline";

export const depsVeilleAO: DepsVeilleAO = {
  fetch: (url, init) => fetch(url, init),
  existants: (userId) => existantsPourVeille(userId),
  inserer: (userId, lignes) => upsertDepuisVeille(userId, lignes),
  rafraichir: (userId, id, faits, opts) => rafraichirDepuisVeille(userId, id, faits, opts),
  estBloquee: (userId) => isAiBlocked(userId),
  modifier: (userId, id, m) => appliquerModification(userId, id, m),
  // La veille tourne aussi le week-end : un jour non travaillé est refusé, la tâche part alors sans date.
  prevenir: async (userId, l) => {
    const { creerTache } = await import("../taches/ecrire-tache");
    const donnees = tacheModification(l, parisTodayString(new Date()));
    const r = await creerTache(userId, donnees);
    if (!r.ok) {
      const { scheduledDate: _d, ...sansDate } = donnees;
      await creerTache(userId, sansDate);
    }
  },
  // ADN de marque plutôt que buildNayaContext complet (~6 000 caractères, mémoire et persona) :
  // seules les offres et le positionnement servent à juger un avis. Plafonné à 2 500 caractères.
  contexte: async (userId) => extraitContexte((await storage.getBrandDna(userId)) as any),
  // genererStructure → callClaudeDetailed : coût imputé (recordSpend) et appel journalisé
  // (logInvocation), comme tous les appels IA de Naya.
  qualifier: (userId, avis, contexte) => genererStructure({
    schema: SCHEMA_QUALIFICATION,
    system: SYSTEME_QUALIFICATION,
    prompt: promptQualification(avis, new Date(), contexte),
    model: CLAUDE_MODELS.smart,
    maxTokens: MAX_TOKENS_QUALIFICATION,
    taskKind: "strategic_reasoning",
    etape: "qualification d'un appel d'offres",
    userId,
  }),
};
