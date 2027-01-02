// Le suivi d'un prospect (spec 2026-12-14 « prospection lisible ») : où on en est, en une phrase,
// et le fil de ses messages dans l'ordre (envoyés, reçus, à venir), avec l'action qui attend
// l'utilisatrice. Pur : la route GET /api/leads/:id/suivi charge les données, l'écran et le
// connecteur affichent. Règle : le texte d'une étape envoyée est celui qui est parti.
import { roleDeTouche } from "../sequence-message";
import { stepOrderFromMessageType } from "../sequence-engine";
import { estValide, RAISON_VALIDATION_MANQUANTE } from "../prospection-validation";
import { lireGarde } from "../sequence-distinct";
import { estRaisonSalon } from "../salons/retenue";

export type CodeEtatSuivi = "hors_sequence" | "a_valider" | "retenu" | "pret" | "invitation_envoyee"
  | "en_cours" | "a_repondu" | "termine" | "ecarte";

export type ActionSuivi =
  | { type: "valider" }
  | { type: "linkedin_a_envoyer"; outreachMessageId: number }
  | { type: "repondre"; conversationId: number }
  | { type: "invitation_acceptee" };

/** Ce qu'elle a fait sur un compte de l'utilisatrice (relevé d'engagement). */
export type Reaction = { genre: "like" | "commentaire" | "abonne"; compte: "perso" | "page" | "instagram" };

export interface ElementFil {
  /** « reaction » : rien n'a été écrit ni reçu, `texte` est l'extrait du post. */
  type: "envoye" | "envoi_en_cours" | "recu" | "sortant" | "a_venir" | "reaction";
  canal: "linkedin" | "email" | "instagram";
  date: string | null;
  dateEstimee: boolean;
  stepId: number | null; stepOrder: number | null; role: string | null;
  texte: string; sujet: string | null;
  sansNote: boolean;
  /** Parti, puis refusé par la messagerie : cette personne ne l'a pas reçu. */
  refuse: boolean;
  accepteeLe: string | null;
  conditionAVenir: "si_acceptee" | "si_non_acceptee" | null;
  edite: boolean; qualite: "ok" | "a_revoir" | null;
  /** Ce que le contrôle qualité a relevé sur un message à venir : sans ses raisons, un refus de valider ne s'explique pas. */
  defauts: { code: string; raison: string }[];
  action: ActionSuivi | null;
  reaction?: Reaction;
}

export type ReactionProspect = Reaction & { reseau: "linkedin" | "instagram"; le: Date; texte: string | null; idee: string | null };

export interface Suivi { etat: { code: CodeEtatSuivi; phrase: string }; fil: ElementFil[]; action: ActionSuivi | null }

export interface EntreeSuivi {
  lead: { id: number; stage: string | null; validatedAt: Date | null; linkedinConnectedAt: Date | null; archivedAt: Date | null; enrichedProfile?: any };
  steps: { id: number; stepOrder: number; channel: string; delayDays: number; condition: string; role: string | null }[];
  etat: { status: string; currentStep: number; nextRunAt: Date | null; lastStepSentAt: Date | null; repliedAt: Date | null } | null;
  envois: { stepOrder: number; channel: string; status: string; sentAt: Date | null }[];
  messages: { id: number; messageType: string; subject: string | null; body: string; sentAt: Date | null; bouncedAt?: Date | null; platform?: string }[];
  aVenir: { stepId: number; subject: string | null; body: string | null; edited: boolean; qualite: "ok" | "a_revoir" | null; defauts?: { code: string; raison: string }[] | null }[];
  conversations: { id: number; channel: string; statut: string; messages: { sens: string; nature: string; subject: string | null; body: string; sentAt: Date }[] }[];
  reactions?: ReactionProspect[];
  maintenant: Date;
}

const TERMINES = new Set(["completed", "bounced", "failed", "unsubscribed"]);
const JOUR = 86_400_000;
/** `message_type` d'un message de suite (services/suites) : hors séquence, donc sans étape. */
export const MESSAGE_SUITE = "suite";

const fmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const jour = (iso: string | Date) => fmt.format(new Date(iso));

