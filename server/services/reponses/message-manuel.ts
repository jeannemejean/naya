/**
 * L'utilisatrice écrit elle-même à un prospect en séquence : la séquence se met en pause, pour que
 * l'étape suivante ne parte pas par-dessus. Le webhook ne dit pas qui a écrit, elle ou Naya : on
 * compare à tout ce que Naya a envoyé à cette personne. Au moindre doute, rien ne change.
 *
 * Ce qui rend la réponse sûre : Naya RÉSERVE une étape avant de l'envoyer, puis garde le texte exact.
 * Un envoi sans réservation n'existe pas ; un envoi réservé sans texte gardé est un doute.
 */
import { stepOrderFromMessageType } from "../sequence-engine";

export const RAISON_ECRIT_TOI_MEME =
  "Tu as écrit toi-même à ce prospect : séquence en pause, rien n'est envoyé. Ajoute ce prospect à la séquence pour reprendre.";

/** Écart en deçà duquel un message et un envoi de Naya sur le même canal sont peut-être le même. */
const PROCHE_MS = 10 * 60_000;
/** Assez pour distinguer deux messages qui commencent par « Bonjour Marc », sans aller jusqu'à une note coupée. */
const DEBUT = 60;

export interface TracesSequence {
  /** Une ligne par fiche de la personne qui a une séquence. */
  sequences: { leadId: number; status: string; enrolledAt: Date | null; delayAnchorAt: Date | null }[];
  /** Messages partis, et brouillons LinkedIn à envoyer à la main (`sentAt` nul). */
  messages: { leadId: number; canal: string; messageType: string; texte: string | null; sentAt: Date | null; providerMessageId: string | null }[];
  /** Étapes réservées, en vol ou parties. */
  envois: { leadId: number; canal: string; stepOrder: number; status: string; le: Date | null }[];
}

export interface MessageSortant { body?: string; sentAt: Date; providerMessageId?: string; identifiants?: string[]; headers?: Record<string, string> }

/** Lettres et chiffres seulement : la mise en forme, les espaces et les accents changent en route. */
const empreinte = (s: string | null | undefined): string =>
  (s ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Même message, comparé par son DÉBUT : une note d'invitation est coupée, un e-mail finit par une
 * signature. Et pas « l'un contient l'autre » : une réponse écrite à la main cite souvent le mail de Naya.
 */
export function memeTexte(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = empreinte(a), y = empreinte(b);
  const n = Math.min(DEBUT, x.length, y.length);
  return n > 0 && x.slice(0, n) === y.slice(0, n);
}

/**
 * Les fiches dont la séquence doit s'arrêter là, parce qu'elle a écrit ce message elle-même.
 * `sortants` : ce qui est déjà dans le fil de la boîte (réponses envoyées depuis Naya). Pure.
 */
export function sequencesAMettreEnPause(evt: MessageSortant, canal: "linkedin" | "email", t: TracesSequence, sortants: string[] = []): number[] {
  const concernees = t.sequences.filter((s) => s.status === "active"
    // Écrit avant l'entrée en séquence, ou avant sa reprise : elle l'a relancée en le sachant.
    && [s.enrolledAt, s.delayAnchorAt].every((d) => !d || evt.sentAt > d));
  if (!concernees.length || !empreinte(evt.body)) return [];

  if (evt.headers?.["list-unsubscribe"]) return [];
  const ids = new Set([evt.providerMessageId, ...(evt.identifiants ?? [])]);
  if (t.messages.some((m) => m.providerMessageId && ids.has(m.providerMessageId))) return [];
  if ([...t.messages.map((m) => m.texte), ...sortants].some((texte) => memeTexte(texte, evt.body))) return [];

  const proche = (d: Date | null) => !!d && Math.abs(d.getTime() - evt.sentAt.getTime()) <= PROCHE_MS;
  const gardee = (e: TracesSequence["envois"][number]) =>
    t.messages.some((m) => m.leadId === e.leadId && stepOrderFromMessageType(m.messageType) === e.stepOrder);
  const doute = t.messages.some((m) => m.canal === canal && proche(m.sentAt))
    || t.envois.some((e) => e.canal === canal && (e.status === "claimed" || proche(e.le) || (e.status === "sent" && !gardee(e))));
  return doute ? [] : concernees.map((s) => s.leadId);
}
