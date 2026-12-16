import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { cacheNeuf, rendre } from "@/test/rendu";
import type { LigneAccueil, SuiteAVenir, SuitesDuProspect, VueSuiteReponse } from "@shared/suites";
import { attendreAccueil, brouillonAPreparer, compterSuites, texteAvecBrouillon } from "./suites-logique";
import { SuitesProspect } from "./SuitesProspect";
import { CarteAccueil } from "./CarteAccueil";
import { BandeauSuites } from "./BandeauSuites";
import { CarteSuiteReponse } from "./CarteSuiteReponse";
import ConversationView from "../ConversationView";

const LIGNES: LigneAccueil[] = [
  { genre: "client", nom: "Maison Martin", contact: "Claire Martin" },
  { genre: "projet", nom: "Maison Martin" },
  { genre: "tache", cle: "bienvenue", jour: "2027-01-14" },
  { genre: "tache", cle: "lancement", jour: "2027-01-15" },
  { genre: "tache", cle: "acces", jour: "2027-01-18" },
];
const LEAD: any = { id: 7, name: "Claire Martin", company: "Maison Martin", stage: "in_discussion", email: "claire@exemple.test", linkedinUrl: "https://www.linkedin.com/in/claire" };
const fiche = (s: Partial<SuitesDuProspect> | null, lead = LEAD) => {
  const cache = cacheNeuf();
  if (s) cache.setQueryData(["/api/suites/leads/7"], { accueil: null, suite: null, tache: null, ...s });
  return rendre(createElement(SuitesProspect, { lead }), cache);
};
const bouton = (html: string, texte: string) => html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${texte}`))?.[0] ?? "";

describe("« Claire a signé »", () => {
  const accueil = { propositionId: 4, leadId: 7, nom: "Claire Martin", lignes: LIGNES };
  it("les cinq lignes, cochées, et les deux réponses possibles", () => {
    const html = fiche({ accueil });
    expect(html).toContain("Claire Martin a signé");
    expect(html).toContain("Client : Maison Martin (contact : Claire Martin)");
    expect(html).toContain("Projet : Maison Martin, avec le brief tiré de vos échanges");
    expect(html).toMatch(/jeudi 14 janvier( 2027)? : envoyer le mail de bienvenue/);
    expect(html).toMatch(/vendredi 15 janvier( 2027)? : caler l&#x27;appel de lancement/);
    expect(html).toMatch(/lundi 18 janvier( 2027)? : rassembler les accès et documents/);
    expect(html.match(/aria-checked="true"/g)).toHaveLength(5);
    expect(html).toContain("Valider");
    expect(html).toContain("Non merci");
  });
  it("tout décoché : « Valider » ne se clique plus", () => {
    const rendu = (cochees?: Set<number>) => bouton(rendre(createElement(CarteAccueil, { accueil, cocheesAuDepart: cochees })), "Valider");
    expect(rendu(new Set())).toContain("disabled");
    expect(rendu()).not.toMatch(/ disabled=""/);
  });
  it("une tâche sans jour travaillé reste lisible", () => {
    expect(fiche({ accueil: { ...accueil, lignes: [{ genre: "tache", cle: "bienvenue", jour: null }] } })).toContain("Envoyer le mail de bienvenue");
  });
});

describe("une séquence finie sans réponse", () => {
  it("autre canal : le jour, le canal, et les deux autres choix", () => {
    const html = fiche({ suite: { type: "autre_canal", canal: "linkedin", date: "2027-01-14" } });
    expect(html).toContain("jeudi 14 janvier");
    expect(html).toContain("sur LinkedIn");
    for (const b of ["Valider", "Laisser reposer", "Classer sans suite"]) expect(html).toContain(b);
  });
  it("reposer : la date se change ; clore : c'est dit, et c'est réversible", () => {
    const html = fiche({ suite: { type: "reposer", canal: "email", date: "2027-03-16" } });
    expect(html).toContain("mardi 16 mars");
    expect(html).toContain("Changer la date");
    const clore = fiche({ suite: { type: "clore", raison: "injoignable" } });
    expect(clore).toContain("coordonnées ne fonctionnent pas");
    const muet = fiche({ suite: { type: "clore", raison: "sans_reponse" } });
    expect(muet).toContain("Toujours pas de réponse");
    expect(muet).not.toContain("coordonnées");
    expect(clore).toContain("Sans suite");
    expect(clore).not.toContain("Changer la date");
  });
  it("le jour venu : le message à relire, et « je l'ai envoyé » ; avant : seulement la date", () => {
    const tache = { id: 30, type: "autre_canal" as const, canal: "linkedin" as const, date: "2027-01-14", prete: true, brouillon: { sujet: null, texte: "Bonjour Claire, un mot ici." } };
    const html = fiche({ tache });
    expect(html).toContain("Bonjour Claire, un mot ici.");
    expect(html).toContain("Je l&#x27;ai envoyé");
    expect(html).toContain("https://www.linkedin.com/in/claire");
    const avant = fiche({ tache: { ...tache, prete: false, brouillon: null } });
    expect(avant).toContain("jeudi 14 janvier");
    expect(avant).not.toContain("Je l&#x27;ai envoyé");
  });
  it("email : l'objet se relit aussi", () => {
    const html = fiche({ tache: { id: 30, type: "reposer", canal: "email", date: "2027-01-14", prete: true, brouillon: { sujet: "Votre site", texte: "Bonjour" } } });
    expect(html).toContain("Votre site");
    expect(html).toContain("mailto:claire%40exemple.test?subject=Votre%20site&amp;body=Bonjour");
  });
  it("rien à décider, ou hors du fil (rien de lu) : aucune carte", () => {
    expect(fiche({})).toBe("");
    expect(fiche(null)).toBe("");
  });
});

describe("toute une campagne d'un coup", () => {
  const s = (leadId: number, suite: SuiteAVenir["suite"]): SuiteAVenir => ({ leadId, nom: `Prospect ${leadId}`, entreprise: null, campagneId: 3, suite });
  const suites = [
    s(1, { type: "autre_canal", canal: "linkedin", date: "2027-01-14" }), s(2, { type: "autre_canal", canal: "linkedin", date: "2027-01-14" }),
    s(3, { type: "reposer", canal: "email", date: "2027-03-16" }), s(4, { type: "clore", raison: "sans_reponse" }),
  ];
  const bandeau = (l: SuiteAVenir[] | null) => {
    const cache = cacheNeuf();
    if (l) cache.setQueryData(["/api/suites?campagneId=3"], { suites: l });
    return rendre(createElement(BandeauSuites, { campagneId: 3, onOuvrir: () => {} }), cache);
  };
  it("compte par type", () => { expect(compterSuites(suites)).toEqual({ autre_canal: 2, reposer: 1, clore: 1 }); });
  it("le bandeau dit combien, et quoi", () => {
    const html = bandeau(suites);
    expect(html).toContain("4 prospects n&#x27;ont pas répondu");
    expect(html).toContain("2 à contacter autrement");
    expect(html).toContain("1 à laisser reposer");
    expect(html).toContain("1 à classer sans suite");
    expect(html).toContain("Tout valider");
    expect(html).toContain("Prospect 3");
    expect(bandeau([suites[0]])).not.toContain("à laisser reposer");
  });
  it("rien à décider ou hors du fil : pas de bandeau", () => { expect(bandeau([])).toBe(""); expect(bandeau(null)).toBe(""); });
});

describe("la suite d'une réponse", () => {
  const v = (x: Partial<VueSuiteReponse>): VueSuiteReponse => ({ messageId: 5, sens: "oui", choisi: false, faite: false, dateRetour: "2027-03-16", ...x });
  const carte = (x: Partial<VueSuiteReponse>, dateAilleurs = false) =>
    rendre(createElement(CarteSuiteReponse, { conversationId: 11, suite: v(x), nom: "Claire Martin", dateAilleurs }));
  it("oui, pas maintenant, non : trois cartes différentes, et toujours de quoi corriger", () => {
    const oui = carte({});
    expect(oui).toContain("Préparer la proposition");
    const plusTard = carte({ sens: "pas_maintenant" });
    expect(plusTard).toContain("mardi 16 mars");
    expect(plusTard).toContain("Changer la date");
    const non = carte({ sens: "non" });
    expect(non).toContain("Sans suite");
    for (const html of [oui, plusTard, non]) { expect(html).toContain("Non merci"); expect(html).toContain("Ce n&#x27;est pas ça"); }
  });
  it("ton incertain : trois choix, rien à valider", () => {
    const html = carte({ sens: "incertain" });
    for (const b of ["C&#x27;est oui", "Pas maintenant", "C&#x27;est non"]) expect(html).toContain(b);
    expect(html).not.toContain(">Valider<");
    expect(html).not.toContain("Ce n&#x27;est pas ça");
  });
  it("le prospect a donné sa date : la relance la porte déjà, la carte ne la redemande pas", () => {
    const html = carte({ sens: "pas_maintenant" }, true);
    expect(html).not.toContain("Changer la date");
    expect(html).not.toContain(">Valider<");
  });
  it("faite : la carte le dit, sans bouton", () => {
    expect(carte({ faite: true })).toContain("dans ton planning");
    expect(carte({ faite: true })).not.toContain("<button");
    expect(carte({ sens: "non", faite: true })).toContain("Sans suite");
    expect(carte({ sens: "pas_maintenant", faite: true })).toBe(""); // la relance datée, juste dessous, le dit déjà
  });
  it("dans la conversation : sous le message concerné, et seulement si le serveur en propose une", () => {
    const rendu = (suite: VueSuiteReponse | null) => {
      const cache = cacheNeuf();
      cache.setQueryData(["/api/reponses/11"], {
        conversation: { id: 11, channel: "email", statut: "a_traiter", nonLu: false, leadId: 7, projectId: 3 }, lead: LEAD, campagne: null, relancePrete: null, suite,
        messages: [{ id: "inbox-5", source: "boite", sens: "entrant", nature: "reponse", canal: "email", subject: null, body: "Avec plaisir.", sentAt: "2026-12-15T09:00:00Z" }],
      });
      return rendre(createElement(ConversationView, { id: 11, onRetour: () => {}, onFermee: () => {} }), cache);
    };
    expect(rendu(v({}))).toContain("Préparer la proposition");
    expect(rendu(null)).not.toContain("Préparer la proposition");
  });
});

describe("le brouillon d'une réponse", () => {
  const base = { statut: "a_traiter", suite: { messageId: 5, sens: "oui", choisi: false, faite: false, dateRetour: null } as VueSuiteReponse, relancePrete: false, repondu: false };
  it("se prépare seul quand le sens est clair et que rien d'autre n'attend", () => {
    expect(brouillonAPreparer(base)).toBe("oui");
    expect(brouillonAPreparer({ ...base, suite: { ...base.suite, sens: "incertain" } })).toBeNull();
    expect(brouillonAPreparer({ ...base, statut: "traitee" })).toBeNull();
    expect(brouillonAPreparer({ ...base, relancePrete: true })).toBeNull();
    expect(brouillonAPreparer({ ...base, suite: null })).toBeNull();
    expect(brouillonAPreparer({ ...base, repondu: true })).toBeNull();
  });
  it("suite validée, réponse pas encore envoyée : le message l'attend quand elle revient", () => {
    const faite = { ...base.suite, faite: true };
    expect(brouillonAPreparer({ ...base, suite: faite })).toBe("oui");
    // Valider un « non » range la conversation : le merci reste à portée.
    expect(brouillonAPreparer({ ...base, statut: "traitee", suite: { ...faite, sens: "non" } })).toBe("non");
    expect(brouillonAPreparer({ ...base, statut: "traitee", suite: faite })).toBeNull();
  });
  it("n'écrase jamais un texte commencé ; remplace le brouillon précédent s'il est intact", () => {
    expect(texteAvecBrouillon("", null, "Merci")).toBe("Merci");
    expect(texteAvecBrouillon("  ", null, "Merci")).toBe("Merci");
    expect(texteAvecBrouillon("J'écris", null, "Merci")).toBe("J'écris");
    expect(texteAvecBrouillon("Avec plaisir", "Avec plaisir", "Merci")).toBe("Merci");
    expect(texteAvecBrouillon("Avec plaisir !", "Avec plaisir", "Merci")).toBe("Avec plaisir !");
  });
});

describe("la proposition d'un client qui vient de signer", () => {
  it("se guette toutes les trois secondes, douze lectures au plus, pannes comprises", () => {
    expect(attendreAccueil({ signe: true, arrivee: false, lectures: 1 })).toBe(3000);
    expect(attendreAccueil({ signe: true, arrivee: false, lectures: 12 })).toBe(false);
    expect(attendreAccueil({ signe: true, arrivee: true, lectures: 1 })).toBe(false);
    expect(attendreAccueil({ signe: false, arrivee: false, lectures: 1 })).toBe(false);
  });
});
