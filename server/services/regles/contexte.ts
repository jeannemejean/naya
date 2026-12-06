// Les règles de contenu actives, prêtes à entrer dans un prompt (spec 2026-12-06, objectif 3).
// Interrupteur vérifié AVANT toute lecture : hors interrupteur, aucun coût et aucun changement.
import { reglesContenuActivesPour } from "../fil/interrupteur";
import { sectionRegles, type Regle } from "./pur";

export const CONSIGNE_REGLES_AGENT = `## Règles de contenu
Quand l'utilisatrice dit quelque chose de durable sur le contenu d'une marque (ton, sujets, formats, rythme, plateformes), propose de le retenir avec \`retenir_regle\`, en une phrase courte et en nommant la marque (ou toutes ses marques). Jamais pour un fait ponctuel (une date, un post déjà programmé). Si la marque n'est pas claire, demande laquelle. Si une règle existante dit déjà la même chose, ne propose rien ; si elle la contredit, propose la nouvelle avec \`remplace\`.`;

export async function sectionReglesPour(
  userId: string,
  projectId: number | null,
  deps: { actif?: (u: string) => boolean; lire?: (u: string, p: number | null) => Promise<Regle[]> } = {},
): Promise<string> {
  const actif = deps.actif ?? ((u: string) => reglesContenuActivesPour(u));
  if (!actif(userId)) return "";
  try {
    const lire = deps.lire ?? (await import("./stockage")).reglesActives;
    return sectionRegles(await lire(userId, projectId));
  } catch (e: any) {
    console.error(`[regles] lecture des règles (userId=${userId}, projectId=${projectId}) :`, e?.message ?? e);
    return "";
  }
}
