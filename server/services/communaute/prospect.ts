// Communauté : « Ajouter aux prospects ». Retrouver la fiche qui existe déjà plutôt qu'en créer une
// seconde, et ne jamais inventer une adresse de profil. Pur : les fiches sont fournies.
import type { InsertLead, MessageCommunaute } from "@shared/schema";
import { indexerLeads, leadDe, type LeadConnu } from "../engagement/regles";

type Auteur = Pick<MessageCommunaute, "projectId" | "socialAccountId" | "type" | "auteurHandle" | "auteurNom" | "texte">;

/** Compte négatif : une page LinkedIn lue par Metricool, qui ne donne que le nom affiché. */
const surLinkedin = (m: Auteur) => m.socialAccountId < 0;

/** Le compte Instagram de l'auteur ; null si on n'a qu'un nom affiché ou un numéro interne. */
function compteInstagram(m: Auteur): string | null {
  const h = m.auteurHandle.trim().replace(/^@/, "");
  return !surLinkedin(m) && /^[a-z0-9._]{1,30}$/i.test(h) && !/^\d{10,}$/.test(h) ? h : null;
}
const adresse = (compte: string | null) => (compte ? `https://instagram.com/${compte}` : null);

/** La fiche vivante de cet auteur : son compte Instagram ; sur LinkedIn, son nom complet s'il n'en désigne qu'une. */
export function prospectExistant(m: Auteur, fiches: (LeadConnu & { id: number })[]): number | null {
  const compte = compteInstagram(m);
  return leadDe({
    cle: compte ? `ig:${compte.toLowerCase()}` : "", profilUrl: adresse(compte), nom: surLinkedin(m) ? m.auteurHandle : null,
  }, indexerLeads(fiches));
}

/** Une fiche simple, sans campagne ni envoi. */
export function fichePourMessage(userId: string, m: Auteur): InsertLead {
  const compte = compteInstagram(m);
  const extrait = m.texte.length > 80 ? `${m.texte.slice(0, 79)}…` : m.texte;
  return {
    userId, projectId: m.projectId, name: compte ? `@${compte}` : m.auteurNom || m.auteurHandle,
    instagramUrl: adresse(compte), profileUrl: adresse(compte),
    status: "discovered", platform: surLinkedin(m) ? "linkedin" : "instagram",
    notes: `Vu dans la Communauté (${m.type === "message_prive" ? "message privé" : "commentaire"}) : « ${extrait} »`,
  };
}
