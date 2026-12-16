// La boucle d'outils de l'agent omniscient : un message de l'utilisatrice → appels Claude
// successifs, chaque outil demandé est exécuté côté serveur et son résultat renvoyé au modèle,
// jusqu'à la réponse finale. Bornée : MAX_APPELS_OUTILS outils par message, MAX_TOURS appels
// Claude au total. Un outil inconnu, mal appelé ou en panne rend {erreur} au modèle : jamais
// une 500.
import type Anthropic from "@anthropic-ai/sdk";
import type { ActionFaite, PropositionVue, ReponseAgent } from "@shared/agent";
import { affirmeUneActionFaite } from "@shared/consentement";
import { appelerClaudeAvecOutils } from "../claude";
import { construireConsignes } from "./consignes";
import { REGISTRE, outilsDeConversation, outilsPourClaude, validerArgs, type ContexteOutil, type Outil } from "./registre";

export const MAX_APPELS_OUTILS = 8;
// Garde-fou de la boucle elle-même : 8 tours d'outils, le tour qui touche la limite, puis le
// dernier appel sans outils. Au-delà, on coupe même si le modèle insiste.
export const MAX_TOURS = MAX_APPELS_OUTILS + 2;
const HISTORIQUE_MAX = 10;
const REPONSE_VIDE = "Je n'ai pas réussi à formuler de réponse. Tu peux reformuler ?";
// Place laissée à chaque réponse : déposer le plus long texte accepté par `ecrire_dans_tache`
// (20 000 caractères, soit environ 6 500 tokens) doit tenir dans UN appel d'outil.
const REPONSE_MAX_TOKENS = 8192;
const SUITE_COUPEE = "(Ma réponse était trop longue et s'arrête ici. Dis-moi « continue » et je reprends.)";

// Le modèle peut finir sur un texte vide après avoir agi : on dit alors ce qui s'est passé, au
// lieu de « je n'ai pas réussi » sous une carte qui montre le contraire.
export function messageSansTexte(faites: ActionFaite[], propositions: PropositionVue[]): string {
  if (faites.length === 0 && propositions.length === 0) return REPONSE_VIDE;
  const fait = faites.length ? `C'est fait : ${faites.map((f) => f.resume).join(" ; ")}.` : "";
  if (propositions.length === 0) return fait;
  const quoi = propositions.map((p) => p.resume).filter(Boolean).join(" ; ") || "les changements ci-dessous";
  return fait
    ? `${fait}\n\nJe te propose aussi : ${quoi}. Ça, ce n'est pas encore appliqué : valide la carte, ou réponds « oui ».`
    : `Je te propose : ${quoi}. Rien n'est encore appliqué : valide la carte, ou réponds « oui ».`;
}

// Repli quand Claude lâche APRÈS un premier tour d'outils (surcharge, délai, réseau) : ce qui
// est déjà fait ou proposé doit quand même arriver à l'écran, avec Annuler / Valider.
export function messageInterrompu(faites: number, propositions: number): string {
  const debut = "Je n'ai pas pu finir : la connexion a lâché en route.";
  if (faites === 0 && propositions === 0) return `${debut} Relance-moi, je reprends.`;
  const morceaux: string[] = [];
  if (faites > 0) morceaux.push("ce que j'ai déjà fait (tu peux l'annuler)");
  if (propositions > 0) morceaux.push("ce que je te propose (à valider)");
  return `${debut} Voici ${morceaux.join(" et ")}. Relance-moi pour la suite.`;
}

// Le résultat d'un outil contient-il une réponse de prospect ? (Un `lire` sur cette source,
// ou un `chercher` qui en remonte une.) Sert à garder ces mots hors de la mémoire.
function contientProspect(demande: Anthropic.ToolUseBlock, pourModele: unknown): boolean {
  const input = demande.input as any;
  const r = pourModele as any;
  if (demande.name === "lire") return input?.source === "reponse_prospect" && !r?.erreur;
  if (demande.name === "chercher") {
    return Array.isArray(r?.trouvailles) && r.trouvailles.some((t: any) => t?.source === "reponse_prospect");
  }
  return false;
}

