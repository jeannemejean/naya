// Le fil de la prospection (spec 2027-01-02) : à quelle étape est une personne, et pourquoi. Une seule
// fonction pour l'accueil, la campagne et la fiche : calculée à plusieurs endroits, l'étape se
// contredisait d'un écran à l'autre. PURE : routes-prospection-fil.ts charge.
import type { CanalFil, ComptesFil, EtapeFil, MotifFil } from "@shared/fil-prospection";
import { estValide } from "../prospection-validation";
import { estRaisonSalon } from "../salons/retenue";
import { RAISON_TROP_PROCHE } from "../sequence-distinct";
import { JOURS_AVANT_SUITE_SUIVANTE } from "../suites/regles";

export interface ProspectDuFil {
  stage: string | null;
  validatedAt: Date | null;
  archivedAt: Date | null;
  test: boolean;
  /** Naya a lu le profil. */
  enrichi: boolean;
  emailConnu: boolean;
  /** La recherche d'adresse a eu lieu, trouvée ou non. */
  emailCherche: boolean;
  /** Naya a lu la personne sans trouver de raison précise de lui écrire : un message généré ne partirait pas. */
  briefSansRaison: boolean;
  /** Messages écrits pour les étapes de la séquence, et l'un d'eux à la main (Jeanne ou Claude). */
  messages: number;
  messagesEdites: boolean;
  /** La préparation automatique va encore écrire ses messages. */
  redactionPrevue: boolean;
  /** Invitation LinkedIn acceptée. */
  connecte: boolean;
  sequence: { status: string; nextRunAt: Date | null; lastStepSentAt: Date | null } | null;
  /** Raison d'une pause, telle que le robot l'a notée. */
  attention: string | null;
  conversationATraiter: boolean;
  /** Un message LinkedIn attend d'être envoyé à la main. */
  linkedinAEnvoyer: boolean;
  /** Au moins un message est vraiment parti, et n'a pas été refusé. */
  touche: boolean;
  dernierCanal: CanalFil | null;
}

const JOUR_MS = 86_400_000;
const CONVERSATION = new Set(["in_discussion", "proposal_sent"]);
const PAS_CONTACTE = new Set(["identified", "messages_ready"]);

export function etapeDuFil(p: ProspectDuFil, o: { maintenant: Date; rechercheOuverte: boolean }): { etape: EtapeFil; motif: MotifFil } | null {
  if (p.archivedAt || p.test) return null;
  const dans = (etape: EtapeFil, motif: MotifFil) => ({ etape, motif });
  const s = p.sequence;

  if (p.conversationATraiter) return dans("a_toi", "reponse");
  if (p.stage === "signed") return dans("termine", "signe");
  if (s?.status === "unsubscribed") return dans("termine", "desinscrit");
  // Ni réponse ni refus : rien n'est jamais arrivé à cette personne. Le dire, même rangée depuis.
  const injoignable = !!s && ["failed", "bounced", "completed"].includes(s.status) && !p.touche;
  if (injoignable) return dans("termine", "jamais_joint");
  if (p.stage === "no_follow" || s?.status === "excluded_audience") return dans("termine", "ecarte");
  if (s?.status === "stopped_replied" || CONVERSATION.has(p.stage ?? "")) return dans("en_route", "conversation");

  if (s && ["completed", "failed", "bounced"].includes(s.status)) {
    // Une séquence est « finie » dès son dernier envoi : la réponse peut encore venir.
    const recent = s.status === "completed" && !!s.lastStepSentAt
      && o.maintenant.getTime() - s.lastStepSentAt.getTime() < JOURS_AVANT_SUITE_SUIVANTE * JOUR_MS;
    return recent ? dans("en_route", "envoye") : dans("termine", "sans_reponse");
  }

  if (s) {
    if (p.linkedinAEnvoyer) return dans("a_toi", "linkedin");
    if (!estValide(p.validatedAt)) return dans("a_toi", "relire");
    if (s.status === "paused") {
      const aCorriger = estRaisonSalon(p.attention) || p.attention === RAISON_TROP_PROCHE;
      return !p.touche || aCorriger ? dans("a_toi", "relire") : dans("en_route", "pause");
    }
    if (!s.lastStepSentAt) return dans("en_route", "programme");
    return p.dernierCanal === "linkedin" && p.stage === "connection_sent" && !p.connecte
      ? dans("en_route", "invitation") : dans("en_route", "envoye");
  }

  // Contact noté à la main, hors de toute séquence.
  if (p.stage && !PAS_CONTACTE.has(p.stage)) return dans("en_route", "envoye");

  const pret = p.stage === "messages_ready";
  if (!pret && !p.enrichi) return dans("prepare", "profil");
  // Déjà validée : la préparation ne cherche plus son adresse, elle n'a rien à attendre.
  if (o.rechercheOuverte && !p.emailConnu && !p.emailCherche && !estValide(p.validatedAt)) return dans("prepare", "recherche_email");
  // « Messages prêts » d'avant les briefs, sans texte ni raison d'écrire : rien ne partirait jamais.
  if (pret && !(p.briefSansRaison && !p.messagesEdites)) {
    return p.messages === 0 && !estValide(p.validatedAt) ? dans("prepare", "redaction") : dans("a_toi", "relire");
  }
  if (!pret && p.redactionPrevue) return dans("prepare", "redaction");
  return dans("a_toi", "trier");
}

const vides = (): ComptesFil => ({ prepare: 0, a_toi: 0, en_route: 0, termine: 0, reponse: 0, linkedin: 0, relire: 0, trier: 0 });

export function compterFil(personnes: { campagneId: number; etape: EtapeFil; motif: MotifFil }[]): Record<number, ComptesFil> {
  const comptes: Record<number, ComptesFil> = {};
  for (const p of personnes) {
    const c = (comptes[p.campagneId] ??= vides());
    c[p.etape]++;
    if (p.etape === "a_toi") c[p.motif as "reponse" | "linkedin" | "relire" | "trier"]++;
  }
  return comptes;
}
