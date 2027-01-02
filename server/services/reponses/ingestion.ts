/**
 * Réception des webhooks Unipile (spec §6.4–§6.7) : un prospect répond (LinkedIn ou Gmail),
 * accepte une invitation, ouvre/clique un email ; un compte se déconnecte.
 *
 * `normaliser` est le SEUL endroit qui connaît la forme des payloads Unipile.
 * `traiterEvenement` reçoit ses accès au stockage par injection (testable sans base).
 *
 * Invariants :
 *  - compte inconnu ou aucun prospect rattaché → rien n'est stocké (emails personnels) ;
 *  - idempotent : un `providerMessageId` déjà en base n'est jamais retraité (Unipile renvoie
 *    jusqu'à 5 fois) ;
 *  - une vraie réponse arrête la séquence sur TOUS les canaux ; une absence ou un accusé non ;
 *  - l'utilisatrice écrit elle-même à un prospect en séquence : pause (message-manuel.ts) ; jamais
 *    pour un envoi de Naya, et au moindre doute rien ne change ;
 *  - jamais coupée par PROSPECTION_SENDING_ENABLED (c'est de la lecture) ;
 *  - on ne journalise jamais le sujet ni le corps d'un message.
 */
import { accueilV2ActifPour, filActifPour } from "../fil/interrupteur";
import { classerTonalite, type Tonalite } from "../prospection/ce-qui-marche";
import { estLeadTest } from "../prospection-mode-test";
import { suspendreCollegues } from "../prospection-enrolement";
import type {
  EtatAvantReponse, InboxConversation, InboxMessage, InsertInboxConversation, InsertInboxMessage, InsertTask, Lead,
  LeadSequenceState, OutreachMessage, Task,
} from "@shared/schema";
import type { IStorage } from "../../storage";
import { listUnipileAccounts, publicIdFromUrl } from "../linkedin";
import { classerMessage, type Classement } from "./tri";
import { rattacherLead, normaliserEmail, type ViaRattachement } from "./rattachement";
import { avecRelances, estEtatAvant, type SuiteReponse } from "./relance-etat";
import { archiverSuitesOuvertes, archiverTachesDuProspect } from "../suites/taches";
import { vueRelances } from "./relance";
import { RAISON_ECRIT_TOI_MEME, sequencesAMettreEnPause, type TracesSequence } from "./message-manuel";
import { rattacheurDuPassage, type BrouillonTache, type Rattachement } from "../fil/rattachement";
import { fuseauUtilisatrice } from "../../utils/timezone";

export interface EvenementNormalise {
  kind: "message" | "mail" | "relation" | "suivi" | "compte";
  accountId: string;
  providerMessageId?: string;
  /** Email : tous ses identifiants (Unipile, Gmail, RFC) ; l'envoi de Naya n'en a gardé qu'un. */
  identifiants?: string[];
  chatId?: string;
  threadId?: string;
  /** Identifiants du message auquel celui-ci répond (email). */
  inReplyTo?: string[];
  fromSelf: boolean;
  /** L'INTERLOCUTEUR (le prospect) : l'expéditeur si entrant, le destinataire si `fromSelf`. */
  senderProviderId?: string;
  senderPublicId?: string;
  /** LinkedIn : identifiants (`attendee_provider_id`) de tous les participants du chat. */
  participants?: string[];
  senderEmail?: string;
  /** Destinataires directs (To) d'un email, normalisés. */
  destinataires?: string[];
  subject?: string;
  body?: string;
  headers?: Record<string, string>;
  sentAt: Date;
  suivi?: "ouvert" | "clic";
  label?: string;
  statutCompte?: string;
}

export type Canal = "email" | "linkedin";
export interface CompteUnipile { userId: string; projectId: number | null; canal: Canal }