// Les données rendues au modèle sont entourées de <donnees source="…">…</donnees>. Toute balise
// `donnees` présente DANS la donnée est neutralisée, pour qu'un texte (réponse de prospect,
// note…) ne puisse pas refermer l'enveloppe et se faire passer pour une consigne.
export function envelopper(source: string, donnee: unknown): string {
  const brut = typeof donnee === "string" ? donnee : JSON.stringify(donnee ?? null);
  const neutralise = brut.replace(/<(\s*\/?\s*)donnees/gi, "&lt;$1donnees");
  const nom = source.replace(/[^a-zA-Z0-9_]/g, "_");
  return `<donnees source="${nom}">${neutralise}</donnees>`;
}

export interface OptionsAgent {
  userId: string;
  message: string;
  historique: { role: "user" | "assistant"; content: string }[];
  contexteSession: string;
  projetActifId?: number;
  fuseau?: string;
  // Outils offerts en plus pour ce tour seulement (séance de redémarrage).
  outilsEnPlus?: Outil[];
}

export interface DepsAgent {
  appeler?: typeof appelerClaudeAvecOutils;
  registre?: Outil[];
  maintenant?: () => Date;
}

// L'historique envoyé au modèle : les derniers échanges, qui commencent par un message de
// l'utilisatrice (exigence de l'API), puis le message du jour.
export function construireMessages(historique: OptionsAgent["historique"], message: string): Anthropic.MessageParam[] {
  const recents = historique
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-HISTORIQUE_MAX);
  while (recents.length > 0 && recents[0].role !== "user") recents.shift();
  return [...recents.map((m) => ({ role: m.role, content: m.content })), { role: "user", content: message }];
}

