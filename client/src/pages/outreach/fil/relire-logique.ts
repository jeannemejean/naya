// Ce que « Relire » et « Tout programmer » lisent dans un message. PUR.
import { ACCEPTABLES, type AcceptationEnvoi, type MessageARelire, type PersonneARelire, type RefusProgrammation } from "@shared/fil-prospection";

/** Limite d'une note d'invitation LinkedIn : celle des règles d'écriture (doctrine.ts). */
export const LIMITE_NOTE_LINKEDIN = 300;

export const genreDuMessage = (m: Pick<MessageARelire, "canal" | "invitation">) => (m.canal === "email" ? "email" : m.invitation ? "invitation" : "message");
/** Un de ses messages est bloqué : le serveur refuserait, autant le montrer avant le clic. */
export const aCorriger = (p: Pick<PersonneARelire, "messages">) => p.messages.some((m) => m.defauts.length > 0);

/** La suite dépend d'une invitation LinkedIn déjà partie : aucune date ne se promet. */
export const attendInvitation = (p: Pick<PersonneARelire, "messages">) => !!p.messages[0]?.condition;
export const texteModifie = (m: Pick<MessageARelire, "texte" | "sujet">, e: { texte: string; sujet: string }) => e.texte !== m.texte || e.sujet !== (m.sujet ?? "");

/** Ce que « quand même » accepte : ce qui est affiché, en plus de ce qu'elle a déjà accepté. Jamais un refus qu'elle n'a pas lu. */
export function aAccepter(p: Pick<PersonneARelire, "messages">, refus: { raison: RefusProgrammation } | null, deja: readonly AcceptationEnvoi[]): AcceptationEnvoi[] {
  return ACCEPTABLES.filter((a) => deja.includes(a) || refus?.raison === a || (a === "a_revoir" && aCorriger(p)));
}

/** Le texte coupé autour de la date mise par Naya, pour la surligner. */
export function autour(texte: string, extrait: string | undefined): [string, string, string] {
  const i = extrait ? texte.indexOf(extrait) : -1;
  return i < 0 ? [texte, "", ""] : [texte.slice(0, i), extrait!, texte.slice(i + extrait!.length)];
}