export interface DepsIngestion {
  /** Accueil v2 : vrai si la tâche « Répondre à » doit être urgente (interrupteur). Absent = non. */
  urgentPour?(userId: string): boolean;
  now: () => Date;
  compteParId: (accountId: string) => Promise<CompteUnipile | null>;
  leadParFil: (userId: string, ids: string[]) => Promise<number | null>;
  leadParProviderId: (userId: string, providerId: string) => Promise<number | null>;
  leadParPublicId: (userId: string, publicId: string) => Promise<number | null>;
  leadContacteParEmail: (userId: string, email: string) => Promise<number | null>;
  getLead: (leadId: number, userId: string) => Promise<Lead | undefined>;
  updateLead: (leadId: number, userId: string, patch: Partial<Lead>) => Promise<unknown>;
  messageExiste: (providerMessageId: string) => Promise<boolean>;
  getConversation: (leadId: number, channel: Canal) => Promise<InboxConversation | undefined>;
  updateConversation: (id: number, patch: Partial<InboxConversation>) => Promise<unknown>;
  /** false si le message existait déjà (course entre deux livraisons du même webhook). */
  ajouterMessage: (row: InsertInboxMessage) => Promise<boolean>;
  dernierEntrantAt: (conversationId: number) => Promise<Date | null>;
  /** Messages d'une conversation (déduplication de l'écho d'un envoi fait depuis Naya). */
  messagesConversation: (conversationId: number) => Promise<InboxMessage[]>;
  /**
   * EN UNE TRANSACTION : obtient la conversation (créée avec `conv` si absente), réserve le
   * message (null s'il existait déjà : rien n'est écrit), lit l'état de séquence verrouillé,
   * applique `plan` à l'état et à la conversation. Rien n'est perdu si une étape suivante échoue.
   */
  enregistrerEntrant: (
    conv: InsertInboxConversation, msg: Omit<InsertInboxMessage, "conversationId">, plan: PlanEntrant,
  ) => Promise<InboxConversation | null>;
  /** Pose `taskId = nouveau` seulement si la conversation porte encore `ancien` (compare-and-set). */
  attacherTache: (conversationId: number, ancien: number | null, nouveau: number) => Promise<boolean>;
  supprimerTache: (id: number) => Promise<unknown>;
  supprimerBrouillonsLinkedIn: (leadId: number, userId: string) => Promise<unknown>;
  dernierMessageEnvoye: (leadId: number) => Promise<OutreachMessage | undefined>;
  /** Les collègues de ce prospect dont une séquence est en cours. */
  collegues: (lead: Lead, userId: string) => Promise<number[]>;
  suspendreSequence: (leadId: number, raison: string) => Promise<unknown>;
  /** Les séquences de cette personne (toutes ses fiches) et la trace de ce que Naya lui a envoyé. Absent : jamais de pause. */
  tracesSequence?: (lead: Lead, userId: string) => Promise<TracesSequence>;
  /** « active » devient « paused », avec sa raison ; false si elle n'était plus active (rien n'est écrit). */
  mettreEnPause?: (leadId: number, raison: string) => Promise<boolean>;
  /** Un prospect en séquence, même jamais contacté : seulement pour un message écrit par l'utilisatrice. */
  leadEnSequence?: (userId: string, qui: { providerId: string | null; publicId: string | null; email: string | null }) => Promise<number | null>;
  updateOutreachMessage: (id: number, patch: Partial<OutreachMessage>) => Promise<unknown>;
  getTask: (id: number) => Promise<Task | undefined>;
  createTask: (t: InsertTask) => Promise<Task>;
  /** Fil conducteur : objectif et étape de la tâche (`{}` hors interrupteur). Absent : rien. */
  rattacher?: (userId: string, b: BrouillonTache) => Promise<Partial<Rattachement>>;
  completeTask: (id: number) => Promise<unknown>;
  markFeedbackReplied: (userId: string, leadId: number) => Promise<void>;
  /** Tonalité d'une réponse de prospect (ce qui marche), null si indisponible. */
  classerTonalite: (a: { userId: string; projectId: number | null; texte: string }) => Promise<Tonalite | null>;
  /** Suites de la prospection : ouvertes à cette utilisatrice ? Absent = non. */
  suitesActives?: (userId: string) => boolean;
  /** Note sur la conversation la tonalité de sa dernière réponse : elle remplace la suite précédente. */
  ecrireSuite?: (conversationId: number, suite: SuiteReponse) => Promise<unknown>;
  /** Archive les suites prévues pour ce prospect après une séquence sans réponse. */
  archiverSuites?: (userId: string, leadId: number) => Promise<unknown>;
  /** Il ne veut plus qu'on lui écrive : archive aussi la relance demandée et la proposition à préparer. */
  archiverTaches?: (userId: string, leadId: number) => Promise<unknown>;
  /** Point d'entrée UNIQUE de l'acceptation (garde la date la plus ancienne, réveille la séquence). */
  setLeadLinkedinConnected: (leadId: number, at: Date) => Promise<void>;
  marquerSuivi: (userId: string, leadId: number, step: number, champ: "openedAt" | "clickedAt", at: Date) => Promise<unknown>;
  /** Note la déconnexion (comptesDeconnectes) SANS retirer l'identifiant : l'envoi se met en pause, la réception continue. */
  deconnecterCompte: (compte: CompteUnipile, at: Date) => Promise<unknown>;
  /** Efface la marque de déconnexion de ce canal. */
  reconnecterCompte: (compte: CompteUnipile) => Promise<unknown>;
  fuseau: (userId: string) => Promise<string>;
  /**
   * Les adresses d'envoi PROPRES au périmètre du compte (adresse du Gmail relié, adresse
   * d'expédition de prospection de l'utilisatrice ou du client), en minuscules. Seul critère,
   * avec `fromSelf`, pour dire qu'un email vient de chez nous. Erreur → [] (dans le doute,
   * l'email est une réponse).
   */
  adressesPropres: (compte: CompteUnipile, accountId: string) => Promise<string[]>;
  /**
   * Jeanne a écrit au prospect (depuis Naya ou son téléphone) à l'instant `at` : la relance dont
   * le jour est arrivé est faite, sa tâche est cochée (sinon le brouillon resterait prêt à
   * partir une seconde fois). Au mieux.
   */
  cocherRelancePrete?: (conv: InboxConversation, userId: string, at: Date) => Promise<unknown>;
}

