// La page d'un salon : ce qu'elle montre à chaque moment, sans mot interne ni reproche.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { VueSalon } from "@shared/salons";
import { cacheNeuf, rendre } from "@/test/rendu";
import { ChoixJours, joursAEnvoyer, joursProposes } from "./ChoixJours";
import { filtrer } from "./Rencontres";
import { lienPost, parCampagne, salonDe } from "./api";
import { etatPostSalon, FicheSalon } from "./SalonPage";

beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-01-10T10:00:00Z")); });
afterAll(() => { vi.useRealTimers(); });

const base: VueSalon = {
  id: 1, nom: "Who's Next", genre: "salon", lieu: "Porte de Versailles", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], statut: "propose", moment: "a_valider", notes: "",
  campagnes: [{ id: 11, nom: "Salons de janvier", extrait: "je serai à Who's Next le samedi 16" }], signal: null, changement: null,
  suite: { lignes: [
    { cle: "annonce-15", genre: "post", role: "annonce", projetId: 15, projet: "Agence JMD", reseau: "linkedin", format: "text", jour: "2027-01-12", heure: "08:30", titre: "Je serai à Who's Next", idee: "Dire pourquoi j'y vais", langue: null, contentId: null, repris: false, remplace: { id: 289, titre: "Un autre sujet", vers: "2027-01-19" } },
    { cle: "jour-1", genre: "jour", jour: "2027-01-16", visite: null },
    { cle: "apres-15", genre: "post", role: "apres", projetId: 15, projet: "Agence JMD", reseau: "instagram", format: "carousel", jour: "2027-01-21", heure: "19:00", titre: "Ce que j'ai vu", idee: "", langue: null, contentId: 290, repris: true, remplace: null },
    { cle: "messages", genre: "messages", jour: "2027-01-18", tacheId: 1347, repris: true, titre: "Envoyer l'idée développée" },
  ] },
  prospection: { prevenues: [{ leadId: 7, campagneId: 11, nom: "Maison Léa", le: "2027-01-06", avant: true }], enAttente: 2, retenus: [], aValider: [] },
  rencontres: [
    { id: null, leadId: 7, campagneId: 11, nom: "Maison Léa", personne: "Léa Martin", vue: false, notes: "", photos: [], prevenue: true, message: null, canal: null, envoyeLe: null, desinscrit: false },
    { id: 2, leadId: null, campagneId: null, nom: "Petite Main", personne: null, vue: true, notes: "Cherche un photographe", photos: [{ id: 3, url: "https://x/3.jpg" }], prevenue: false, message: null, canal: null, envoyeLe: null, desinscrit: false },
  ],
  photos: [], posts: [{ id: 290, role: "apres", titre: "Ce que j'ai vu", reseau: "instagram", projet: "Agence JMD", jour: "2027-01-21", heure: "19:00", etat: "a_rediger" }], aEcrire: 0, enTrain: false, tacheRestante: null,
};
const page = (o: Partial<VueSalon> = {}) => rendre(<FicheSalon salon={{ ...base, ...o }} onRelire={() => {}} />, cacheNeuf()).replace(/&#x27;/g, "'").replace(/[\u00a0\u202f]/g, " ");
const propre = (h: string) => { expect(h).not.toMatch(/salons\.\w|undefined|NaN|\{\{/); expect(h.replace(/<[^>]*>/g, " ")).not.toMatch(/\b(jalon|phase|levier|pipeline|KPI|générer)\b/i); return h; };
const forts = (h: string) => (h.match(/<button[^>]*bg-primary text-primary-foreground/g) ?? []).length;

describe("avant l'accord", () => {
  it("tout est coché, une seule action principale, la phrase qui le prouve est là", () => {
    const h = propre(page());
    for (const x of ["Samedi 16 janvier · Porte de Versailles", "je serai à Who's Next le samedi 16", "Avant", "Le jour même", "Après", "Bloquer ta journée", "mardi 12 janvier à 8 h 30", "Déjà prévu", "« Un autre sujet », pas encore écrit, qui passe au mardi 19 janvier", "Valider la suite", "Rien ne part et rien ne se publie sans toi.", "Changer le jour", "Je n'y vais pas"]) expect(h).toContain(x);
    expect((h.match(/type="checkbox"[^>]*checked=""/g) ?? []).length).toBe(4);
    expect(forts(h)).toBe(1);
  });
  it("une visite déjà posée se lit, sans case", () => {
    const h = propre(page({ suite: { lignes: [{ cle: "j", genre: "jour", jour: "2027-01-15", visite: { id: 1, titre: "Visite Maison&Objet", heure: "14:00" } }] } }));
    expect(h).toContain("Déjà dans ton Planning : Visite Maison&amp;Objet");
    expect(h).toContain("Vendredi 15 janvier à 14 h");
    expect(h).not.toContain('type="checkbox"');
  });
  it("un post commun avec le salon de la veille se lit, sans case, et dit qu'il parlera des deux", () => {
    const l = base.suite!.lignes[0] as any;
    const h = propre(page({ suite: { lignes: [{ ...l, cle: "avec-440", titre: "Je serai à Maison&Objet", jour: "2027-01-14", contentId: 440, repris: true, remplace: null, avec: { salon: "Maison&Objet", aEcrire: true } }] } }));
    expect(h).toContain("Déjà prévu avec Maison&amp;Objet : Je serai à Maison&amp;Objet");
    expect(h).toContain("LinkedIn · Agence JMD · jeudi 14 janvier à 8 h 30");
    expect(h).toContain("Il parlera aussi de Who's Next.");
    expect(h).not.toContain('type="checkbox"');
    expect(propre(page({ suite: { lignes: [{ ...l, contentId: 440, repris: true, avec: { salon: "Maison&Objet", aEcrire: false } }] } }))).not.toContain("Il parlera aussi");
  });
  it("pas encore préparée : une phrase, jamais un écran vide", () => {
    expect(propre(page({ suite: null, enTrain: true }))).toContain("Naya prépare la suite : une minute environ");
  });
  it("jour inconnu : les jours du salon à cocher, rien d'autre à décider", () => {
    const h = propre(page({ moment: "a_dater", jours: [], suite: null }));
    expect(h).toContain("Du samedi 16 au lundi 18 janvier");
    for (const x of ["Quel jour y seras-tu ?", "Samedi 16 janvier", "Dimanche 17 janvier", "Lundi 18 janvier"]) expect(h).toContain(x);
    expect(h).not.toContain("Changer le jour");
  });
});

describe("une fois en place", () => {
  it("avant le jour : les posts, qui sait qu'elle vient, et ce qu'elle fera sur place", () => {
    const h = propre(page({ statut: "suivi", moment: "avant" }));
    for (const x of ["1 marque sait que tu viens.", "2 messages prêts l'annoncent", "Instagram · Agence JMD · jeudi 21 janvier à 19 h", "Naya l'écrit à l'ouverture", "Je n'y vais plus"]) expect(h).toContain(x);
    expect(h).toContain('href="/atelier?semaine=2027-01-18&amp;post=290"');
  });
  it("un post commun dit avec quel autre salon", () => {
    expect(propre(page({ statut: "suivi", moment: "avant", posts: [{ ...base.posts[0], avec: "Maison&Objet" }] }))).toContain("jeudi 21 janvier à 19 h · avec Maison&amp;Objet");
  });
  it("jour changé : les messages retenus, les marques qui ont l'ancien jour", () => {
    const h = propre(page({ statut: "suivi", moment: "avant", jours: ["2027-01-17"], changement: { genre: "jour", le: "x", anciens: ["2027-01-16"] }, prospection: { ...base.prospection, retenus: [{ leadId: 8, campagneId: 11 }, { leadId: 9, campagneId: 11 }] } }));
    for (const x of ["2 messages prêts annoncent encore samedi 16 janvier", "1 marque a reçu l'ancien jour (samedi 16 janvier)", "Maison Léa", "/outreach/campaigns/11?onglet=prospects&amp;ids=8,9"]) expect(h).toContain(x);
  });
  it("sa campagne dit un autre jour : deux réponses, une principale", () => {
    const h = propre(page({ statut: "suivi", moment: "avant", signal: { jours: ["2027-01-17"], campagneId: 11, campagne: "Salons de janvier" } }));
    expect(h).toContain("J'y vais dimanche 17 janvier");
    expect(h).toContain("Garder samedi 16 janvier");
    expect(forts(h)).toBe(1);
  });
  it("sur place : cocher, noter, dicter, photographier ; la note ne s'ouvre que pour une marque vue", () => {
    const h = propre(page({ statut: "suivi", moment: "jour" }));
    for (const x of ["Qui as-tu vu ?", "1 marque vue", "Maison Léa", "Léa Martin", "Croisée sur place", "Cherche un photographe", "Ta note sur Petite Main", "Ajouter une photo", "Ce que tu retiens du salon"]) expect(h).toContain(x);
    expect(h).not.toContain("Ta note sur Maison Léa");
  });
  it("le jour a changé : la carte du bas ne répète pas ce que dit celle du haut", () => {
    const change = { statut: "suivi" as const, moment: "avant" as const, jours: ["2027-01-17"], changement: { genre: "jour" as const, le: "x", anciens: ["2027-01-16"] } };
    const avec = (o: Partial<VueSalon["prospection"]>) => page({ ...change, prospection: { ...base.prospection, ...o } });
    const tout = avec({ enAttente: 2, retenus: [{ leadId: 8, campagneId: 11 }, { leadId: 9, campagneId: 11 }] });
    for (const x of ["sait que tu viens", "ne sait encore", "l'annoncent, pas encore"]) expect(tout).not.toContain(x);
    const mele = avec({ enAttente: 3, retenus: [{ leadId: 8, campagneId: 11 }], prevenues: [...base.prospection.prevenues, { ...base.prospection.prevenues[0], leadId: 12, avant: false }] });
    expect(mele).toContain("1 marque sait que tu viens. 2 messages prêts l'annoncent, pas encore envoyés.");
  });
  it("annulé : les posts et la tâche qu'elle avait prévus sont nommés, avec leur lien", () => {
    const o = { statut: "annule" as const, moment: "annule" as const, changement: { genre: "annulation" as const, le: "x", anciens: ["2027-01-16"] } };
    const h = propre(page({ ...o, tacheRestante: { titre: "Envoyer l'idée développée", jour: "2027-01-18" } }));
    for (const x of ["Ces posts sont encore prévus", "post=290", "Ta tâche « Envoyer l'idée développée » reste au lundi 18 janvier."]) expect(h).toContain(x);
    expect(page({ ...o, posts: [] })).not.toMatch(/encore prévus|Ta tâche/);
  });
  it("des messages prêts attendent sa validation : le nombre et le lien", () => {
    const h = propre(page({ statut: "suivi", moment: "avant", prospection: { ...base.prospection, aValider: [{ leadId: 8, campagneId: 11 }] } }));
    for (const x of ["2 messages prêts l'annoncent, pas encore envoyés.", "Valider 1 message", "/outreach/campaigns/11?onglet=prospects&amp;ids=8"]) expect(h).toContain(x);
    expect(page({ statut: "suivi", moment: "avant" })).not.toMatch(/Valider \d/);
  });
  it("après : « J'ai fini mes notes », puis l'attente qui dit où elle en est, puis les messages à envoyer soi-même", () => {
    const o = { statut: "suivi" as const, moment: "apres" as const, aEcrire: 2 };
    const h = propre(page(o));
    expect(h).toContain("Tes notes permettent d'écrire 2 textes.");
    expect(forts(h)).toBe(1);
    expect(h).not.toContain("Maison Léa"); // pas vue
    expect(h).toContain("Une marque oubliée ?");
    expect(propre(page({ ...o, enTrain: true }))).toContain("Naya écrit : encore 2 textes. Tu peux quitter la page.");
    const r = { ...base.rencontres[0], id: 1, vue: true, notes: "Lin", canal: "email" as const, message: { sujet: "Suite", texte: "Bonjour Léa" } };
    const m = propre(page({ ...o, aEcrire: 0, rencontres: [r] }));
    for (const x of ["Ton message, par e-mail", "Objet : Suite", "Bonjour Léa", "Copier le message", "Je l'ai envoyé", "ids=7"]) expect(m).toContain(x);
    expect(propre(page({ ...o, aEcrire: 0, rencontres: [{ ...r, envoyeLe: "2027-01-19" }] }))).toContain("Envoyé le 19 janvier");
  });
  it("annulé : ce qui a été rangé, qui prévenir, et le retour possible", () => {
    const h = propre(page({ statut: "annule", moment: "annule", changement: { genre: "annulation", le: "x", anciens: ["2027-01-16"] } }));
    for (const x of ["Tu n'y vas plus.", "1 marque t'attend encore sur place", "Finalement, j'y vais"]) expect(h).toContain(x);
  });
});

describe("quand quelque chose a bougé", () => {
  const annulation = { genre: "annulation" as const, le: "x", anciens: ["2027-01-16"] };
  it("un post qui annonce encore l'ancien jour : « À corriger », jamais « Validé »", () => {
    const h = propre(page({ statut: "suivi", moment: "avant", posts: [{ ...base.posts[0], etat: "valide", faux: true }] }));
    expect(h).toContain("À corriger");
    expect(h).not.toContain("Validé");
    expect(etatPostSalon({ ...base.posts[0], etat: "publie", faux: true }, { ...base, aEcrire: 0 })).toBe("publie"); // parti : plus rien à corriger ici
  });
  it("une annulation restée en route se voit, et se termine d'un geste", () => {
    const h = propre(page({ statut: "annule", moment: "annule", changement: { ...annulation, enCours: true } }));
    for (const x of ["Naya n'a pas fini de tout annuler", "Terminer maintenant"]) expect(h).toContain(x);
    expect(h).not.toContain("Finalement, j'y vais");
  });
  it("une proposition refusée après des messages partis : qui l'attend encore", () => {
    const h = propre(page({ statut: "ecarte", moment: "ecarte", changement: annulation }));
    for (const x of ["Naya ne te propose rien", "1 marque t'attend encore sur place"]) expect(h).toContain(x);
  });
  it("annulé après coup : ses rencontres et ses notes restent lisibles", () => {
    const h = propre(page({ statut: "annule", moment: "annule", changement: annulation, notes: "Beaucoup de lin" }));
    for (const x of ["Petite Main", "Cherche un photographe", "Beaucoup de lin"]) expect(h).toContain(x);
    expect(page({ statut: "annule", moment: "annule", changement: annulation, rencontres: [base.rencontres[0]] })).not.toContain("Les marques que tu as vues");
  });
  it("une marque qui ne veut plus de message : la page le dit, sans rien promettre", () => {
    const h = propre(page({ statut: "suivi", moment: "apres", rencontres: [{ ...base.rencontres[0], id: 1, vue: true, notes: "Lin", desinscrit: true }] }));
    expect(h).toContain("Cette marque ne veut plus de message : Naya ne lui écrit pas.");
  });
  it("plusieurs jours : celui déjà fait reste coché et ne se décoche plus", () => {
    vi.setSystemTime(new Date("2027-01-17T10:00:00Z"));
    const h = rendre(<ChoixJours salon={{ ...base, jours: ["2027-01-16", "2027-01-18"] }} occupe={false} onChoisir={() => {}} />, cacheNeuf());
    vi.setSystemTime(new Date("2027-01-10T10:00:00Z"));
    expect(h).toMatch(/<input type="checkbox"[^>]*disabled=""[^>]*checked=""[^>]*\/?>Samedi 16 janvier/);
    expect(h).toContain("déjà fait");
    expect(joursAEnvoyer(["2027-01-16", "2027-01-18"], ["2027-01-17"], "2027-01-17")).toEqual(["2027-01-16", "2027-01-17"]);
    expect(joursAEnvoyer(["2027-01-18"], ["2027-01-16", "2027-01-17"], "2027-01-17")).toEqual(["2027-01-17"]);
  });
});

describe("les aides", () => {
  it("les jours passés ne se choisissent plus ; un long voyage reste court", () => {
    expect(joursProposes(base, "2027-01-17")).toEqual(["2027-01-17", "2027-01-18"]);
    expect(joursProposes({ debut: "2027-02-01", fin: "2027-04-01", jours: [] }, "2027-01-17")).toHaveLength(10);
  });
  it("chercher ignore les accents et regarde aussi la personne", () => {
    expect(filtrer(base.rencontres, "lea m").map((r) => r.nom)).toEqual(["Maison Léa"]);
    expect(filtrer(base.rencontres, " ")).toHaveLength(2);
  });
  it("un post du jour ou d'après attend ses notes ; une annonce, jamais", () => {
    const p = base.posts[0], vide = { aEcrire: 0, notes: "", photos: [], rencontres: [] };
    expect(etatPostSalon(p, vide)).toBe("attend_notes");
    expect(etatPostSalon(p, { ...vide, notes: "Beaucoup de lin" })).toBe("a_rediger");
    expect(etatPostSalon({ ...p, role: "annonce" }, vide)).toBe("a_rediger");
    expect(etatPostSalon({ ...p, etat: "valide" }, vide)).toBe("valide");
  });
  it("liens : le bon lundi, les marques campagne par campagne, le jour pris au Planning", () => {
    expect(lienPost({ id: 4, jour: "2027-01-16" })).toBe("/atelier?semaine=2027-01-11&post=4");
    expect(parCampagne([{ leadId: 1, campagneId: 11 }, { leadId: 2, campagneId: 15 }, { leadId: 3, campagneId: 11 }])).toEqual([{ campagneId: 11, ids: [1, 3] }, { campagneId: 15, ids: [2] }]);
    const s = [{ id: 12, nom: "Who's Next" }] as any;
    expect(salonDe({ date: "2027-01-16", dayType: "off", notes: "vacances||salon:12" }, s)).toEqual({ id: 12, nom: "Who's Next" });
    expect(salonDe({ date: "2027-01-16", dayType: "off", notes: "vacances" }, s)).toBeNull();
  });
});
