// La suite d'une réponse (spec 2026-12-16 « suites de la prospection », § 3) : un « oui » et un
// « non » n'appellent pas la même chose. Naya lit le sens, l'utilisatrice tranche. Rien n'est envoyé.
//
// Rangée sans migration dans `inbox_conversations.etat_avant_reponse.suite`, à côté des relances
// (relance-etat.ts). Elle ne vaut que pour la réponse dont elle porte la date : une nouvelle réponse
// la rend caduque, « ce n'était pas une vraie réponse » l'efface.
import type { InboxConversation, InboxMessage, Lead } from "@shared/schema";
import type { SensChoisi, SensReponse, VueSuiteReponse } from "@shared/suites";
import { enCoursActive, estReponseEntrante, fuseauDe, joursTravailDe, prenomDe, relanceDuMessage, type PrefsRelance } from "../reponses/relance";
import { jourDans } from "../reponses/relance-date";
import { relancesDe, SOURCE_TACHE_PROPOSITION, suiteReponseDe, type SuiteReponse } from "../reponses/relance-etat";
import type { Refus } from "../taches/ecrire-tache";
import { dateDeRepos, joursTravaillesApres, sensDeReponse } from "./regles";

export type { SuiteReponse };

const MINUTES_PROPOSITION = 60;

interface Contexte { maintenant: Date; prefs: PrefsRelance | null | undefined; stage: string | null; /** Désinscrit, ou lecture impossible. */ bloque: boolean }

/** La dernière vraie réponse du prospect. */
function derniereReponse(messages: InboxMessage[]): InboxMessage | null {
  return messages.filter(estReponseEntrante)
    .sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime() || b.id - a.id)[0] ?? null;
}
const instant = (m: InboxMessage) => new Date(m.sentAt).toISOString();

/** La suite enregistrée pour CE message, pas celle d'une réponse précédente. */
function suiteDuMessage(conv: Pick<InboxConversation, "etatAvantReponse">, m: InboxMessage): SuiteReponse | null {
  const s = suiteReponseDe(conv.etatAvantReponse);
  return s && s.le === instant(m) ? s : null;
}

/** Le brouillon déjà écrit pour ce sens, et l'instant de la réponse à laquelle il répond. */
export function brouillonDeReponse(
  conv: Pick<InboxConversation, "etatAvantReponse">, messages: InboxMessage[], sens: SensChoisi,
): { le: string | null; texte: string | null } {
  const m = derniereReponse(messages);
  const b = m ? suiteDuMessage(conv, m)?.brouillon : null;
  return { le: m ? instant(m) : null, texte: b?.sens === sens ? b.texte : null };
}

/** Ce que la conversation a à montrer, ou null s'il n'y a rien à décider. */
export function vueSuiteReponse(
  conv: Pick<InboxConversation, "statut" | "etatAvantReponse">, messages: InboxMessage[], o: Contexte,
): VueSuiteReponse | null {
  const m = derniereReponse(messages);
  if (!m || o.bloque || o.stage === "signed") return null;
  const suite = suiteDuMessage(conv, m);
  // Déjà traitée avant que les suites existent : on n'y revient pas.
  if ((!suite && conv.statut !== "a_traiter") || suite?.statut === "refusee") return null;
  const faite = suite?.statut === "faite";

  const aujourdhui = jourDans(o.maintenant, fuseauDe(o.prefs));
  const demandee = relanceDuMessage(m, o.prefs)?.date;
  const retour = demandee && demandee > aujourdhui ? demandee : null;
  const sens: SensReponse = suite?.choix ?? sensDeReponse(suite?.tonalite ?? null, retour !== null);
  if (o.stage === "no_follow" && !(faite && sens === "non")) return null;
  if (sens === "oui" && o.stage === "proposal_sent") return null; // la proposition est déjà partie
  const r = sens === "pas_maintenant" ? relancesDe(conv.etatAvantReponse)[String(m.id)] : undefined;
  if (r) {
    if (r.statut === "refusee" || enCoursActive(r, o.maintenant)) return null; // décidée, ou en train de l'être
  }
  return { messageId: m.id, sens, choisi: !!suite?.choix, faite: faite || r?.statut === "validee", dateRetour: retour ?? dateDeRepos(aujourdhui, joursTravailDe(o.prefs)) };
}