/** Décision appliquée DANS la transaction, à partir de l'état et de la conversation lus verrouillés. */
export type PlanEntrant = (
  state: LeadSequenceState | undefined, conv: InboxConversation,
) => { state: Partial<LeadSequenceState> | null; conv: Partial<InboxConversation> };

/** Ce que change un message entrant trié : séquence (arrêt, report) et conversation. Pure. */
export function planEntrant(
  tri: Classement, evt: Pick<EvenementNormalise, "sentAt" | "accountId">, fil: string | null, stageActuel?: string | null,
): PlanEntrant {
  return (state, conv) => {
    const patchConv: Partial<InboxConversation> = {
      lastMessageAt: !conv.lastMessageAt || evt.sentAt > conv.lastMessageAt ? evt.sentAt : conv.lastMessageAt,
    };
    if (!conv.providerChatId && fil) patchConv.providerChatId = fil;
    if (conv.unipileAccountId !== evt.accountId) patchConv.unipileAccountId = evt.accountId;

    if (tri.nature === "absence") {
      const report = state?.status === "active" && tri.retourLe && (!state.nextRunAt || state.nextRunAt < tri.retourLe);
      return { state: report ? { nextRunAt: tri.retourLe } : null, conv: patchConv };
    }
    if (tri.nature === "accuse") return { state: null, conv: patchConv };

    // Vraie réponse : arrêt sur tous les canaux, conversation à traiter.
    patchConv.statut = "a_traiter";
    patchConv.nonLu = true;
    let patchState: Partial<LeadSequenceState> | null = null;
    if (state && state.status !== "stopped_replied" && state.status !== "unsubscribed") {
      // Le jsonb peut ne porter que des décisions de relance : seul un `status` est un état d'avant.
      if (!estEtatAvant(conv.etatAvantReponse)) {
        const avant: EtatAvantReponse = {
          status: state.status, currentStep: state.currentStep,
          nextRunAt: state.nextRunAt ? state.nextRunAt.toISOString() : null,
          delayAnchorAt: state.delayAnchorAt ? state.delayAnchorAt.toISOString() : null,
          // R13 : de quoi défaire la réponse si Jeanne dit que ce n'en était pas une.
          repondueLe: evt.sentAt.toISOString(),
        };
        if (!tri.desinscription && stadeApresReponse(stageActuel)) avant.stageAvant = stageActuel || "identified";
        patchConv.etatAvantReponse = avecRelances(conv.etatAvantReponse, avant);
      }
      patchState = { status: tri.desinscription ? "unsubscribed" : "stopped_replied", repliedAt: evt.sentAt, nextRunAt: null };
    } else if (state?.status === "stopped_replied" && tri.desinscription) {
      patchState = { status: "unsubscribed", nextRunAt: null };
    }
    return { state: patchState, conv: patchConv };
  };
}

/** Note la réponse sur le dernier message envoyé : c'est là que les rapports la comptent. */
export async function marquerDernierMessageRepondu(
  deps: Pick<DepsIngestion, "dernierMessageEnvoye" | "updateOutreachMessage">,
  leadId: number,
  quand: Date,
): Promise<void> {
  const dernier = await deps.dernierMessageEnvoye(leadId);
  if (dernier && !dernier.responseReceived) {
    await deps.updateOutreachMessage(dernier.id, { responseReceived: true, responseDate: quand });
  }
}

/**
 * Ce qui marche : la tonalité de la PREMIÈRE réponse, notée sur le message qui l'a obtenue.
 * Une demande de désinscription est négative sans appel à l'IA ; un classement impossible
 * n'écrit rien (jamais deviné).
 * Avec `suite`, la tonalité de CETTE réponse, première ou non, est aussi notée sur la conversation :
 * c'est elle qui dit quelle suite proposer. Un prospect test n'a que la suite, jamais la statistique.
 */
export async function noterTonalite(
  deps: Pick<DepsIngestion, "dernierMessageEnvoye" | "updateOutreachMessage" | "classerTonalite" | "ecrireSuite">,
  a: {
    userId: string; projectId: number | null; leadId: number; texte: string; desinscription: boolean;
    test?: boolean; suite?: { conversationId: number; le: Date };
  },
): Promise<void> {
  const dernier: any = a.test ? null : await deps.dernierMessageEnvoye(a.leadId);
  const premiere = !!dernier && !dernier.reponseTonalite;
  if (!premiere && !a.suite) return;
  const tonalite = a.desinscription
    ? "negative"
    : await deps.classerTonalite({ userId: a.userId, projectId: a.projectId, texte: a.texte });
  if (a.suite) await deps.ecrireSuite?.(a.suite.conversationId, { le: a.suite.le.toISOString(), tonalite });
  if (premiere && tonalite) await deps.updateOutreachMessage(dernier.id, { reponseTonalite: tonalite } as any);
}

/** Fenêtre de déduplication de l'écho d'un message envoyé depuis Naya. */
export const ECHO_FENETRE_MS = 10 * 60_000;

/** Ordre du pipeline (miroir serveur de client/src/pages/outreach/stages.ts). */
export const STAGES = [
  "identified", "messages_ready", "connection_sent", "connected", "followup1_sent",
  "followup2_sent", "in_discussion", "proposal_sent", "signed", "no_follow",
] as const;