function texteDe(reponse: Anthropic.Message): string {
  return reponse.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

// `prospectLu` est interne au serveur (la route le retire avant de répondre) : vrai quand un
// outil a rendu une réponse de prospect pendant ce tour.
export type ResultatAgent = ReponseAgent & { prospectLu: boolean };

/**
 * Le modèle ne peut pas annoncer comme fait ce qu'il vient seulement de PROPOSER (16 nov. 2026 :
 * « 11 tâches supprimées. Planning nettoyé. » alors que la proposition attendait un clic). Si la
 * réponse porte des propositions, aucune action faite, et affirme un geste accompli, son texte
 * est remplacé par une phrase exacte.
 */
export function corrigerAffirmation(texte: string, faites: ActionFaite[], propositions: PropositionVue[]): string {
  if (propositions.length === 0 || faites.length > 0 || !affirmeUneActionFaite(texte)) return texte;
  const quoi = propositions.map((p) => p.resume).filter(Boolean).join(" ; ");
  return `Je te propose : ${quoi || "les changements ci-dessous"}. Rien n'est encore appliqué : valide la carte, ou réponds « oui ».`;
}

export async function executerAgent(opts: OptionsAgent, deps: DepsAgent = {}): Promise<ResultatAgent> {
  const appeler = deps.appeler ?? appelerClaudeAvecOutils;
  // Les outils hors conversation (propositions du fil) ne sont ni offerts ni exécutables ici.
  const registre = [...outilsDeConversation(deps.registre ?? REGISTRE), ...(opts.outilsEnPlus ?? [])];
  const ctx: ContexteOutil = {
    userId: opts.userId,
    maintenant: deps.maintenant?.() ?? new Date(),
    fuseau: opts.fuseau ?? "Europe/Paris",
  };

  const system = await construireConsignes(opts.userId, opts.projetActifId, opts.message, opts.contexteSession);
  const tools = outilsPourClaude(registre);
  const messages = construireMessages(opts.historique, opts.message);

  const faites: ActionFaite[] = [];
  const propositions: PropositionVue[] = [];
  const recherches: string[] = [];
  const collecte = { faites, propositions, recherches, prospectLu: false };
  let appelsOutils = 0;
  let sansOutils = false; // dernier appel : les outils restent déclarés mais ne peuvent plus servir

  for (let tour = 1; ; tour++) {
    let reponse: Anthropic.Message;
    try {
      reponse = await appeler({
        userId: opts.userId,
        projectId: opts.projetActifId,
        system,
        messages: [...messages], // instantané : la boucle continue d'ajouter à `messages`
        tools,
        max_tokens: REPONSE_MAX_TOKENS,
        ...(sansOutils ? { tool_choice: { type: "none" as const } } : {}),
      });
    } catch (e: any) {
      // Premier appel : rien n'est fait, l'erreur remonte (la route répond 500). Après un
      // tour d'outils, des actions ont pu être faites : on rend ce qu'on a, jamais une 500.
      if (tour === 1) throw e;
      console.error(`[agent] appel Claude n°${tour} en échec, réponse partielle :`, e?.message ?? e);
      return {
        message: messageInterrompu(faites.length, propositions.length),
        faites, propositions, recherches, actions: [], prospectLu: collecte.prospectLu,
      };
    }
    messages.push({ role: "assistant", content: reponse.content });

    const demandes = reponse.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const coupee = reponse.stop_reason === "max_tokens";
    if ((reponse.stop_reason !== "tool_use" && !coupee) || demandes.length === 0 || sansOutils) {
      const brut = texteDe(reponse);
      const texte = brut
        ? corrigerAffirmation(coupee ? `${brut}\n\n${SUITE_COUPEE}` : brut, faites, propositions)
        : messageSansTexte(faites, propositions);
      return { message: texte, faites, propositions, recherches, actions: [], prospectLu: collecte.prospectLu };
    }

    // Appel d'outil coupé par la limite de longueur : ses arguments sont incomplets. On ne
    // l'exécute pas et on le dit au modèle, qui recommence en plus court (borné par MAX_TOURS).
    if (coupee) {
      messages.push({
        role: "user",
        content: demandes.map((d) => ({
          type: "tool_result" as const, tool_use_id: d.id, is_error: true,
          content: envelopper(d.name, { erreur: "demande_coupee", detail: "Trop long : la demande a été coupée et RIEN n'a été fait. Recommence en plus court, ou en plusieurs fois." }),
        })),
      });
      if (tour + 1 >= MAX_TOURS) sansOutils = true;
      continue;
    }

    // Tous les résultats d'une réponse repartent dans UN SEUL message (outils en parallèle).
    const resultats: Anthropic.ToolResultBlockParam[] = [];
    let limiteAtteinte = false;
    for (const demande of demandes) {
      if (appelsOutils >= MAX_APPELS_OUTILS) {
        limiteAtteinte = true;
        resultats.push({ type: "tool_result", tool_use_id: demande.id, content: envelopper(demande.name, { erreur: "limite_atteinte" }), is_error: true });
        continue;
      }
      appelsOutils++;
      const { pourModele, erreur } = await executerOutil(registre, ctx, demande, collecte);
      resultats.push({
        type: "tool_result",
        tool_use_id: demande.id,
        content: envelopper(demande.name, pourModele),
        ...(erreur ? { is_error: true } : {}),
      });
    }
    messages.push({ role: "user", content: resultats });

    // Limite d'outils atteinte, ou boucle trop longue : le prochain appel est le dernier.
    if (limiteAtteinte || tour + 1 >= MAX_TOURS) sansOutils = true;
  }
}

async function executerOutil(
  registre: Outil[],
  ctx: ContexteOutil,
  demande: Anthropic.ToolUseBlock,
  collecte: { faites: ActionFaite[]; propositions: PropositionVue[]; recherches: string[]; prospectLu: boolean },
): Promise<{ pourModele: unknown; erreur: boolean }> {
  const o = registre.find((x) => x.nom === demande.name);
  if (!o) return { pourModele: { erreur: "outil_inconnu", outil: demande.name }, erreur: true };
  const invalide = validerArgs(o.schema, demande.input);
  if (invalide) return { pourModele: { erreur: "arguments_invalides", detail: invalide }, erreur: true };
  try {
    const r = await o.executer(ctx, demande.input);
    if (r.recherche) collecte.recherches.push(r.recherche);
    if (r.faite) collecte.faites.push(r.faite);
    if (r.proposition) collecte.propositions.push(r.proposition);
    if (contientProspect(demande, r.pourModele)) collecte.prospectLu = true;
    return { pourModele: r.pourModele, erreur: false };
  } catch (e: any) {
    console.error(`[agent] l'outil ${o.nom} a échoué :`, e?.message ?? e);
    return { pourModele: { erreur: "echec_outil", outil: o.nom }, erreur: true };
  }
}
