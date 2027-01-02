// La fiche d'une personne : une phrase vraie, une action au plus, le reste replié.
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { cacheNeuf, rafraichissementRate, rendre } from "@/test/rendu";
import type { MotifFil, PersonneFil } from "@shared/fil-prospection";
import type { ElementFil, Suivi } from "../suivi-affichage";
import FichePersonne from "./FichePersonne";

const LEAD: any = { id: 7, name: "Alba Ferry", company: "Ferry", role: "Founder", stage: "messages_ready", prospectionCampaignId: 15, linkedinUrl: "https://www.linkedin.com/in/alba", email: null };
const personne = (motif: MotifFil, o: Partial<PersonneFil> = {}): PersonneFil => ({
  id: 7, nom: "Alba Ferry", poste: "Founder", entreprise: "Ferry", campagneId: 15, etape: "a_toi", motif, canal: null, le: null,
  email: null, emailCherche: true, linkedin: true, valide: false, raison: null, avis: null, ...o,
});
const element = (o: Partial<ElementFil> = {}): ElementFil => ({
  type: "a_venir", canal: "email", date: null, dateEstimee: false, stepId: 51, stepOrder: 1, role: "email_ouverture", texte: "Bonjour Alba", sujet: "Ferry", sansNote: false, refuse: false,
  accepteeLe: null, conditionAVenir: null, edite: false, qualite: "ok", defauts: [], action: null, ...o,
});
const fiche = (p: PersonneFil | null, suivi: Partial<Suivi> = {}, suites: any = null, lead = LEAD) => {
  const cache = cacheNeuf();
  cache.setQueryData(["/api/leads/7/suivi"], { etat: { code: "a_valider", phrase: "PHRASE DU SERVEUR" }, fil: [], action: null, personne: p, ...suivi });
  cache.setQueryData(["/api/prospection/campaigns"], [{ id: 15, name: "Londres", status: "active", projectId: 4 }]);
  if (suites) cache.setQueryData(["/api/suites/leads/7"], { accueil: null, suite: null, tache: null, ...suites });
  return rendre(createElement(FichePersonne, { lead, onFermer: () => {} }), cache, "/outreach/campaigns/15");
};
const texte = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
/** Ce qui est sous les yeux à l'ouverture : des parties repliées, seulement le titre. */
const visible = (html: string) => html.replace(/<details(?![^>]*\sopen)[^>]*>(<summary[\s\S]*?<\/summary>)[\s\S]*?<\/details>/g, "$1");
const principaux = (html: string) => (visible(html).match(/<(button|a)[^>]*bg-primary[^>]*>/g) ?? []).length;
const SANS_REPONSE = { suite: { type: "clore", raison: "injoignable" } };

