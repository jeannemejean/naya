// Validation des messages préparés par Naya (onglet Prospects d'une campagne).
//
// Miroir client de server/services/prospection-verification.ts (`prospectsAValider`) : un
// prospect attend une validation quand Naya a rédigé ses messages (`messages_ready`) et que
// personne ne les a encore approuvés. `validatedAt` arrive en JSON, donc en chaîne ISO.

export interface ProspectValidable {
  id: number;
  stage?: string | null;
  validatedAt?: string | Date | null;
  archivedAt?: string | Date | null;
  enrichedProfile?: { nayaSequence?: { attention?: string | null } | null } | null;
  linkedinMessage?: string | null;
  emailMessage?: string | null;
  message1?: string | null;
  message2?: string | null;
}

/** Même règle que `estValide` côté serveur : une date absente ou illisible vaut « jamais validé ». */
export function estValide(validatedAt: string | Date | null | undefined): boolean {
  if (validatedAt == null || validatedAt === "") return false;
  const d = validatedAt instanceof Date ? validatedAt : new Date(validatedAt);
  return !Number.isNaN(d.getTime());
}

export function attendValidation(l: ProspectValidable): boolean {
  return l.stage === "messages_ready" && !estValide(l.validatedAt) && !l.archivedAt;
}

/**
 * Séquence retenue par le robot faute de validation. Le bouton Valider doit alors exister quelle
 * que soit l'étape, sinon la raison affichée demande une action que l'écran ne propose pas.
 */
export function retenuSansValidation(l: ProspectValidable): boolean {
  return !estValide(l.validatedAt) && !!l.enrichedProfile?.nayaSequence?.attention && !l.archivedAt;
}

export function prospectsAValider<T extends ProspectValidable>(leads: T[]): T[] {
  return leads.filter(attendValidation);
}

/** Validé et toujours à l'étape où il peut être contacté. */
export function estPretAPartir(l: ProspectValidable): boolean {
  return l.stage === "messages_ready" && estValide(l.validatedAt) && !l.archivedAt;
}

export type ChampMessage = "linkedinMessage" | "emailMessage";

export interface MessageAValider {
  champ: ChampMessage;
  canal: "linkedin" | "email";
  texte: string;
}

/**
 * Messages à relire, champs actuels d'abord, champs historiques (message1/2) en repli. Repli
 * seulement si le champ actuel n'existe pas : une invitation vidée exprès (« sans note ») ne
 * doit pas faire ressortir un ancien brouillon.
 */
export function messagesAValider(l: ProspectValidable): MessageAValider[] {
  const out: MessageAValider[] = [];
  const linkedin = l.linkedinMessage ?? l.message1;
  const email = l.emailMessage ?? l.message2;
  if (linkedin) out.push({ champ: "linkedinMessage", canal: "linkedin", texte: linkedin });
  if (email) out.push({ champ: "emailMessage", canal: "email", texte: email });
  return out;
}

/** Limite d'une note d'invitation et d'un message LinkedIn : celle des règles d'écriture (doctrine.ts). */
export const LIMITE_NOTE_LINKEDIN = 300;

export function depasseLimite(m: Pick<MessageAValider, "canal" | "texte">): boolean {
  return m.canal === "linkedin" && m.texte.length > LIMITE_NOTE_LINKEDIN;
}

/**
 * Champs à écrire quand l'utilisatrice corrige un message. Le champ historique est tenu à jour
 * pour que l'affichage (fiche prospect, cartes) montre le texte corrigé.
 */
export function miseAJourMessage(champ: ChampMessage, texte: string): Record<string, string> {
  return champ === "linkedinMessage"
    ? { linkedinMessage: texte, message1: texte }
    : { emailMessage: texte, message2: texte };
}

/**
 * Le serveur refuse de valider un prospect dont un message est encore « à revoir » (contrôle
 * qualité) : réponse 409 `messages_a_revoir`. apiRequest lève alors « 409: {json} ».
 */
export function estRefusARevoir(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : "";
  return msg.startsWith("409:") && msg.includes("messages_a_revoir");
}

/** Message qui a fait refuser la validation, et ce que le contrôle qualité lui reproche. */
export interface TouchePasValidee { stepId: number; canal: string; raisons: string[] }

/** Les raisons du refus, telles que le serveur les donne dans la réponse 409. */
export function lireRefus(err: unknown): TouchePasValidee[] {
  if (!estRefusARevoir(err)) return [];
  try {
    const liste = JSON.parse((err as Error).message.slice("409:".length)).aRevoir;
    return (Array.isArray(liste) ? liste : []).map((x: any) => ({
      stepId: x.stepId, canal: x.canal,
      raisons: (Array.isArray(x.defauts) ? x.defauts : []).map((d: any) => d?.raison).filter(Boolean),
    }));
  } catch {
    return [];
  }
}

/** Message d'une étape de séquence, tel que GET /api/leads/:id/step-messages le rend. */
export interface EtapeAValider {
  stepId: number;
  stepOrder: number;
  channel: string;
  role: string;
  subject: string | null;
  body: string | null;
}

export interface OuvertureAValider {
  stepId: number;
  role: string;
  canal: "linkedin" | "email";
  texte: string;
  subject: string | null;
  /** Invitation LinkedIn sans note : vide, et c'est voulu. */
  sansNote: boolean;
}

const ROLES_OUVERTURE = new Set(["invitation", "premier_message", "email_ouverture"]);

/**
 * Ce que la carte « à valider » montre : les messages de la séquence qui ouvrent le contact
 * (invitation, message après acceptation, premier e-mail), exactement ceux qui partiront.
 * L'invitation reste même vide (elle part sans note) ; un autre message pas encore rédigé n'a
 * rien à relire.
 */
export function messagesDOuverture(etapes: EtapeAValider[]): OuvertureAValider[] {
  const out: OuvertureAValider[] = [];
  for (const e of etapes) {
    if (!ROLES_OUVERTURE.has(e.role)) continue;
    const texte = e.body ?? "";
    const sansNote = e.role === "invitation" && e.channel === "linkedin" && !texte.trim();
    if (!texte.trim() && !sansNote) continue;
    out.push({ stepId: e.stepId, role: e.role, canal: e.channel === "linkedin" ? "linkedin" : "email", texte, subject: e.subject, sansNote });
  }
  return out;
}