/** Nom d'une touche en tête de phrase, avec l'accord de « envoyé ». */
const NOMS: Record<string, { nom: string; envoye: string }> = {
  invitation: { nom: "invitation", envoye: "envoyée" },
  premier_message: { nom: "message", envoye: "envoyé" },
  email_ouverture: { nom: "e-mail", envoye: "envoyé" },
  relance: { nom: "relance", envoye: "envoyée" },
  cloture: { nom: "dernière relance", envoye: "envoyée" },
};
const nomDe = (role: string | null) => NOMS[role ?? ""] ?? { nom: "message", envoye: "envoyé" };
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const canalDe = (c: string): "linkedin" | "email" => (c === "linkedin" ? "linkedin" : "email");
const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const EXTRAIT_MAX = 140;
const extrait = (s: string) => { const t = norm(s); return t.length > EXTRAIT_MAX ? `${t.slice(0, EXTRAIT_MAX - 1)}…` : t; };

function element(p: Partial<ElementFil> & Pick<ElementFil, "type" | "canal">): ElementFil {
  return {
    date: null, dateEstimee: false, stepId: null, stepOrder: null, role: null, texte: "", sujet: null,
    sansNote: false, refuse: false, accepteeLe: null, conditionAVenir: null, edite: false, qualite: null, defauts: [], action: null, ...p,
  };
}