/** Passe à « en discussion » seulement depuis une étape antérieure ; jamais depuis no_follow. */
export function stadeApresReponse(stage: string | null | undefined): string | null {
  const s = stage || "identified";
  if (s === "no_follow") return null;
  const i = STAGES.indexOf(s as any);
  return i !== -1 && i < STAGES.indexOf("in_discussion") ? "in_discussion" : null;
}

/** Statuts Unipile signifiant que le compte ne synchronise plus (doc « Account status updates »). */
const STATUTS_DECONNECTE = new Set(["ERROR", "STOPPED", "CREDENTIALS", "DELETED"]);
/** Statuts signifiant que le compte synchronise de nouveau. */
const STATUTS_RECONNECTE = new Set(["OK", "RECONNECTED"]);

// ─── Normalisation des payloads Unipile ─────────────────────────────────────────

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
function date(v: unknown, repli: Date): Date {
  if (typeof v === "string" || typeof v === "number") {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return repli;
}

function texteDepuisHtml(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, "")
    .replace(/<div[^>]*class="[^"]*gmail_quote[\s\S]*$/i, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n")
    .trim();
}

function enTetes(h: unknown): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  if (Array.isArray(h)) {
    for (const x of h) {
      const k = str(x?.name ?? x?.key);
      if (k) out[k.toLowerCase()] = String(x?.value ?? "");
    }
  } else if (h && typeof h === "object") {
    for (const [k, v] of Object.entries(h)) out[k.toLowerCase()] = String(v ?? "");
  }
  return Object.keys(out).length ? out : undefined;
}

function publicId(url: unknown): string | undefined {
  return publicIdFromUrl(str(url))?.replace(/\/+$/, "") || undefined;
}

export function normaliser(payload: any): EvenementNormalise | null {
  if (!payload || typeof payload !== "object") return null;
  const maintenant = new Date();

  // Statut de compte : { AccountStatus: { account_id, account_type, message } }.
  if (payload.AccountStatus && typeof payload.AccountStatus === "object") {
    const accountId = str(payload.AccountStatus.account_id);
    if (!accountId) return null;
    return { kind: "compte", accountId, fromSelf: false, statutCompte: str(payload.AccountStatus.message)?.toUpperCase(), sentAt: maintenant };
  }

  const accountId = str(payload.account_id);
  const event = str(payload.event);
  if (!accountId || !event) return null;

  if (event === "message_received") {
    const moi = str(payload.account_info?.user_id);
    const expediteur = payload.sender ?? {};
    // `is_sender` (si présent) : le compte connecté est l'auteur.
    const fromSelf = payload.is_sender === true || payload.is_sender === 1
      || (!!moi && str(expediteur.attendee_provider_id) === moi);
    // Interlocuteur : l'expéditeur, ou si c'est Jeanne, l'unique autre participant.
    let autre = expediteur;
    if (fromSelf) {
      const autres = (Array.isArray(payload.attendees) ? payload.attendees : [])
        .filter((a: any) => str(a?.attendee_provider_id) && str(a.attendee_provider_id) !== moi);
      autre = autres.length === 1 ? autres[0] : {};
    }
    const providerMessageId = str(payload.message_id);
    if (!providerMessageId) return null;
    const participants = (Array.isArray(payload.attendees) ? payload.attendees : [])
      .map((a: any) => str(a?.attendee_provider_id)).filter((x: string | undefined): x is string => !!x);
    return {
      kind: "message", accountId, providerMessageId, chatId: str(payload.chat_id), fromSelf,
      senderProviderId: str(autre?.attendee_provider_id), senderPublicId: publicId(autre?.attendee_profile_url),
      participants: participants.length ? participants : undefined,
      body: typeof payload.message === "string" ? payload.message : "",
      sentAt: date(payload.timestamp, maintenant),
    };
  }

  if (event === "mail_received" || event === "mail_sent") {
    const dossiers: string[] = Array.isArray(payload.folders) ? payload.folders.map(String) : [];
    const fromSelf = event === "mail_sent" || /^sent$/i.test(String(payload.role ?? ""))
      || dossiers.some((f) => /(^|\/|\b)sent\b|envoy/i.test(f));
    const destinataires: string[] = (Array.isArray(payload.to_attendees) ? payload.to_attendees : [])
      .map((a: any) => str(a?.identifier)).filter((x: string | undefined): x is string => !!x).map(normaliserEmail);
    const interlocuteur = fromSelf ? destinataires[0] : str(payload.from_attendee?.identifier);
    const providerMessageId = str(payload.email_id) ?? str(payload.provider_id) ?? str(payload.message_id);
    if (!providerMessageId) return null;
    const inReplyTo = [str(payload.in_reply_to?.id), str(payload.in_reply_to?.message_id)].filter((x): x is string => !!x);
    const body = str(payload.body_plain) ?? (typeof payload.body === "string" ? texteDepuisHtml(payload.body) : "");
    return {
      kind: "mail", accountId, providerMessageId, threadId: str(payload.thread_id),
      identifiants: [str(payload.email_id), str(payload.provider_id), str(payload.message_id)].filter((x): x is string => !!x),
      inReplyTo: inReplyTo.length ? inReplyTo : undefined, fromSelf,
      senderEmail: interlocuteur ? normaliserEmail(interlocuteur) : undefined,
      destinataires: destinataires.length ? destinataires : undefined,
      subject: str(payload.subject), body, headers: enTetes(payload.headers),
      sentAt: date(payload.date, maintenant),
    };
  }

  if (event === "new_relation") {
    return {
      kind: "relation", accountId, fromSelf: false,
      senderProviderId: str(payload.user_provider_id),
      senderPublicId: str(payload.user_public_identifier) ?? publicId(payload.user_profile_url),
      // Le payload ne porte pas de date : l'instant de réception (setLeadLinkedinConnected garde la plus ancienne).
      sentAt: maintenant,
    };
  }

  if (event === "mail_opened" || event === "mail_link_clicked") {
    return {
      kind: "suivi", accountId, fromSelf: false, suivi: event === "mail_opened" ? "ouvert" : "clic",
      label: str(payload.label), sentAt: date(payload.date, maintenant),
    };
  }

  return null;
}

