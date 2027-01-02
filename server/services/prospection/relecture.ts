/**
 * Contrôle qualité, couche 2 : une relecture par un modèle léger, sur ce que le code ne voit
 * pas (qui écrit et pourquoi, usage réel du déclencheur, ton humain, demande facile).
 *
 * Sa panne ne bloque JAMAIS un message : une réponse illisible vaut « rien à signaler ».
 */
import { callClaudeWithContext, CLAUDE_MODELS } from "../claude";
import type { Defaut } from "./qualite";
import type { BriefProspect } from "./brief";
import { regleDuRole, type RoleTouche } from "./doctrine";
import { exceptionDeLangue, type Language } from "@shared/language";

/** PURE */
export function parseRelecture(raw: string): Defaut[] {
  let o: any;
  try { o = JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] || raw); } catch { return []; }
  if (o?.ok !== false || !Array.isArray(o?.defauts)) return [];
  return o.defauts
    .map((d: any) => (typeof d?.raison === "string" ? d.raison.trim().slice(0, 300) : ""))
    .filter((r: string) => r.length > 0)
    .slice(0, 5)
    .map((raison: string) => ({ code: "relecture" as const, raison }));
}

interface Relecture {
  role: RoleTouche; body: string; subject?: string | null; brief: BriefProspect; premiereTouche: boolean;
  /** Consigne de l'étape, celle que l'auteur a suivie : sans elle, la relecture reprochait au message de l'avoir suivie. */
  intention?: string | null;
}

const TON = "Le ton est-il celui d'une personne qui écrit vite et juste, sans lyrisme ni formule d'IA ?";
const DEMANDE = "La demande est-elle claire, et peut-on y répondre en trois mots ?";
const QUI_ECRIT = "Comprend-on qui écrit, ce que cette personne fait, et pourquoi elle écrit ?";
const PROPOSITION =
  "Le message lui-même dit-il quelle est la proposition, au moins en quelques mots ? Annoncer « une idée » ou « une piste » sans dire laquelle est un défaut.";

/**
 * Ce qui se vérifie pour chaque touche, et ce qui y est NORMAL. Les mêmes cinq questions pour toutes
 * reprochaient à une invitation de ne rien proposer et à une clôture de ne rien apporter de neuf
 * (21 des 44 messages écrits entre le 15 et le 23 déc. 2026 mis « à revoir » par cette relecture).
 */
const GRILLE: Record<RoleTouche, { questions: string[]; normal: string }> = {
  invitation: {
    questions: ["Comprend-on pourquoi cette personne écrit à ce prospect-là ?", TON],
    normal: "aucune offre, aucune idée et aucune question n'y figurent (c'est la règle) ; qui écrit tient en une demi-phrase, ou n'est pas dit ; elle s'arrête sur une simple envie d'échanger.",
  },
  premier_message: {
    questions: [QUI_ECRIT, PROPOSITION, TON, DEMANDE],
    normal: "l'idée tient en quelques mots et le message propose d'envoyer la suite, sans la détailler ; le fait qui a motivé l'invitation n'est pas rappelé.",
  },
  email_ouverture: {
    questions: [QUI_ECRIT, PROPOSITION, TON, DEMANDE],
    normal: "l'idée tient en quelques mots et le message propose d'envoyer la suite, sans la détailler ; demander si le sujet est d'actualité est une demande claire.",
  },
  relance: {
    questions: ["Le message apporte-t-il quelque chose de neuf (un angle, une preuve, une idée) ?", TON, "S'il y a une demande, peut-on y répondre en quelques mots ?"],
    normal: "le message précédent n'est ni rappelé ni résumé (c'est la règle) ; qui écrit et le fait de départ, déjà donnés, ne sont pas répétés.",
  },
  cloture: {
    questions: ["Le message ferme-t-il la porte proprement, sans culpabiliser ni insister ?", "Laisse-t-il une porte ouverte sur un sujet nommé ?", TON],
    normal: "aucune idée, aucune preuve et aucune offre n'y figurent ; ni qui écrit, ni les messages passés n'y sont rappelés ; il n'attend pas de réponse, ou seulement un oui ou un non.",
  },
};

/** PURE. Le relecteur juge un message sur la règle de SA touche, celle que l'auteur a reçue. */
export function promptDeRelecture(a: Relecture): string {
  const { questions, normal } = GRILLE[a.role];
  const premier = a.premiereTouche && a.brief.declencheur?.source === "campagne"
    ? ["Le message n'affirme-t-il rien sur la personne ou sa marque qui ne figure pas dans le brief ?"]
    : a.premiereTouche
    ? ["Le déclencheur du brief est-il nommé, au point que ce début de message ne pourrait pas être envoyé à n'importe qui ?"]
    : [];
  const consigne = a.intention?.trim();
  return `Tu relis un message de prospection avant envoi. Tu ne le réécris pas : tu signales seulement ce qui empêche de l'envoyer tel quel. Une amélioration possible, une nuance ou une préférence n'est pas un défaut. Dans le doute, il est bon.

BRIEF : déclencheur « ${a.brief.declencheur?.fait ?? ""} » ; raison « ${a.brief.raison} » ; proposition « ${a.brief.proposition.contenu} ».
RÈGLE DE CETTE TOUCHE${a.premiereTouche ? " (premier contact)" : ""} : ${regleDuRole(a.role)}
${consigne ? `CONSIGNE DE CETTE ÉTAPE, donnée à l'auteur : ${consigne}\n` : ""}${a.subject ? `OBJET : ${a.subject}\n` : ""}MESSAGE :
${a.body}

QUESTIONS
${[...premier, ...questions].map((q, i) => `${i + 1}. ${q}`).join("\n")}

NORMAL, À NE JAMAIS SIGNALER : ${normal} La langue du message, sa longueur et le nom de la structure sont déjà contrôlés : ne les juge pas.${consigne ? " Ce que la consigne de cette étape demande n'est jamais un défaut, même si une question semble dire le contraire." : ""}

Réponds UNIQUEMENT avec ce JSON (un défaut par question dont la réponse est non ; raison = ce qu'il faut corriger, en une phrase, toujours en français) :
{"ok":true,"defauts":[]}  ou  {"ok":false,"defauts":[{"raison":"..."}]}`;
}

export async function relire(args: Relecture & {
  userId: string; projectId: number | null;
  /** Langue fixée par la campagne : le message est relu dans sa langue, pas dans celle du compte. */
  langue?: Language | null;
}): Promise<Defaut[]> {
  try {
    const raw = await callClaudeWithContext({
      userId: args.userId, projectId: args.projectId, userMessage: promptDeRelecture(args),
      model: CLAUDE_MODELS.fast, max_tokens: 400, temperature: 0, destinataire: "tiers",
      ...(args.langue ? { additionalSystemContext: exceptionDeLangue(args.langue) } : {}),
    });
    return parseRelecture(raw);
  } catch (e: any) {
    console.warn("[prospection/relecture] relecture indisponible :", e?.message);
    return [];
  }
}