export function construireSuivi(e: EntreeSuivi): Suivi {
  const { lead, etat } = e;
  const steps = [...e.steps].sort((a, b) => a.stepOrder - b.stepOrder);
  const roles = steps.map((_, i) => roleDeTouche(steps as any, i) as string);
  const valide = estValide(lead.validatedAt);
  const acceptee = lead.linkedinConnectedAt ?? null;
  const ecarte = lead.stage === "no_follow" || etat?.status === "excluded_audience";
  const convATraiter = e.conversations.find((c) => c.statut === "a_traiter") ?? null;
  const arretee = ecarte || !!convATraiter || etat?.status === "stopped_replied" || (!!etat && TERMINES.has(etat.status));

  const fil: ElementFil[] = [];
  const faits = new Set<number>();
  const montres = new Set<number>();

  // ── Passé : ce qui est parti (ou en train de partir).
  for (const envoi of e.envois) {
    if (envoi.status !== "sent" && envoi.status !== "claimed") continue;
    const i = steps.findIndex((s) => s.stepOrder === envoi.stepOrder);
    if (i < 0) continue;
    const s = steps[i];
    faits.add(s.stepOrder);
    const msg = e.messages.filter((m) => m.sentAt && stepOrderFromMessageType(m.messageType) === s.stepOrder).at(-1);
    if (msg) montres.add(msg.id);
    const date = envoi.sentAt ?? msg?.sentAt ?? null;
    const envoye = envoi.status === "sent" || !!envoi.sentAt;
    const texte = msg?.body ?? "";
    const invitation = roles[i] === "invitation" && s.channel === "linkedin";
    fil.push(element({
      type: envoye ? "envoye" : "envoi_en_cours", canal: canalDe(s.channel),
      date: envoye && date ? date.toISOString() : null,
      stepId: s.id, stepOrder: s.stepOrder, role: roles[i], texte, sujet: msg?.subject ?? null,
      sansNote: envoye && invitation && !norm(texte), refuse: !!msg?.bouncedAt,
      accepteeLe: invitation && acceptee ? acceptee.toISOString() : null,
    }));
  }

  // ── Un passage précédent : rajoutée depuis, ses étapes sont rouvertes mais elle a bien reçu ces messages.
  for (const m of e.messages) {
    if (!m.sentAt || montres.has(m.id) || m.messageType === MESSAGE_SUITE || stepOrderFromMessageType(m.messageType) == null) continue;
    fil.push(element({
      type: "envoye", canal: canalDe(m.platform ?? "email"), date: m.sentAt.toISOString(), texte: m.body, sujet: m.subject ?? null, refuse: !!m.bouncedAt,
    }));
  }

  // ── Suites : messages que l'utilisatrice a envoyés elle-même après la fin de la séquence.
  for (const m of e.messages) {
    if (m.messageType !== MESSAGE_SUITE || !m.sentAt) continue;
    fil.push(element({
      type: "sortant", canal: m.platform === "instagram" ? "instagram" : canalDe(m.platform ?? "email"),
      date: m.sentAt.toISOString(), texte: m.body, sujet: m.subject ?? null,
    }));
  }

  // ── Conversations : réponses du prospect et messages envoyés hors séquence.
  const textesEnvoyes = new Set(fil.map((x) => norm(x.texte)).filter(Boolean));
  for (const c of e.conversations) {
    for (const m of c.messages) {
      const entrant = m.sens === "entrant";
      if (!entrant && textesEnvoyes.has(norm(m.body))) continue; // déjà dans le fil comme envoi de séquence
      fil.push(element({
        type: entrant ? "recu" : "sortant", canal: canalDe(c.channel),
        date: m.sentAt.toISOString(), texte: m.body, sujet: m.subject ?? null,
      }));
    }
  }

  // ── Ses réactions aux posts : un signal dans le fil, sans effet sur l'état ni sur l'action.
  for (const r of e.reactions ?? []) {
    fil.push(element({
      type: "reaction", canal: r.reseau, date: r.le.toISOString(),
      texte: extrait(r.texte || r.idee || ""), reaction: { genre: r.genre, compte: r.compte },
    }));
  }

  // ── Avenir : les étapes pas encore parties, tant que la séquence peut continuer.
  if (!arretee) {
    const base = etat?.status === "active" ? etat.nextRunAt : null;
    // Invitation partie, pas encore acceptée : nextRunAt est alors la limite d'attente, pas la date
    // de la branche « si acceptée » (son délai part de l'acceptation) — on n'en donne pas.
    const invitationEnAttente = !acceptee && fil.some((x) => x.type === "envoye" && x.role === "invitation" && x.canal === "linkedin");
    let dernierAcc: number | null = null;
    let dernierNon: number | null = null;
    for (const [i, s] of steps.entries()) {
      if (faits.has(s.stepOrder) || (etat && s.stepOrder <= etat.currentStep)) continue;
      let cond: ElementFil["conditionAVenir"] = null;
      if (s.condition === "if_invite_accepted") { if (!acceptee) cond = "si_acceptee"; }
      else if (s.condition === "if_invite_not_accepted") { if (acceptee) continue; cond = "si_non_acceptee"; }

      let t: number | null = null;
      if (base && !(cond === "si_acceptee" && invitationEnAttente)) {
        const prec: number | null = cond === "si_acceptee" ? dernierAcc : cond === "si_non_acceptee" ? dernierNon
          : (dernierAcc ?? dernierNon);
        t = prec == null ? base.getTime() : prec + s.delayDays * JOUR;
        if (cond !== "si_non_acceptee") dernierAcc = t;
        if (cond !== "si_acceptee") dernierNon = t;
      }

      const brouillon = e.messages.find((m) => !m.sentAt && stepOrderFromMessageType(m.messageType) === s.stepOrder
        && e.envois.some((x) => x.stepOrder === s.stepOrder && x.status === "draft"));
      const av = e.aVenir.find((a) => a.stepId === s.id);
      const corps = brouillon ? brouillon.body : av?.body ?? null;
      fil.push(element({
        type: "a_venir", canal: canalDe(s.channel), date: t == null ? null : new Date(t).toISOString(), dateEstimee: t != null,
        stepId: s.id, stepOrder: s.stepOrder, role: roles[i], texte: corps ?? "",
        sujet: brouillon ? brouillon.subject : av?.subject ?? null,
        sansNote: roles[i] === "invitation" && s.channel === "linkedin" && corps != null && !norm(corps),
        conditionAVenir: cond, edite: !!av?.edited, qualite: av?.qualite ?? null, defauts: av?.defauts ?? [],
        action: brouillon ? { type: "linkedin_a_envoyer", outreachMessageId: brouillon.id } : null,
      }));
    }
  }

  // Ordre : le passé (envoyé, en cours, reçu) avant l'avenir ; dans chaque partie par date, les
  // éléments sans date à la fin, dans l'ordre des étapes (tri stable).
  fil.sort((a, b) => {
    const pa = a.type === "a_venir" ? 1 : 0;
    const pb = b.type === "a_venir" ? 1 : 0;
    if (pa !== pb) return pa - pb;
    if (a.date && b.date) return a.date.localeCompare(b.date);
    if (a.date) return -1;
    if (b.date) return 1;
    return (a.stepOrder ?? 0) - (b.stepOrder ?? 0);
  });

  // ── État.
  const envoyes = fil.filter((x) => x.type === "envoye" && x.date);
  const dernier = envoyes.at(-1) ?? null;
  const prochain = fil.find((x) => x.type === "a_venir" && x.date) ?? null;
  const recus = fil.filter((x) => x.type === "recu");
  let code: CodeEtatSuivi;
  let phrase: string;
  if (ecarte) { code = "ecarte"; phrase = "Cette personne est écartée. Plus aucun message ne part."; }
  else if (etat?.status === "unsubscribed" && !convATraiter) { code = "termine"; phrase = "Cette personne s'est désinscrite. Plus aucun message ne part."; }
  else if (convATraiter || etat?.status === "stopped_replied") {
    code = "a_repondu";
    const d = recus.at(-1)?.date ?? etat?.repliedAt?.toISOString() ?? null;
    phrase = d ? `A répondu le ${jour(d)} · séquence arrêtée` : "A répondu · séquence arrêtée";
  } else if (etat && TERMINES.has(etat.status)) {
    code = "termine";
    const d = etat.lastStepSentAt ?? (dernier?.date ? new Date(dernier.date) : null);
    // Un échec n'est pas un silence : rien n'est jamais arrivé à cette personne.
    const jamaisJointe = ["failed", "bounced", "completed"].includes(etat.status) && !fil.some((x) => x.type === "envoye" && !x.refuse);
    phrase = jamaisJointe ? "Aucun message ne lui est arrivé."
      : d ? `Tout est parti, sans réponse. Le dernier message date du ${jour(d)}` : "Tout est parti, sans réponse.";
  } else if (!etat) {
    if (lead.stage === "messages_ready" && !valide) { code = "a_valider"; phrase = "Ses messages sont prêts. Il reste à les relire."; }
    else if (valide && lead.stage === "messages_ready") { code = "pret"; phrase = "Ses messages sont validés. Il reste à programmer l'envoi."; }
    else if (!lead.stage || lead.stage === "identified") { code = "hors_sequence"; phrase = "Naya lit son profil et prépare ses messages."; }
    else { code = "hors_sequence"; phrase = "Pas encore en séquence"; }
  } else if (!valide) {
    code = "retenu";
    const raison = etat.status === "paused" ? lireGarde(lead)?.attention : null;
    phrase = estRaisonSalon(raison) ? raison! : RAISON_VALIDATION_MANQUANTE;
  }
  else if (dernier && dernier.role === "invitation" && dernier.canal === "linkedin" && !acceptee) {
    code = "invitation_envoyee";
    phrase = `Invitation envoyée le ${jour(dernier.date!)}, en attente d'acceptation`;
  } else {
    code = "en_cours";
    const suite = etat.status === "paused" ? "séquence en pause"
      : prochain ? `${nomDe(prochain.role).nom} prévue le ${jour(prochain.date!)}` : null;
    if (dernier) {
      const n = nomDe(dernier.role);
      phrase = `${majuscule(n.nom)} ${n.envoye} le ${jour(dernier.date!)}${suite ? ` · ${suite}` : ""}`;
    } else phrase = suite ? `En séquence · ${suite}` : "En séquence";
  }

  // En pause : la raison notée dit aussi comment reprendre, ce que « séquence en pause » ne dit pas.
  const raisonPause = etat?.status === "paused" ? lireGarde(lead)?.attention : null;
  if (raisonPause && (code === "en_cours" || code === "invitation_envoyee")) phrase = raisonPause;

  // ── Action : une seule, posée aussi sur l'élément concerné.
  let action: ActionSuivi | null = null;
  if (!ecarte) {
    const brouillon = fil.find((x) => x.action?.type === "linkedin_a_envoyer");
    const invitation = fil.find((x) => x.type === "envoye" && x.role === "invitation" && x.canal === "linkedin");
    if (convATraiter) {
      action = { type: "repondre", conversationId: convATraiter.id };
      const cible = [...fil].reverse().find((x) => x.type === "recu");
      if (cible) cible.action = action;
    } else if (brouillon) action = brouillon.action;
    else if (code === "a_valider" || code === "retenu") {
      action = { type: "valider" };
      const cible = fil.find((x) => x.type === "a_venir");
      if (cible) cible.action = action;
    } else if (invitation && !acceptee && etat && !arretee) {
      action = { type: "invitation_acceptee" };
      invitation.action = action;
    }
  }

  return { etat: { code, phrase }, fil, action };
}