// ─── Traitement ─────────────────────────────────────────────────────────────────

function aujourdhuiDans(fuseau: string, now: Date): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: fuseau }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(now);
  }
}

/** Ce dont a besoin la tâche « Répondre à X » (posée aussi le matin pour une réponse restée sans tâche : fil/suites). */
export type DepsTacheReponse = Pick<DepsIngestion, "getTask" | "fuseau" | "rattacher" | "createTask" | "now" | "urgentPour" | "attacherTache" | "supprimerTache">;

/**
 * La tâche « Répondre à X » d'aujourd'hui, une seule ouverte à la fois. Rend false si rien n'est
 * posé : une tâche est déjà ouverte, ou une autre réponse simultanée l'a posée (compare-and-set).
 */
export async function poserTacheReponse(deps: DepsTacheReponse, a: {
  userId: string; conv: Pick<InboxConversation, "id" | "taskId">; lead: Pick<Lead, "id" | "name" | "company" | "projectId">;
  channel: string; projetCompte: number | null;
}): Promise<boolean> {
  const { userId, conv, lead, channel } = a;
  const ancien = conv.taskId ?? null;
  const ouverte = ancien != null ? await deps.getTask(ancien) : undefined;
  if (ouverte && !ouverte.completed && !ouverte.archivedAt) return false; // une seule tâche à la fois
  const fuseau = await deps.fuseau(userId);
  const rattachement = deps.rattacher
    ? await deps.rattacher(userId, { projectId: lead.projectId ?? a.projetCompte ?? null, leadId: lead.id, type: "outreach" })
    : {};
  const tache = await deps.createTask({
    ...rattachement,
    userId,
    projectId: lead.projectId ?? a.projetCompte,
    title: `Répondre à ${lead.name}${lead.company ? ` (${lead.company})` : ""} — ${channel === "linkedin" ? "LinkedIn" : "email"}`,
    type: "outreach",
    category: "conversion",
    leadId: lead.id,
    scheduledDate: aujourdhuiDans(fuseau, deps.now()),
    estimatedDuration: 10,
    source: "reponse_prospect",
    actionData: { lien: `/outreach?onglet=reponses&conversation=${conv.id}` },
    // Accueil v2 : une réponse de prospect est urgente, placée en tête de journée.
    ...(deps.urgentPour?.(userId) ? { urgent: true } : {}),
  });
  // Deux réponses simultanées : la seconde perd le compare-and-set et retire sa tâche.
  if (!(await deps.attacherTache(conv.id, ancien, tache.id))) { await deps.supprimerTache(tache.id); return false; }
  return true;
}