describe("la fiche d'une personne", () => {
  it("à relire : on va relire, on ne valide pas ici", () => {
    const html = fiche(personne("relire"), { fil: [element()] });
    expect(texte(html)).toContain("Ses messages sont prêts. Il reste à les relire.");
    expect(texte(html)).toContain("LinkedIn · adresse e-mail introuvable");
    expect(texte(html)).toContain("Relire ses messages");
    expect(texte(visible(html))).not.toMatch(/Valider/);
  });
  it("programmée : la date, et de quoi l'arrêter", () => {
    const t = texte(fiche(personne("programme", { etape: "en_route", canal: "email", le: "2030-01-07T08:00:00Z" })));
    expect(t).toContain("Son e-mail part lundi 7 janvier 2030. Rien à faire d'ici là.");
    expect(t).toContain("Ne pas envoyer");
  });
  it("jamais jointe : ni « pas de réponse », ni mise en garde, et de quoi la rajouter", () => {
    const html = fiche(personne("jamais_joint", { etape: "termine", linkedin: false }), { etat: { code: "termine", phrase: "x" } }, SANS_REPONSE);
    const t = texte(visible(html));
    expect(t).toContain("Aucun message ne lui est arrivé.");
    expect(t).toContain("Rajouter");
    expect(t).not.toMatch(/répond|Classer|Sans suite/);
  });
  it("sans réponse : la suite proposée par Naya reste là", () => {
    const t = texte(fiche(personne("sans_reponse", { etape: "termine" }), {}, { suite: { type: "clore", raison: "sans_reponse" } }));
    expect(t).toContain("Classer sans suite");
    expect(t).toContain("Rajouter");
  });
  it("à trier : garder ou écarter", () => {
    const t = texte(visible(fiche(personne("trier", { raison: "Agence." }))));
    for (const m of ["Agence.", "Garder", "Écarter"]) expect(t).toContain(m);
  });
  it("message LinkedIn à envoyer soi-même : le texte et les gestes, sous les yeux", () => {
    const html = fiche(personne("linkedin"), { fil: [element({ canal: "linkedin", role: "premier_message", sujet: null, texte: "Bonjour, un mot.", action: { type: "linkedin_a_envoyer", outreachMessageId: 3 } })] });
    const t = texte(visible(html));
    for (const m of ["Bonjour, un mot.", "Copier", "Je l'ai envoyé"]) expect(t).toContain(m);
  });
  it("une réponse attend : répondre est le seul geste mis en avant", () => {
    const t = texte(fiche(personne("reponse"), { action: { type: "repondre", conversationId: 9 }, fil: [element({ type: "recu", texte: "Oui, avec plaisir", action: { type: "repondre", conversationId: 9 } })] }));
    expect(t).toContain("Répondre");
    expect(t).toContain("Oui, avec plaisir");
  });
  it("désinscrite ou cliente : rien à rajouter", () => {
    for (const m of ["desinscrit", "signe"] as const) expect(texte(fiche(personne(m, { etape: "termine" })))).not.toContain("Rajouter");
  });
  it("jamais deux boutons mis en avant", () => {
    const tous: MotifFil[] = ["profil", "recherche_email", "redaction", "reponse", "linkedin", "relire", "trier", "programme", "envoye", "invitation", "pause", "conversation", "ecarte", "jamais_joint", "sans_reponse", "signe", "desinscrit"];
    for (const m of tous) expect(principaux(fiche(personne(m), { fil: [element()] })), m).toBeLessThanOrEqual(1);
  });
  it("le fil : le message se lit à la demande ; refusé par la messagerie, c'est dit", () => {
    const html = fiche(personne("jamais_joint", { etape: "termine" }), { fil: [element({ type: "envoye", date: "2026-12-14T09:00:00Z", refuse: true })] });
    expect(visible(html)).not.toContain("Bonjour Alba");
    expect(html).toContain("Bonjour Alba");
    expect(texte(visible(html))).toContain("n'est pas arrivé");
  });
  it("un envoi dont on ne connaît plus l'étape garde un nom", () => {
    expect(texte(fiche(personne("envoye", { etape: "en_route" }), { fil: [element({ type: "envoye", role: null, date: "2026-12-14T09:00:00Z" })] }))).toMatch(/Message · /);
  });
  it("ses notes se relisent et se complètent : c'est là qu'arrive la raison de « Rajouter »", () => {
    const html = fiche(personne("relire"), {}, null, { ...LEAD, notes: "Croisée au salon" });
    expect(html).toMatch(/<textarea[^>]*>Croisée au salon<\/textarea>/);
    expect(texte(html)).toContain("Tes notes");
  });
  it("le reste est replié : langue, coordonnées, suppression", () => {
    const html = fiche(personne("envoye", { etape: "en_route" }));
    for (const m of ["Coordonnées", "Supprimer"]) { expect(texte(html)).toContain(m); expect(texte(visible(html))).not.toContain(m); }
    expect(texte(visible(html))).toContain("Mieux connaître cette personne");
  });
  it("hors campagne : la phrase du serveur", () => {
    expect(texte(fiche(null, { etat: { code: "hors_sequence", phrase: "Aucun message prévu." } }, null, { ...LEAD, prospectionCampaignId: null }))).toContain("Aucun message prévu.");
  });
  it("relecture ratée : la fiche reste affichée, avec de quoi réessayer", () => {
    const cache = cacheNeuf();
    rafraichissementRate(cache, ["/api/leads/7/suivi"], { etat: { code: "en_cours", phrase: "Deuxième message parti hier." }, fil: [], action: null });
    const html = rendre(createElement(FichePersonne, { lead: LEAD, onFermer: () => {} }), cache);
    expect(html).toContain("Deuxième message parti hier.");
    expect(html).toContain("Réessayer");
  });
});