export interface DepsSuiteReponse {
  maintenant(): Date;
  conversation(id: number, userId: string): Promise<InboxConversation | undefined>;
  messages(conversationId: number): Promise<InboxMessage[]>;
  lead(leadId: number, userId: string): Promise<Lead | undefined>;
  prefs(userId: string): Promise<PrefsRelance | null | undefined>;
  desinscrit(leadId: number, userId: string): Promise<boolean>;
  ecrire(conversationId: number, suite: SuiteReponse): Promise<unknown>;
  /** Pose la suite conclue ; false si celle de cette réponse l'était déjà (double clic). */
  conclure(conversationId: number, suite: SuiteReponse): Promise<boolean>;
  creerTache(userId: string, donnees: Record<string, unknown>): Promise<{ ok: true; tache: { id: number; scheduledDate: string | null } } | Refus>;
  clore(userId: string, leadId: number): Promise<boolean>;
  /** La conversation ne demande plus rien, sa tâche « Répondre à X » non plus. */
  marquerTraitee(conv: InboxConversation): Promise<unknown>;
}

export type DemandeSuiteReponse = { sens: SensChoisi } | { action: "valider" | "refuser" };
export type RaisonSuiteReponse = "introuvable" | "deja_decidee" | "sens_a_choisir" | "tache_refusee";

export async function deciderSuiteReponse(
  userId: string, conversationId: number, demande: DemandeSuiteReponse, deps: DepsSuiteReponse,
): Promise<{ ok: true; taskId?: number; date?: string } | { ok: false; raison: RaisonSuiteReponse }> {
  const conv = await deps.conversation(conversationId, userId);
  const lead = conv && await deps.lead(conv.leadId, userId);
  if (!conv || !lead) return { ok: false, raison: "introuvable" };
  const [messages, prefs, bloque] = await Promise.all([
    deps.messages(conv.id), deps.prefs(userId), deps.desinscrit(lead.id, userId).catch(() => true),
  ]);
  const maintenant = deps.maintenant();
  const vue = vueSuiteReponse(conv, messages, { maintenant, prefs, stage: lead.stage, bloque });
  if (!vue || vue.faite) return { ok: false, raison: "deja_decidee" };
  const m = messages.find((x) => x.id === vue.messageId)!;
  const suite: SuiteReponse = suiteDuMessage(conv, m) ?? { le: instant(m), tonalite: null };

  if ("sens" in demande) { await deps.ecrire(conv.id, { ...suite, choix: demande.sens }); return { ok: true }; }
  if (demande.action === "refuser") {
    return await deps.conclure(conv.id, { ...suite, statut: "refusee" }) ? { ok: true } : { ok: false, raison: "deja_decidee" };
  }
  // « Pas maintenant » se conclut par sa date de retour (relance.ts), un sens incertain par un choix.
  if (vue.sens !== "oui" && vue.sens !== "non") return { ok: false, raison: "sens_a_choisir" };

  // Conclue AVANT d'agir : le second clic d'un double clic s'arrête ici.
  if (!(await deps.conclure(conv.id, { ...suite, statut: "faite" }))) return { ok: false, raison: "deja_decidee" };
  try {
    if (vue.sens === "non") {
      if (!(await deps.clore(userId, lead.id))) { await deps.ecrire(conv.id, suite); return { ok: false, raison: "introuvable" }; }
      await deps.marquerTraitee(conv);
      return { ok: true };
    }
    const [date] = joursTravaillesApres(jourDans(maintenant, fuseauDe(prefs)), 1, joursTravailDe(prefs));
    const t = await deps.creerTache(userId, {
      title: `Préparer la proposition pour ${prenomDe(lead.name)}${lead.company ? ` (${lead.company})` : ""}`,
      type: "planning", category: "conversion", taskEnergyType: "deep_work", leadId: lead.id, projectId: lead.projectId ?? conv.projectId ?? null,
      scheduledDate: date ?? null, estimatedDuration: MINUTES_PROPOSITION, source: SOURCE_TACHE_PROPOSITION, actionData: { lien: `/outreach?lead=${lead.id}` },
    });
    if (!t.ok) { await deps.ecrire(conv.id, suite); return { ok: false, raison: "tache_refusee" }; }
    await deps.ecrire(conv.id, { ...suite, statut: "faite", taskId: t.tache.id });
    const prevue = t.tache.scheduledDate ?? date;
    return { ok: true, taskId: t.tache.id, ...(prevue ? { date: prevue } : {}) };
  } catch (e) {
    await deps.ecrire(conv.id, suite).catch(() => {});
    throw e;
  }
}
