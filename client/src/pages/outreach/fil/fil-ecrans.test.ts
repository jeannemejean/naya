// Les écrans du fil, rendus avec des données fictives : ce qu'on y lit, et ce qu'on peut y faire.
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { cacheNeuf, premiereLectureRatee, rafraichissementRate, rendre } from "@/test/rendu";
import type { ComptesFil, PersonneARelire, PersonneFil, VueFil } from "@shared/fil-prospection";
import CampagneDuFil from "./CampagneDuFil";
import ListeCampagnes from "./ListeCampagnes";
import { FormulaireRajouter } from "./Rajouter";
import Relire, { Decision } from "./Relire";
import { aAccepter, texteModifie } from "./relire-logique";
import { ListeAProgrammer } from "./ToutProgrammer";
import Trier from "./Trier";
import { cleFil, cleRelire } from "./useFil";

const CAMPAGNE = { id: 15, name: "Marques de Londres", status: "active", projectId: 4 };
const personne = (id: number, o: Partial<PersonneFil> = {}): PersonneFil => ({
  id, nom: `Personne ${id}`, poste: "Founder", entreprise: "Maison Test", campagneId: 15, etape: "a_toi", motif: "relire", canal: null, le: null,
  email: null, emailCherche: true, linkedin: true, valide: false, raison: null, avis: null, ...o,
});
const comptes = (personnes: PersonneFil[]): ComptesFil => {
  const c: ComptesFil = { prepare: 0, a_toi: 0, en_route: 0, termine: 0, reponse: 0, linkedin: 0, relire: 0, trier: 0 };
  for (const p of personnes) { c[p.etape]++; if (p.etape === "a_toi") (c as any)[p.motif]++; }
  return c;
};
const DEPART = { parJour: 5, creneaux: ["2027-01-04T08:00:00Z", "2027-01-04T08:30:00Z"] };
const vue = (personnes: PersonneFil[]): VueFil => ({ comptes: personnes.length ? { 15: comptes(personnes) } : {}, personnes, depart: DEPART });
const campagne = (personnes: PersonneFil[], recherche = "", c: any = CAMPAGNE) => {
  const cache = cacheNeuf();
  cache.setQueryData(["/api/prospection/campaigns"], [c]);
  cache.setQueryData([cleFil(15)], vue(personnes));
  cache.setQueryData(["/api/leads"], []);
  return rendre(createElement(CampagneDuFil, { id: 15 }), cache, `/outreach/campaigns/15${recherche}`);
};
const texte = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const bouton = (html: string, mot: string) => (html.match(/<button[^>]*>(?:(?!<\/button>).)*<\/button>/g) ?? []).find((b) => texte(b).includes(mot)) ?? "";

