// Tout ce qui s'est dit avec un prospect, sur tous les canaux : nos messages envoyés et ses deux
// conversations. Lecture seule.
import { storage } from "../../storage";
import type { ElementFil } from "../reponses/fil-encadre";

/** Au-delà, les plus anciens n'apprennent plus rien à l'IA. */
const MESSAGES_MAX = 30;
const LONGUEUR_MAX = 2500;

export async function lireFil(userId: string, leadId: number): Promise<ElementFil[]> {
  const envoyes = (await storage.getOutreachMessages(userId, leadId)).filter((m) => m.sentAt);
  const fil: ElementFil[] = envoyes.map((m) => ({ de: "nous", canal: m.platform, date: new Date(m.sentAt!), sujet: m.subject, corps: m.body }));
  for (const canal of ["linkedin", "email"]) {
    const conv = await storage.getInboxConversation(leadId, canal);
    if (!conv || conv.userId !== userId) continue;
    for (const m of await storage.getInboxMessages(conv.id)) {
      fil.push({ de: m.sens === "entrant" ? "prospect" : "nous", canal, date: new Date(m.sentAt), sujet: m.subject, corps: m.body });
    }
  }
  return fil.sort((a, b) => a.date.getTime() - b.date.getTime()).slice(-MESSAGES_MAX)
    .map((m) => ({ ...m, corps: (m.corps ?? "").slice(0, LONGUEUR_MAX) }));
}