export async function traiterEvenement(evt: EvenementNormalise, deps: DepsIngestion): Promise<void> {
  const compte = await deps.compteParId(evt.accountId);
  if (!compte) return;
  const userId = compte.userId;

  if (evt.kind === "compte") {
    if (evt.statutCompte && STATUTS_DECONNECTE.has(evt.statutCompte)) {
      console.warn(`[Reponses] compte ${compte.canal} déconnecté (${evt.statutCompte}) — utilisatrice ${userId}${compte.projectId != null ? `, projet ${compte.projectId}` : ""} : envoi en pause sur ce canal`);
      await deps.deconnecterCompte(compte, deps.now());
    } else if (evt.statutCompte && STATUTS_RECONNECTE.has(evt.statutCompte)) {
      await deps.reconnecterCompte(compte);
    }
    return;
  }

  if (evt.kind === "suivi") {
    const m = /^lead:(\d+):step:(\d+)$/.exec(evt.label ?? "");
    if (!m) return;
    await deps.marquerSuivi(userId, Number(m[1]), Number(m[2]), evt.suivi === "clic" ? "clickedAt" : "openedAt", evt.sentAt);
    return;
  }

  let trouve: { leadId: number; via: ViaRattachement | "sequence" } | null = await rattacherLead(evt, {
    leadParFil: (ids) => deps.leadParFil(userId, ids),
    leadParProviderId: (p) => deps.leadParProviderId(userId, p),
    leadParPublicId: (p) => deps.leadParPublicId(userId, p),
    leadContacteParEmail: (e) => deps.leadContacteParEmail(userId, e),
  });
  // Elle écrit la première à quelqu'un que Naya s'apprête à contacter : sa séquence doit attendre.
  if (!trouve && evt.fromSelf && deps.leadEnSequence && (evt.kind === "message" || evt.kind === "mail")) {
    const leadId = await deps.leadEnSequence(userId, {
      providerId: evt.senderProviderId ?? null, publicId: evt.senderPublicId ?? null, email: evt.senderEmail ? normaliserEmail(evt.senderEmail) : null,
    });
    if (leadId != null) trouve = { leadId, via: "sequence" };
  }
  if (!trouve) return;
  const lead = await deps.getLead(trouve.leadId, userId);
  if (!lead) return;

  if (evt.kind === "relation") {
    await deps.setLeadLinkedinConnected(lead.id, evt.sentAt);
    if (!lead.linkedinProviderId && evt.senderProviderId) {
      await deps.updateLead(lead.id, userId, { linkedinProviderId: evt.senderProviderId });
    }
    return;
  }

  // message / mail
  if (!evt.providerMessageId) return;
  if (await deps.messageExiste(evt.providerMessageId)) return;
  const channel: Canal = evt.kind === "message" ? "linkedin" : "email";
  const fil = evt.chatId ?? evt.threadId ?? null;
  const message = (conversationId: number, sens: "entrant" | "sortant", nature: string): InsertInboxMessage => ({
    conversationId, providerMessageId: evt.providerMessageId!, sens, nature,
    subject: evt.subject ?? null, body: evt.body ?? "", sentAt: evt.sentAt,
  });
  const plusRecent = (a: Date | null | undefined) => (!a || evt.sentAt > a ? evt.sentAt : a);

  // Un email non marqué « envoyé » n'est de chez nous que si son expéditeur est l'une de NOS
  // adresses (Gmail relié, adresse d'expédition du périmètre). Un collègue ou une assistante
  // du prospect qui répond à tous (prospect en copie) est une RÉPONSE : la séquence s'arrête.
  const adresseNous = async (): Promise<boolean> => {
    if (evt.kind !== "mail" || !evt.senderEmail) return false;
    const exp = normaliserEmail(evt.senderEmail);
    let propres: string[] = [];
    try { propres = await deps.adressesPropres(compte, evt.accountId); } catch { propres = []; }
    return propres.some((a) => !!a && normaliserEmail(a) === exp);
  };
  // LinkedIn, dans un chat rattaché par le fil : un expéditeur différent du prospect n'est
  // Jeanne QUE si l'identifiant stocké du prospect figure tel quel parmi les participants
  // (preuve que les formats concordent : ACo… vs ACw… Sales Nav, repli `data.id`). Sans cette
  // preuve, seuls `is_sender` / `account_info.user_id` comptent (fromSelf) : dans le doute,
  // c'est une réponse du prospect.
  const idLead = lead.linkedinProviderId;
  const deChezNous = evt.fromSelf
    || (evt.kind === "message" && trouve.via === "fil" && !!idLead && !!evt.senderProviderId
      && !!evt.participants?.includes(idLead) && evt.senderProviderId !== idLead)
    || (await adresseNous());

  // Écrit à la main à un prospect en séquence : pause, sans tâche ni conversation. Ne peut que
  // retenir des envois ; une panne ici ne doit pas empêcher de ranger le message.
  const pauseSiEcritALaMain = async (sortants: string[]) => {
    if (!deps.tracesSequence || !deps.mettreEnPause) return;
    try {
      const traces = await deps.tracesSequence(lead, userId);
      for (const id of sequencesAMettreEnPause(evt, channel, traces, sortants)) await deps.mettreEnPause(id, RAISON_ECRIT_TOI_MEME);
    } catch (e: any) {
      console.error(`[Reponses] lead ${lead.id} : pause après un message écrit à la main échouée — ${String(e?.message ?? e).split(/\bparams:/)[0].slice(0, 160)}`);
    }
  };

  if (deChezNous) {
    // Jeanne écrit (depuis Naya ou son téléphone) : ajouté au fil existant, jamais une réponse.
    const conv = await deps.getConversation(lead.id, channel);
    if (!conv) return pauseSiEcritALaMain([]);
    const sortants = (await deps.messagesConversation(conv.id)).filter((m) => m.sens === "sortant");
    await pauseSiEcritALaMain(sortants.map((m) => m.body ?? ""));
    const dernierEntrant = await deps.dernierEntrantAt(conv.id);
    // Écho d'une réponse envoyée depuis la boîte (identifiant fournisseur différent, ex. Gmail) :
    // même texte sortant déjà stocké (ou en vol) dans les 10 minutes → pas de doublon.
    const corps = (evt.body ?? "").trim();
    const deja = !!corps && sortants.some((m) =>
      (m.nature === "nous" || m.nature === "en_attente")
      && (m.body ?? "").trim() === corps
      && Math.abs(new Date(m.sentAt).getTime() - evt.sentAt.getTime()) <= ECHO_FENETRE_MS);
    if (!deja && !(await deps.ajouterMessage(message(conv.id, "sortant", "nous")))) return;
    const patch: Partial<InboxConversation> = { lastMessageAt: plusRecent(conv.lastMessageAt) };
    if (dernierEntrant && evt.sentAt > dernierEntrant) {
      patch.statut = "traitee";
      patch.nonLu = false;
      if (conv.taskId) {
        const t = await deps.getTask(conv.taskId);
        if (t && !t.completed) await deps.completeTask(t.id);
      }
    }
    await deps.updateConversation(conv.id, patch);
    if (deps.cocherRelancePrete) {
      await deps.cocherRelancePrete(conv, userId, evt.sentAt).catch((e: any) =>
        console.error(`[Reponses] lead ${lead.id} : tâche de relance non cochée — ${String(e?.message ?? e).split(/\bparams:/)[0].slice(0, 160)}`));
    }
    return;
  }

  // Illisible, le dernier envoi ne change rien : sans lui, le message est une vraie réponse (R11).
  const dernierEnvoi = await deps.dernierMessageEnvoye(lead.id).catch(() => undefined);
  const tri = classerMessage({ subject: evt.subject, body: evt.body ?? "", headers: evt.headers }, evt.sentAt, dernierEnvoi?.sentAt ?? null);
  const estReponse = tri.nature === "reponse";
  const { conversationId: _c, ...msg } = message(0, "entrant", tri.nature);
  // Réservation du message + arrêt de la séquence + conversation : une seule transaction.
  const conv = await deps.enregistrerEntrant({
    userId, projectId: lead.projectId ?? compte.projectId, leadId: lead.id, channel,
    unipileAccountId: evt.accountId, providerChatId: fil,
    // Une absence ou un accusé reste visible dans la fiche, sans rien demander à Jeanne.
    statut: estReponse ? "a_traiter" : "traitee", nonLu: estReponse,
    lastMessageAt: evt.sentAt,
  }, msg, planEntrant(tri, evt, fil, lead.stage));
  if (!conv || !estReponse) return;

  // ── Suites d'une vraie réponse : au mieux, chacune journalisée si elle échoue. La réponse
  // est déjà enregistrée et visible (« à traiter ») quoi qu'il arrive ici.
  const auMieux = async (quoi: string, f: () => Promise<unknown>) => {
    try { await f(); } catch (e: any) {
      console.error(`[Reponses] lead ${lead.id} : ${quoi} échoué — ${String(e?.message ?? e).split(/\bparams:/)[0].slice(0, 160)}`);
    }
  };
  await auMieux("suppression des brouillons LinkedIn", () => deps.supprimerBrouillonsLinkedIn(lead.id, userId));
  await auMieux("marquage du message envoyé", () => marquerDernierMessageRepondu(deps, lead.id, evt.sentAt));
  await auMieux("pause des collègues", () => suspendreCollegues({
    collegues: () => deps.collegues(lead, userId),
    suspendre: deps.suspendreSequence,
  }));
  await auMieux("passage en discussion", async () => {
    const stade = stadeApresReponse(lead.stage);
    if (stade) await deps.updateLead(lead.id, userId, { stage: stade });
  });
  await auMieux("création de la tâche", () => poserTacheReponse(deps, { userId, conv, lead, channel, projetCompte: compte.projectId ?? null }));
  // La suite prévue après une séquence sans réponse (« Relancer X ») n'a plus d'objet ; désinscrit, plus rien n'en a.
  await auMieux("retrait de la suite prévue", async () => (tri.desinscription ? deps.archiverTaches : deps.archiverSuites)?.(userId, lead.id));
  // Un prospect test (mode test) n'alimente jamais l'apprentissage.
  const test = estLeadTest(lead);
  const suites = deps.suitesActives?.(userId) ?? false;
  if (!test) await auMieux("apprentissage (feedback)", () => deps.markFeedbackReplied(userId, lead.id));
  if (!test || suites) {
    await auMieux("tonalité de la réponse", () => noterTonalite(deps, {
      userId, projectId: lead.projectId ?? compte.projectId ?? null, leadId: lead.id,
      texte: evt.body ?? "", desinscription: tri.desinscription, test,
      ...(suites ? { suite: { conversationId: conv.id, le: evt.sentAt } } : {}),
    }));
  }
}