describe("la campagne : un seul fil", () => {
  const TOUTES = [
    personne(1, { email: "un@test.co" }), personne(2), personne(3), personne(4),
    personne(5, { motif: "trier", avis: "garder" }), personne(6, { etape: "prepare", motif: "recherche_email" }),
    personne(7, { etape: "en_route", motif: "programme", canal: "email", le: "2030-01-07T08:00:00Z" }), personne(8, { etape: "termine", motif: "sans_reponse", le: "2026-12-14T08:00:00Z" }),
  ];
  it("quatre étapes et leur nombre, ouvertes sur « À toi »", () => {
    const html = campagne(TOUTES);
    for (const m of ["1 Naya prépare", "5 À toi", "1 En route", "1 Terminé"]) expect(texte(html)).toContain(m);
    expect(html.match(/role="tab"/g)).toHaveLength(4);
    expect(html.match(/<button[^>]*aria-selected="true"[^>]*>/)?.[0]).toContain("a_toi");
    expect(texte(html)).toContain("Naya a besoin de toi pour 5 personnes.");
  });
  it("à relire : trois personnes, LinkedIn et l'adresse, puis le reste à la demande", () => {
    const t = texte(campagne(TOUTES));
    expect(t).toContain("4 personnes : messages à relire");
    expect(t).toContain("LinkedIn · un@test.co");
    expect(t).toContain("LinkedIn · adresse e-mail introuvable");
    expect(t).toContain("5 personnes par jour, à partir de lundi 4 janvier.");
    expect(t).not.toContain("Personne 4");
    expect(t).toContain("Voir 1 autre personne");
  });
  it("un seul bouton principal : relire d'abord, trier ensuite", () => {
    const html = campagne(TOUTES);
    expect(bouton(html, "Relire")).toContain("bg-primary");
    expect(bouton(html, "Voir le tri proposé")).not.toContain("bg-primary");
    expect(bouton(campagne([personne(5, { motif: "trier" })]), "Voir le tri proposé")).toContain("bg-primary");
  });
  it("rien n'attend : c'est dit, avec le prochain départ", () => {
    const t = texte(campagne([personne(7, { etape: "en_route", motif: "programme", canal: "email", le: "2030-01-07T08:00:00Z" })]));
    expect(t).toContain("Rien à faire ici. Naya s'en occupe.");
    expect(t).toContain("Tout est fait de ton côté.");
    expect(t).toContain("Prochain départ : lundi 7 janvier 2030.");
  });
  it("Terminé : on peut rajouter quelqu'un, sauf si la personne est désinscrite ou cliente", () => {
    const html = campagne([personne(8, { etape: "termine", motif: "sans_reponse" }), personne(9, { etape: "termine", motif: "desinscrit" }), personne(10, { etape: "termine", motif: "signe" })], "?onglet=prospects&filtre=termines");
    expect(html.match(/>Rajouter</g)).toHaveLength(1);
  });
  it("les anciens mots ont disparu", () => {
    for (const r of ["", "?etape=prepare", "?etape=en_route", "?etape=termine"]) expect(texte(campagne(TOUTES, r))).not.toMatch(/salve|valider|en préparation|séquence/i);
  });
  it("en pause : c'est dit, et le geste est à côté", () => {
    const html = campagne(TOUTES, "", { ...CAMPAGNE, status: "paused" });
    expect(texte(html)).toContain("La campagne est en pause : aucun message ne part.");
    expect(bouton(html, "Reprendre la campagne")).toBeTruthy();
  });
  it("les marques d'un salon : elles seules, et de quoi revenir à tout", () => {
    const t = texte(campagne(TOUTES, "?onglet=prospects&ids=2,8"));
    expect(t).toContain("2 personnes demandées");
    expect(t).toContain("Personne 8");
    expect(t).not.toContain("Personne 3");
    expect(t).toContain("Voir toute la campagne");
  });
  it("une première lecture ratée se dit et se relance ; un rafraîchissement raté garde la liste", () => {
    const cache = cacheNeuf();
    cache.setQueryData(["/api/prospection/campaigns"], [CAMPAGNE]);
    premiereLectureRatee(cache, [cleFil(15)]);
    // Comme à l'écran une fois l'échec reçu : le rendu de test, lui, croirait à une relance.
    cache.setDefaultOptions({ queries: { ...cache.getDefaultOptions().queries, retryOnMount: false } });
    const rate = rendre(createElement(CampagneDuFil, { id: 15 }), cache, "/outreach/campaigns/15");
    expect(texte(rate)).toContain("Je n'arrive pas à lire cette campagne.");
    expect(bouton(rate, "Réessayer")).toBeTruthy();
    rafraichissementRate(cache, [cleFil(15)], vue(TOUTES));
    expect(texte(rendre(createElement(CampagneDuFil, { id: 15 }), cache, "/outreach/campaigns/15"))).toContain("Personne 1");
  });
  it("une campagne supprimée : retour à la prospection", () => {
    const cache = cacheNeuf();
    cache.setQueryData(["/api/prospection/campaigns"], []);
    expect(texte(rendre(createElement(CampagneDuFil, { id: 15 }), cache, "/outreach/campaigns/15"))).toContain("Cette campagne n'existe plus.");
  });
});

