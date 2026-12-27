// Les trois étapes de la pose, telles qu'elles s'affichent.
import { describe, expect, it, vi } from "vitest";
import type { Brouillon, Facon } from "@shared/strategie/types";
import type { ApercuPlan, VueStrategie } from "@shared/strategie/vue";
import { rendre } from "@/test/rendu";
import PoserBut from "./PoserBut";
import PoserFacon from "./PoserFacon";
import PoserPlan from "./PoserPlan";
import ResumePose from "./ResumePose";

const FACONS: Facon[] = [
  { titre: "Écrire à des marques", complement: "avec une offre facile à accepter", detail: "Tu as déjà deux preuves à montrer.", source: "methode", noeuds: [] },
  { titre: "Tourner des Reels", complement: "avec les vitrines du quartier", source: "naya", noeuds: null }, { titre: "Aller voir les boutiques", complement: "", source: "naya", noeuds: null },
];
const b = (o: Partial<Brouillon> = {}): Brouillon => ({
  etape: 1, goalId: 9, but: "Signer des marques", mesure: "clients", unite: "", depart: null, cible: 3, echeance: "2027-05-10", facons: FACONS, choix: 0, idee: "", heures: 5, plan: null, retirees: [], arret: { date: "2027-03-17", mesure: "clients", seuil: 1 }, attente: [30], ...o,
});
const VUE = {
  aujourdhui: "2027-01-22", statut: "brouillon", mesures: [{ mesure: "clients", unite: "", valeur: 2, parSemaine: null, conseillee: true }, { mesure: "abonnes:12", unite: "Instagram", nom: "@agence", valeur: 1240, parSemaine: 12, conseillee: false }, { mesure: "main", unite: "", valeur: null, parSemaine: null, conseillee: false }],
  attente: [{ id: 9, titre: "Signer des marques", actif: true, depuis: null, etapes: 3 }, { id: 30, titre: "Refaire le site", actif: true, depuis: null, etapes: 0 }, { id: 31, titre: "Lancer un podcast", actif: false, depuis: null, etapes: 0 }], autresPlans: [], passees: [],
} as unknown as VueStrategie;
const APERCU: ApercuPlan = {
  etapes: [
    { id: null, numero: 1, titre: "Préparer l'offre", du: "2027-01-22", au: "2027-02-04", statut: "a_venir", faites: 0, total: 2, taches: [{ id: null, titre: "Lister 30 marques", quand: { jour: "2027-01-26" }, faite: false, cle: "liste|etape" }, { id: null, titre: "Écrire l'offre", quand: { jour: "2027-02-02" }, faite: false, cle: "offre|etape" }] },
    { id: null, numero: 2, titre: "Écrire aux marques", du: "2027-02-05", au: "2027-05-10", statut: "a_venir", faites: 0, total: 2, taches: [{ id: null, titre: "Relancer (1/2)", quand: { semaine: "2027-02-08" }, faite: false, cle: "relances|2027-02-10" }, { id: null, titre: "Relancer (2/2)", quand: { semaine: "2027-02-15" }, faite: false, cle: "relances|2027-02-17" }] },
  ],
  taches: 4, minutes: 285, depasse: false, tropCourte: null, remplace: 3, outils: [{ noeud: "prospection-froid", nom: "Prospection à froid", n: 15, par: "semaine", unite: "contacts", etape: 2 }], retirees: [{ noeud: "presse", titre: "Contacter la presse" }],
};
const propre = (h: string) => h.replace(/&#x27;/g, "'").replace(/[\u00a0\u202f]/g, " ").replace(/<!-- -->/g, "");
const rien = vi.fn();
const sansCle = (h: string) => expect(h).not.toMatch(/strategies\.\w|NaN|undefined|\{\{/);

describe("étape 1 : le but", () => {
  const page = (o: Partial<Brouillon> = {}, probleme: any = null) => propre(rendre(<PoserBut b={b(o)} vue={VUE} probleme={probleme} changer={rien} changerObjectif={rien} suivant={rien} />));
  it("reprend l'objectif, montre ce que Naya regarde et le rythme qu'il faut", () => {
    const h = page();
    for (const x of ["Signer des marques", "Lancer un podcast", "Un autre but", "Des clients signés", "Conseillé", "1 240 aujourd'hui", "Il en faut environ 1 toutes les 5 semaines.", "Continuer"]) expect(h).toContain(x);
    sansCle(h);
  });
  it("« Autre chose » demande l'unité et le chiffre du jour", () => {
    expect(page({ mesure: "main", unite: "" })).toContain("Combien aujourd'hui ?");
    expect(page()).not.toContain("Combien aujourd'hui ?");
  });
  it("ce qui manque se dit à côté du champ", () => {
    const h = page({ cible: null }, "cible_manque");
    expect(h).toMatch(/role="alert"[^>]*>Écris un nombre plus grand que zéro\./);
    expect(h).toMatch(/id="poser-cible"[^>]*aria-invalid="true"/);
  });
  it("un projet sans objectif : pas de liste vide", () => {
    const h = propre(rendre(<PoserBut b={b({ goalId: null, but: "" })} vue={{ ...VUE, attente: [] }} probleme={null} changer={rien} changerObjectif={rien} suivant={rien} />));
    expect(h).not.toContain("<select"); sansCle(h);
  });
});

describe("étape 2 : la façon", () => {
  const page = (o: Partial<Brouillon> = {}, p: any = {}) => propre(rendre(<PoserFacon b={b({ etape: 2, ...o })} facons={FACONS} libres={3} attente={false} echec={null} probleme={null} reessayer={rien} changer={rien} retour={rien} suivant={rien} {...p} />));
  it("trois façons, une conseillée, une seule choisie, et le temps libre réel", () => {
    const h = page();
    for (const x of ["Écrire à des marques", "Tu as déjà deux preuves", "Tourner des Reels", "J'ai une autre idée", "Tes semaines ont environ 3 h libres", "C'est 2 h de plus que ce qui est libre", "Voir le plan"]) expect(h).toContain(x);
    expect(h.match(/Conseillé/g)).toHaveLength(1); expect(h.match(/checked=""/g)).toHaveLength(2); sansCle(h);
  });
  it("pendant que Naya cherche : c'est dit, et sa propre idée s'écrit déjà", () => {
    const h = page({ choix: "toi", idee: "Tourner" }, { facons: [], attente: true, libres: null });
    expect(h).toMatch(/role="status"[^>]*>[^<]*Naya cherche/); expect(h).toContain('value="Tourner"'); expect(h).not.toContain("h libres"); sansCle(h);
  });
  it("Naya n'a pas répondu : la raison, « Réessayer », et la porte reste ouverte", () => {
    const h = page({ choix: null }, { facons: [], echec: "indisponible" });
    expect(h).toContain("Naya n'a pas pu répondre"); expect(h).toContain("Réessayer"); expect(h).toContain("J'ai une autre idée");
  });
  it("le but a changé : la façon d'avant ne compte plus, le bouton attend les nouvelles", () => {
    const h = page({ faconsPour: "Un autre but|clients|" }, { facons: [], attente: true });
    expect(h).toMatch(/<button type="submit"[^>]*disabled=""/);
    expect(page()).not.toMatch(/<button type="submit"[^>]*disabled=""/);
  });
  it("un autre nombre d'heures garde son champ", () => { expect(page({ heures: 12 })).toMatch(/id="poser-heures"[^>]*value="12"/); });
});

describe("étape 3 : le plan", () => {
  const page = (o: Partial<Brouillon> = {}, p: any = {}) => propre(rendre(<PoserPlan b={b({ etape: 3, ...o })} vue={VUE} apercu={APERCU} attente={false} echec={null} probleme={null} enPose={false} reessayer={rien} changer={rien} retour={rien} poser={rien} {...p} />));
  it("dit combien, quand, ce que Naya prépare, ce qui est remplacé et ce qui attend", () => {
    const h = page({ retirees: ["presse"] });
    for (const x of ["4 tâches, du 22 janvier au 10 mai", "Préparer l'offre", "mardi, ", "mardi 2 février", "2 fois, jusqu'à la semaine du 15 février", "Prospection à froid : 15 contacts par semaine. Naya prépare, tu valides.", "Ce plan remplace les 3 étapes déjà en place pour ce but",
      "Contacter la presse", "Remettre", "Ton point d'arrêt", "Refaire le site", "Rien n'est encore dans ton planning", "Poser cette stratégie"]) expect(h).toContain(x === "mardi, " ? "mardi" : x);
    expect(h).toMatch(/aria-label="Retirer du plan : Lister 30 marques"/); sansCle(h);
  });
  it("ce qui attend : seulement les objectifs actifs, jamais celui de la stratégie", () => {
    const h = page(); expect(h).not.toContain("Lancer un podcast");
    expect(h.match(/type="checkbox"/g)).toHaveLength(1);
  });
  it("un nombre laissé vide : pas de point d'arrêt, et le champ reste ouvert", () => { expect(page({ arret: { date: "2027-03-17", mesure: "clients", seuil: 0 } })).toMatch(/id="poser-arret-seuil"[^>]*value=""/); });
  it("une tâche retirée disparaît tout de suite", () => { expect(page({ retirees: ["liste"] })).not.toContain("Lister 30 marques"); });
  it("date trop courte : la première possible, en un clic", () => { expect(page({}, { apercu: { ...APERCU, tropCourte: "2027-06-04" } })).toContain("Repousser au 4 juin"); });
  it("date trop courte : le bouton du bas repousse la date, il ne reste jamais sans effet", () => {
    const h = page({}, { apercu: { ...APERCU, tropCourte: "2027-06-04" } });
    expect(h).not.toContain("Poser cette stratégie");
    expect(h.match(/Repousser au 4 juin/g)).toHaveLength(2);
    expect(h.match(/Ce plan ne tient pas avant le 10 mai/g)).toHaveLength(2);
  });
  it("aucun point d'arrêt : les deux champs restent ouverts", () => { expect(page({ arret: null })).not.toMatch(/id="poser-arret-(date|seuil)"[^>]*disabled/); });
  it("trop de travail pour les heures choisies : c'est dit", () => { expect(page({}, { apercu: { ...APERCU, depasse: true, minutes: 390 } })).toContain("6 h 30 par semaine"); });
  it("en préparation, ou en échec : jamais une page vide", () => {
    expect(page({}, { apercu: null, attente: true })).toContain("Naya écrit ton plan");
    const h = page({}, { apercu: null, echec: "ia_bloquee" }); expect(h).toContain("Le budget d'IA du mois est atteint"); expect(h).toContain("Retour"); expect(h).not.toContain("Poser cette stratégie");
  });
});

it("le résumé a un titre, et la phrase", () => { expect(propre(rendre(<ResumePose b={b()} aujourdhui="2027-01-22" />))).toContain("Atteindre 3 clients avant le 10 mai."); });