/** Adresse du compte Google derrière une connexion Unipile, gardée 10 min (lecture au mieux). */
const ADRESSE_COMPTE_TTL_MS = 10 * 60_000;
const adressesComptes = new Map<string, { adresse: string | null; le: number }>();
async function adresseCompteUnipile(accountId: string): Promise<string | null> {
  const c = adressesComptes.get(accountId);
  if (c && Date.now() - c.le < ADRESSE_COMPTE_TTL_MS) return c.adresse;
  try {
    // Borné à 5 s : le webhook attend ce traitement (500 au-delà de 20 s).
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const comptes = await Promise.race([
      listUnipileAccounts(),
      new Promise<never>((_r, rej) => { minuteur = setTimeout(() => rej(new Error("delai")), 5_000); }),
    ]).finally(() => clearTimeout(minuteur));
    const adresse = comptes.find((x) => x.id === accountId)?.adresse ?? null;
    adressesComptes.set(accountId, { adresse, le: Date.now() });
    return adresse;
  } catch {
    return c?.adresse ?? null;
  }
}

/** Adresses d'envoi du périmètre d'un compte : Gmail relié + adresse d'expédition (utilisatrice ou client). */
export async function adressesPropresDepuis(
  s: Pick<IStorage, "getUserPreferences" | "getConnexionProjet">, compte: CompteUnipile, accountId: string,
  adresseCompte: (accountId: string) => Promise<string | null> = adresseCompteUnipile,
): Promise<string[]> {
  const out: string[] = [];
  const ajoute = (v: unknown) => { if (typeof v === "string" && v.trim()) out.push(normaliserEmail(v)); };
  if (compte.projectId == null) ajoute(((await s.getUserPreferences(compte.userId)) as any)?.prospectionSenderEmail);
  else ajoute(((await s.getConnexionProjet(compte.userId, compte.projectId)) as any)?.senderEmail);
  if (compte.canal === "email") ajoute(await adresseCompte(accountId).catch(() => null));
  return out;
}