describe("relire, une personne à la fois", () => {
  const message = (o: any = {}) => ({ stepId: 51, canal: "email", invitation: false, sujet: "Bath", texte: "Hello, the fair opens on 16 January.", ecrit: true, apresJours: null, condition: null, defauts: [], correction: null, ...o });
  const a = (id: number, o: Partial<PersonneARelire> = {}): PersonneARelire => ({
    id, nom: `Personne ${id}`, poste: "Founder", entreprise: "Maison Test", email: "un@test.co", emailCherche: true, linkedin: true, reprise: false,
    pourquoi: "Ouvre une boutique à Bath.", valide: false, raison: null, messages: [message()], ...o,
  });
  const relire = (personnes: PersonneARelire[], personneId: number | null = null, c: any = CAMPAGNE) => {
    const cache = cacheNeuf();
    cache.setQueryData([cleRelire(15)], { personnes, depart: DEPART });
    return rendre(createElement(Relire, { campagne: c, personneId }), cache, "/outreach/campaigns/15?vue=relire");
  };
  it("qui, pourquoi, ce qui part et quand", () => {
    const t = texte(relire([a(1), a(2)]));
    for (const m of ["1 sur 2", "Personne 1", "LinkedIn · un@test.co", "Pourquoi lui écrire : Ouvre une boutique à Bath.", "E-mail · lundi 4 janvier", "Son e-mail part lundi 4 janvier. Tu peux l'arrêter jusque-là."]) expect(t).toContain(m);
    expect(t).not.toContain("Personne 2");
  });
  it("trois gestes, un seul principal", () => {
    const html = relire([a(1), a(2)]);
    expect(bouton(html, "Programmer l'envoi")).toContain("bg-primary");
    for (const b of ["Écarter", "Plus tard"]) expect(bouton(html, b)).not.toContain("bg-primary");
    expect(bouton(relire([a(1)]), "Plus tard")).toBe("");
  });
  it("les messages suivants disent leur délai et leur condition", () => {
    const t = texte(relire([a(1, { messages: [message(), message({ stepId: 52, canal: "linkedin", invitation: true, sujet: null, apresJours: 1 }), message({ stepId: 53, canal: "linkedin", sujet: null, apresJours: 3, condition: "si_acceptee", ecrit: false, texte: "" })] })]));
    expect(t).toContain("Invitation LinkedIn · le lendemain");
    expect(t).toContain("Message LinkedIn · 3 jours après, si l'invitation est acceptée");
    expect(t).toContain("Naya l'écrira juste avant l'envoi.");
  });
  it("la date mise par Naya est montrée, et se défait", () => {
    const html = relire([a(1, { messages: [message({ correction: { avant: "in three weeks", apres: "on 16 January" } })] })]);
    expect(html).toMatch(/<mark[^>]*>on 16 January<\/mark>/);
    expect(texte(html)).toContain("Naya a remplacé « in three weeks », qui sera faux le jour de l'envoi.");
    expect(bouton(html, "Remettre")).toBeTruthy();
  });
  it("sans adresse : tout passe par LinkedIn, et on peut la donner", () => {
    const html = relire([a(1, { email: null, messages: [message({ canal: "linkedin", invitation: true, sujet: null })] })]);
    expect(texte(html)).toContain("Naya a cherché son adresse e-mail sans la trouver : tout passe par LinkedIn.");
    expect(bouton(html, "Je l'ai")).toBeTruthy();
    expect(texte(html)).toContain("Son invitation LinkedIn part lundi 4 janvier.");
  });
  it("ce qui bloque se voit avant le clic", () => {
    const html = relire([a(1, { messages: [message({ defauts: [{ code: "objet", raison: "Objet trop long." }] })] })]);
    expect(texte(html)).toContain("Objet trop long.");
    expect(bouton(html, "Programmer quand même")).toBeTruthy();
  });
  it("aucun message ne peut l'atteindre : on ne propose pas de programmer", () => {
    const html = relire([a(1, { email: null, linkedin: false, messages: [] })]);
    expect(texte(html)).toContain("Aucun message ne peut l'atteindre");
    expect(bouton(html, "Programmer")).toBe("");
  });
  it("ouverte sur la personne demandée par sa fiche", () => {
    expect(texte(relire([a(1), a(2)], 2))).toContain("Personne 2");
  });
  it("campagne en pause : on reprend avant de programmer", () => {
    const html = relire([a(1)], null, { ...CAMPAGNE, status: "paused" });
    expect(bouton(html, "Reprendre la campagne")).toContain("bg-primary");
    expect(bouton(html, "Programmer l'envoi")).toBe("");
  });
  it("un texte en cours de modification se garde ou s'annule d'abord : sinon c'est l'ancien qui partirait", () => {
    const barre = (modifie: boolean) => {
      const geste = () => {};
      return rendre(createElement(Decision, { phrase: "Son e-mail part lundi.", modifie, occupe: false, onEcarter: geste, onPlusTard: geste, children: createElement("button", { type: "button", disabled: modifie }, "Programmer l'envoi") }), cacheNeuf());
    };
    for (const b of ["Écarter", "Plus tard"]) { expect(bouton(barre(true), b)).toContain("disabled"); expect(bouton(barre(false), b)).not.toContain("disabled=\"\""); }
    expect(texte(barre(true))).toContain("Garde ou annule ta modification d'abord.");
    expect(texte(barre(true))).not.toContain("part lundi");
    expect(texte(barre(false))).toContain("Son e-mail part lundi.");
    const m = message();
    expect(texteModifie(m, { texte: m.texte, sujet: "Bath" })).toBe(false);
    expect(texteModifie(m, { texte: `${m.texte} See you.`, sujet: "Bath" })).toBe(true);
    expect(texteModifie(m, { texte: m.texte, sujet: "Bristol" })).toBe(true);
    expect(texteModifie(message({ canal: "linkedin", sujet: null }), { texte: m.texte, sujet: "" })).toBe(false);
  });
  it("« quand même » n'accepte que ce qu'elle a lu, un refus après l'autre", () => {
    const defaut = [{ code: "objet", raison: "Objet trop long." }];
    expect(aAccepter(a(1), null, [])).toEqual([]);
    expect(aAccepter(a(1, { messages: [message({ defauts: defaut })] }), null, [])).toEqual(["a_revoir"]);
    expect(aAccepter(a(1), { raison: "collegue_a_repondu" }, ["a_revoir"])).toEqual(["a_revoir", "collegue_a_repondu"]);
    expect(aAccepter(a(1), { raison: "desinscrit" }, [])).toEqual([]);
  });
  it("aucun message prévu dans la campagne : on le dit, avec le chemin pour les écrire", () => {
    const cache = cacheNeuf();
    cache.setQueryData([cleRelire(15)], { personnes: [a(1, { messages: [] })], depart: { parJour: 5, creneaux: DEPART.creneaux, sansSequence: true } });
    const html = rendre(createElement(Relire, { campagne: CAMPAGNE, personneId: null }), cache, "/outreach/campaigns/15?vue=relire");
    expect(texte(html)).toContain("Cette campagne n'a pas encore de messages prévus.");
    expect(texte(html)).not.toContain("il manque une adresse");
    expect(html).toContain("/outreach/campaigns/15?onglet=sequence");
    expect(bouton(html, "Programmer")).toBe("");
  });
  it("rajoutée alors que son invitation est déjà partie : aucune date promise", () => {
    const t = texte(relire([a(1, { messages: [message({ canal: "linkedin", sujet: null, condition: "si_acceptee" })] })]));
    expect(t).toContain("Message LinkedIn · si l'invitation est acceptée");
    expect(t).toContain("La suite dépend de son invitation LinkedIn, déjà partie.");
    expect(t).not.toContain("lundi 4 janvier");
  });
  it("déjà dans ses relations : « message », pas « invitation »", () => {
    expect(texte(relire([a(1, { messages: [message({ canal: "linkedin", sujet: null })] })]))).toContain("Son message LinkedIn part lundi 4 janvier.");
  });
  it("plus rien à relire", () => {
    expect(texte(relire([]))).toContain("Il n'y a plus de message à relire dans cette campagne.");
  });
});

