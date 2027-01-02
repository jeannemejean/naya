// Ce que « Relire » et « Tout programmer » lisent dans un message. PUR.
import type { MessageARelire, PersonneARelire } from "@shared/fil-prospection";

/** Limite d'une note d'invitation LinkedIn : celle des règles d'écriture (doctrine.ts). */
export const LIMITE_NOTE_LINKEDIN = 300;

export const genreDuMessage = (m: Pick<MessageARelire, "canal" | "invitation">) => (m.canal === "email" ? "email" : m.invitation ? "invitation" : "message");
/** Un de ses messages est bloqué : le serveur refuserait, autant le montrer avant le clic. */
export const aCorriger = (p: Pick<PersonneARelire, "messages">) => p.messages.some((m) => m.defauts.length > 0);

/** Le texte coupé autour de la date mise par Naya, pour la surligner. */
export function autour(texte: string, extrait: string | undefined): [string, string, string] {
  const i = extrait ? texte.indexOf(extrait) : -1;
  return i < 0 ? [texte, "", ""] : [texte.slice(0, i), extrait!, texte.slice(i + extrait!.length)];
}