/** Dépendances réelles (le stockage est passé par l'appelant pour garder ce module testable sans base). */
export function depsDepuisStorage(s: IStorage): DepsIngestion {
  return {
    now: () => new Date(),
    compteParId: (id) => s.trouverCompteUnipile(id),
    leadParFil: (u, ids) => s.leadParFilReponse(u, ids),
    leadParProviderId: (u, p) => s.leadContacteParLinkedinProviderId(u, p),
    leadParPublicId: (u, p) => s.leadContacteParLinkedinPublicId(u, p),
    leadContacteParEmail: (u, e) => s.leadContacteParEmail(u, e),
    getLead: (id, u) => s.getLead(id, u),
    updateLead: (id, u, p) => s.updateLead(id, u, p),
    messageExiste: (pm) => s.inboxMessageExiste(pm),
    getConversation: (l, c) => s.getInboxConversation(l, c),
    updateConversation: (id, p) => s.updateInboxConversation(id, p),
    ajouterMessage: (row) => s.ajouterInboxMessage(row),
    messagesConversation: (cid) => s.getInboxMessages(cid),
    dernierEntrantAt: (cid) => s.dernierEntrantInboxAt(cid),
    enregistrerEntrant: (conv, msg, plan) => s.enregistrerEntrantInbox(conv, msg, plan),
    attacherTache: (cid, ancien, nouveau) => s.attacherTacheInbox(cid, ancien, nouveau),
    supprimerTache: (id) => s.deleteTask(id),
    supprimerBrouillonsLinkedIn: (l, u) => s.deleteLinkedInDraftsForLead(l, u),
    dernierMessageEnvoye: (l) => s.getLatestOutreachByLead(l),
    collegues: (l, u) => s.colleguesEnSequence(l, u),
    suspendreSequence: (l, raison) => s.suspendreSequence(l, raison),
    tracesSequence: (l, u) => s.tracesSequence(l, u),
    mettreEnPause: (l, raison) => s.mettreEnPauseSiActive(l, raison),
    leadEnSequence: (u, qui) => s.leadEnSequence(u, qui),
    updateOutreachMessage: (id, p) => s.updateOutreachMessage(id, p),
    getTask: (id) => s.getTask(id),
    createTask: (t) => s.createTask(t),
    urgentPour: (u) => accueilV2ActifPour(u),
    rattacher: (u, b) => rattacheurDuPassage(u)(b),
    completeTask: (id) => s.completeTask(id),
    markFeedbackReplied: (u, l) => s.markFeedbackReplied(u, l),
    classerTonalite: (a) => classerTonalite(a),
    suitesActives: (u) => filActifPour(u),
    ecrireSuite: (cid, suite) => s.noterTonaliteSuiteInbox(cid, suite),
    archiverSuites: (u, l) => archiverSuitesOuvertes(u, l),
    archiverTaches: (u, l) => archiverTachesDuProspect(l, u),
    setLeadLinkedinConnected: (l, at) => s.setLeadLinkedinConnected(l, at),
    marquerSuivi: (u, l, step, champ, at) => s.marquerSuiviEmail(u, l, step, champ, at),
    deconnecterCompte: (c, at) => s.deconnecterCompteUnipile(c.userId, c.projectId, c.canal, at),
    reconnecterCompte: (c) => s.reconnecterCompteUnipile(c.userId, c.projectId, c.canal),
    fuseau: async (u) => fuseauUtilisatrice((await s.getUserPreferences(u))?.timezone),
    adressesPropres: (c, accountId) => adressesPropresDepuis(s, c, accountId),
    cocherRelancePrete: async (conv, u, at) => {
      const vue = await vueRelances(conv, await s.getInboxMessages(conv.id), await s.getUserPreferences(u),
        { now: () => at, getTask: (id) => s.getTask(id) });
      if (vue.prete) await s.completeTask(vue.prete.taskId);
    },
  };
}