describe("tout programmer", () => {
  const p = (id: number, o: any = {}): PersonneARelire => ({
    id, nom: `Personne ${id}`, poste: null, entreprise: null, email: "un@test.co", emailCherche: true, linkedin: true, reprise: false, pourquoi: null, valide: false, raison: null,
    messages: [{ stepId: 51, canal: "email", invitation: false, sujet: "Bath", texte: "Hello", ecrit: true, apresJours: null, condition: null, defauts: [], correction: null, ...o }],
  });
  const liste = (personnes: PersonneARelire[], depart: any = DEPART) => texte(rendre(createElement(ListeAProgrammer, { personnes, depart }), cacheNeuf()));
  it("qui, par quel canal, quel jour ; sans date quand la suite dépend d'une invitation", () => {
    const t = liste([p(1), p(2, { canal: "linkedin", condition: "si_acceptee" })]);
    expect(t).toContain("Personne 1 E-mail · lundi 4 janvier");
    expect(t).toContain("Personne 2 Message LinkedIn · selon la réponse à son invitation");
  });
});

describe("rajouter quelqu'un", () => {
  const rajouter = (o: any) => rendre(createElement(FormulaireRajouter, { personne: { id: 1, nom: "Alba", linkedin: true, email: null, ...o }, avecAdresse: true, onFermer: () => {} }), cacheNeuf());
  it("jamais jointe : l'adresse se demande toujours, facultative s'il reste LinkedIn ou une autre adresse", () => {
    expect(texte(rajouter({}))).toContain("Son adresse e-mail (facultatif)");
    expect(texte(rajouter({ linkedin: false, email: "a@b.co" }))).toContain("Son adresse e-mail (facultatif)");
    expect(texte(rajouter({ linkedin: false }))).not.toContain("Son adresse e-mail (facultatif)");
  });
});

describe("trier en une fois", () => {
  const trier = (personnes: PersonneFil[]) => {
    const cache = cacheNeuf();
    cache.setQueryData([cleFil(15)], vue(personnes));
    return rendre(createElement(Trier, { campagne: CAMPAGNE }), cache, "/outreach/campaigns/15?vue=trier");
  };
  it("lecture ratée : on le dit, avec « Réessayer », au lieu d'attendre sans fin", () => {
    const cache = cacheNeuf();
    premiereLectureRatee(cache, [cleFil(15)]);
    cache.setDefaultOptions({ queries: { ...cache.getDefaultOptions().queries, retryOnMount: false } });
    const html = rendre(createElement(Trier, { campagne: CAMPAGNE }), cache, "/outreach/campaigns/15?vue=trier");
    expect(texte(html)).toContain("Je n'arrive pas à lire cette campagne.");
    expect(bouton(html, "Réessayer")).toBeTruthy();
  });
  it("deux groupes selon l'avis de Naya, un seul bouton pour valider", () => {
    const html = trier([personne(1, { motif: "trier", avis: "garder" }), personne(2, { motif: "trier", avis: "ecarter", raison: "Agence, pas une marque." }), personne(3, { motif: "trier", avis: "ecarter" }), personne(4)]);
    const t = texte(html);
    expect(t).toContain("3 personnes à trier");
    expect(t).toContain("Je garderais cette personne");
    expect(t).toContain("J'écarterais ces 2 personnes");
    expect(t).toContain("Agence, pas une marque.");
    expect(t).toContain("1 à garder, 2 à écarter.");
    expect(t).not.toContain("Personne 4");
    expect(bouton(html, "Valider ce tri")).toContain("bg-primary");
  });
  it("plus personne à trier", () => {
    expect(texte(trier([personne(4)]))).toContain("Plus personne à trier.");
  });
});

describe("l'accueil : les campagnes qui ont besoin d'elle d'abord", () => {
  const accueil = (campagnes: any[], parCampagne: Record<number, ComptesFil>) => {
    const cache = cacheNeuf();
    cache.setQueryData(["/api/prospection/campaigns"], campagnes);
    cache.setQueryData([cleFil()], { comptes: parCampagne, personnes: [] });
    cache.setQueryData(["/api/leads"], []);
    return rendre(createElement(ListeCampagnes), cache, "/outreach");
  };
  const zero = comptes([]);
  it("ce qui attend, puis ce qui avance tout seul", () => {
    const t = texte(accueil([{ id: 9, name: "Calme", status: "active" }, CAMPAGNE], { 9: { ...zero, en_route: 3 }, 15: { ...zero, a_toi: 19, relire: 14, trier: 5, prepare: 7 } }));
    expect(t).toContain("1 campagne a besoin de toi.");
    expect(t.indexOf("Marques de Londres")).toBeLessThan(t.indexOf("Calme"));
    expect(t).toContain("14 à relire, 5 à trier");
    expect(t).toContain("Naya en prépare 7");
    expect(t).toContain("Rien à faire pour l'instant");
  });
  it("une campagne en pause le dit", () => {
    expect(texte(accueil([{ ...CAMPAGNE, status: "paused" }], {}))).toContain("En pause");
  });
  it("aucune campagne : de quoi commencer", () => {
    expect(texte(accueil([], {}))).toContain("Crée ta première campagne");
  });
});
