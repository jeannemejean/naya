import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./plan-placement-deps", () => ({ depsPlacementPlan: {} }));
vi.mock("../usage", () => ({ isAiBlocked: vi.fn() }));
vi.mock("../claude", () => ({ callClaudeWithContext: vi.fn(), CLAUDE_MODELS: { fast: "f", smart: "s" } }));
vi.mock("../../db", () => ({ db: {} }));

import { occurrences, placerFenetre, reposerRepetitions, tachesDeLaFenetre, jourPlus, etapeEnCours, liensDeLaFenetre, declenchementsAFaire, cadencesDuPlan, compteCommePlacee, departDuRythme, repetitionsPassees } from "./plan-placement";
import { friseDuPlan } from "../methodes/preparer";
import type { DepsPlacementPlan } from "./plan-placement-deps";
import { insertTaskSchema } from "@shared/schema";
import { natureDe } from "@shared/profil-journee";

const AUJ = "2026-12-07"; // lundi
const PLAN = {
  methodeId: "premier-client-agence-creative", methodeVersion: 1, provisoire: false, methode: null,
  pointDeDepart: { reseau: false }, ajouts: [], reglages: [],
  echeance: jourPlus(AUJ, 26 * 7), echeanceProposee: false, aujourdhui: AUJ,
};
const frise = friseDuPlan(PLAN as any);
const jalons = frise.phases.map((p, i) => ({ phase: p.numero, milestoneId: 100 + i }));
const fin = jourPlus(AUJ, 13);

describe("occurrences", () => {
  const levier = (id: string) => frise.phases.flatMap((p) => p.leviers).find((l) => l.id === id)!;
  it("1 par semaine sur 14 jours : 2 dates espacées de 7 jours", () => {
    const l = { ...levier("contenu-createurs") };
    expect(occurrences(l, frise.phases, AUJ, fin)).toEqual([AUJ, jourPlus(AUJ, 7)]);
  });
  it("levier piloté par un module ou sans cadence : aucune occurrence", () => {
    expect(occurrences(levier("prospection-froid"), frise.phases, AUJ, fin)).toEqual([]);
    expect(occurrences(levier("prise-de-parole"), frise.phases, AUJ, fin)).toEqual([]);
  });
});

describe("tachesDeLaFenetre", () => {
  it("phase 1 : 3 tâches d'étape critiques avec échéance dure à la fin de la phase, rien de la phase 2", () => {
    const t = tachesDeLaFenetre(frise, jalons, 1, AUJ, fin);
    const etapes = t.filter((x) => x.cle.endsWith("|etape"));
    expect(etapes).toHaveLength(3);
    expect(etapes.every((x) => x.critique && x.echeanceDure === frise.phases[0].fin && x.milestoneId === 100)).toBe(true);
    expect(t.some((x) => x.noeud === "presse")).toBe(false);
    expect(t.some((x) => x.noeud === "prospection-froid")).toBe(false);
  });
});

function deps(o: { placeJusqua?: string | null; refuser?: (d: any) => boolean; active?: () => number } = {}) {
  const creees: any[] = [];
  const ligne: any = { id: 9, userId: "u", goalId: 1, statut: "valide", jalons, placeJusqua: o.placeJusqua ?? null, ...PLAN };
  const d: DepsPlacementPlan & { creees: any[]; ligne: any } = {
    creees, ligne,
    lirePlan: async () => ligne,
    plansValides: async () => [9],
    etapeActive: async () => ({ id: o.active ? o.active() : 100 }),
    projetDe: async () => 15,
    tachesPlacees: async () => new Map(creees.map((c, i) => [c.actionData.cle, { id: i + 1, completed: !!c.completed, completedAt: c.completedAt ?? null, titre: c.title, noeud: c.actionData.noeud }])),
    lier: vi.fn(async () => true),
    creer: vi.fn(async (_u: string, donnees: any) => {
      if (o.refuser?.(donnees)) return { ok: false as const, status: 400, message: "Saturday is not one of your work days." };
      creees.push(donnees);
      return { ok: true as const, tache: { id: creees.length } as any };
    }),
    majPlacement: vi.fn(async (_id: number, m: any) => { Object.assign(ligne, m); }),
    aujourdhui: () => AUJ,
    activerSourcing: vi.fn(async () => true),
    noterEvenement: vi.fn(async (_id: number, cle: string) => { ligne.evenements = [...(ligne.evenements ?? []), cle]; }),
  };
  return d;
}

describe("placerFenetre", () => {
  const MAINTENANT = new Date("2026-12-07T08:00:00Z");
  beforeEach(() => vi.clearAllMocks());

  it("place la fenêtre, puis un second passage le même jour ne crée aucun doublon", async () => {
    const d = deps();
    const r1 = await placerFenetre("u", 9, MAINTENANT, d);
    expect(r1.creees).toBeGreaterThan(3);
    expect(d.creees.find((c) => c.title === frise.phases[0].etapes[0].titre)).toMatchObject({
      source: "plan_rebours", critique: true, milestoneId: 100, projectId: 15, goalId: 1,
      actionData: { planId: 9, echeanceDure: frise.phases[0].fin },
    });
    expect(d.ligne.placeJusqua).toBe(fin);
    const r2 = await placerFenetre("u", 9, MAINTENANT, d);
    expect(r2.creees).toBe(0);
  });

  it("le lendemain, seule la nouvelle journée de la fenêtre est examinée", async () => {
    const d = deps();
    await placerFenetre("u", 9, MAINTENANT, d);
    const avant = d.creees.length;
    d.aujourdhui = () => jourPlus(AUJ, 1);
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.creees.slice(avant).every((c) => c.scheduledDate === jourPlus(AUJ, 14))).toBe(true);
  });

  it("une occurrence un jour non travaillé passe au jour travaillé suivant", async () => {
    const ferie = jourPlus(AUJ, 7);
    const d = deps({ refuser: (x) => x.scheduledDate === ferie });
    const t = tachesDeLaFenetre(frise, jalons, 1, AUJ, fin).filter((x) => x.date === ferie);
    expect(t.length).toBeGreaterThan(0);
    await placerFenetre("u", 9, MAINTENANT, d);
    for (const x of t) expect(d.creees.find((c) => c.actionData.cle === x.cle)?.scheduledDate).toBe(jourPlus(AUJ, 8));
  });

  it("un refus en fin de fenêtre laisse placeJusqua à la veille de l'occurrence (rien de perdu)", async () => {
    const d = deps({ refuser: (x) => x.scheduledDate >= jourPlus(AUJ, 7) });
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.ligne.placeJusqua).toBe(jourPlus(AUJ, 6));
  });

  it("plan remplacé : rien n'est placé", async () => {
    const d = deps();
    d.ligne.statut = "remplace";
    expect(await placerFenetre("u", 9, MAINTENANT, d)).toEqual({ creees: 0 });
  });
});

describe("placerFenetre : une stratégie pose chaque tâche à son jour", () => {
  const MAINTENANT = new Date("2026-12-07T08:00:00Z");
  const cles = frise.phases[0].etapes.map((e) => `${e.id}|etape`);
  const jour = (d: ReturnType<typeof deps>, cle: string) => d.creees.find((c) => c.actionData.cle === cle)?.scheduledDate;
  const avecPhoto = (jours: [string, string][], o: Parameters<typeof deps>[0] = {}) => {
    const d = deps(o);
    d.photoDuPlan = async () => jours.map(([cle, j]) => ({ noeud: cle.split("|")[0], cle, titre: cle, etape: 1, jour: j }));
    return d;
  };

  it("les tâches de l'étape prennent leur jour, pas toutes le premier", async () => {
    const d = avecPhoto([[cles[0], AUJ], [cles[1], jourPlus(AUJ, 4)], [cles[2], jourPlus(AUJ, 9)]]);
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(cles.map((c) => jour(d, c))).toEqual([AUJ, jourPlus(AUJ, 4), jourPlus(AUJ, 9)]);
  });
  it("au-delà de deux semaines, la tâche attend que la fenêtre arrive", async () => {
    const d = avecPhoto([[cles[0], AUJ], [cles[1], jourPlus(AUJ, 4)], [cles[2], jourPlus(AUJ, 20)]]);
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(jour(d, cles[2])).toBeUndefined();
    d.aujourdhui = () => jourPlus(AUJ, 7);
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(jour(d, cles[2])).toBe(jourPlus(AUJ, 20));
    expect(d.creees.filter((c) => c.actionData.cle === cles[1])).toHaveLength(1);
  });
  it("une tâche retirée du plan n'est jamais créée", async () => {
    const d = avecPhoto([[cles[0], AUJ], [cles[2], jourPlus(AUJ, 9)]]);
    d.ligne.retirees = [cles[1].split("|")[0]];
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(jour(d, cles[1])).toBeUndefined();
    expect(jour(d, cles[2])).toBe(jourPlus(AUJ, 9));
  });
  it("sans stratégie : comme avant, toutes dès aujourd'hui", async () => {
    const d = deps();
    d.photoDuPlan = async () => null;
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(cles.map((c) => jour(d, c))).toEqual([AUJ, AUJ, AUJ]);
  });
});

describe("changement de phase et retard", () => {
  const MAINTENANT = new Date("2026-12-07T08:00:00Z");

  it("la phase suivante devient active : ses étapes sont placées dès aujourd'hui, pas à J+13", async () => {
    let active = 100;
    const d = deps({ active: () => active });
    await placerFenetre("u", 9, MAINTENANT, d);
    active = 101; // phase 1 confirmée le lendemain, en avance sur le plan
    const lendemain = jourPlus(AUJ, 1);
    d.aujourdhui = () => lendemain;
    const avant = d.creees.length;
    await placerFenetre("u", 9, MAINTENANT, d);
    const nouvelles = d.creees.slice(avant);
    const etape2 = nouvelles.find((c) => c.title === frise.phases[1].etapes[0].titre);
    expect(etape2).toMatchObject({ scheduledDate: lendemain, milestoneId: 101 });
    expect(d.ligne).toMatchObject({ phasePlacee: 2, phaseDepuis: lendemain });
  });

  it("en retard (fin de phase dépassée) : les étapes critiques sont quand même placées, échéance jamais dans le passé", async () => {
    const tard = jourPlus(frise.phases[0].fin, 10);
    const d = deps();
    d.aujourdhui = () => tard;
    await placerFenetre("u", 9, MAINTENANT, d);
    const critiques = d.creees.filter((c) => c.critique && c.actionData.cle.endsWith("|etape"));
    expect(critiques).toHaveLength(3);
    for (const c of critiques) expect(c.actionData.echeanceDure >= tard).toBe(true);
  });

  it("un levier quotidien n'est pas reporté d'un jour non travaillé (pas de triple lundi)", async () => {
    const quotidien = { id: "q", nom: "Veille", cadence: { min: 1, max: 1, par: "jour", unite: "veille" }, dependDe: [], declenche: [], critique: false, sources: [], nonSource: true };
    const plan = { ...PLAN, ajouts: [quotidien] };
    const d = deps({ refuser: (x) => [jourPlus(AUJ, 5), jourPlus(AUJ, 6)].includes(x.scheduledDate) });
    Object.assign(d.ligne, plan);
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.creees.filter((c) => c.title === "Veille" && c.scheduledDate === jourPlus(AUJ, 7))).toHaveLength(1);
  });
});

describe("etapeEnCours", () => {
  it("la première étape active ou débloquée, par ordre", () => {
    expect(etapeEnCours([{ id: 1, status: "completed", order: 0 }, { id: 3, status: "locked", order: 2 }, { id: 2, status: "unlocked", order: 1 }])).toEqual({ id: 2 });
    expect(etapeEnCours([{ id: 1, status: "active", order: 0 }])).toEqual({ id: 1 });
    expect(etapeEnCours([{ id: 1, status: "completed", order: 0 }, { id: 2, status: "skipped", order: 1 }])).toBeUndefined();
  });
});

describe("liensDeLaFenetre", () => {
  const sem = (id: string, dependDe: string[] = []) => ({ id, nom: id, cadence: { min: 1, max: 1, par: "semaine" as const, unite: id }, dependDe, declenche: [], critique: false, sources: [], nonSource: true });
  const f2 = friseDuPlan({ ...PLAN, ajouts: [sem("tournage"), sem("montage", ["tournage"])] } as any);

  it("phase 3 : rendez-vous dépend de contacts-chauds, premier-devis de rendez-vous", () => {
    const prevues = frise.phases[2].etapes.map((e) => ({ cle: `${e.id}|etape`, noeud: e.id, date: AUJ }));
    const l = liensDeLaFenetre(frise, 3, prevues);
    expect(l).toContainEqual({ cle: "rendez-vous|etape", dependDeCle: "contacts-chauds|etape" });
    expect(l).toContainEqual({ cle: "premier-devis|etape", dependDeCle: "rendez-vous|etape" });
  });

  it("chaque montage dépend du dernier tournage à sa date ou avant", () => {
    const prevues = [
      { cle: "tournage|2026-12-07", noeud: "tournage", date: "2026-12-07" },
      { cle: "tournage|2026-12-14", noeud: "tournage", date: "2026-12-14" },
      { cle: "montage|2026-12-08", noeud: "montage", date: "2026-12-08" },
      { cle: "montage|2026-12-15", noeud: "montage", date: "2026-12-15" },
    ];
    const l = liensDeLaFenetre(f2, 1, prevues);
    expect(l).toContainEqual({ cle: "montage|2026-12-15", dependDeCle: "tournage|2026-12-14" });
    expect(l).toContainEqual({ cle: "montage|2026-12-08", dependDeCle: "tournage|2026-12-07" });
    expect(l).toHaveLength(2);
  });

  it("aucun lien vers une phase passée ni vers un levier sans tâche", () => {
    const prevues = [{ cle: "rythme-prospection|etape", noeud: "rythme-prospection", date: AUJ }];
    expect(liensDeLaFenetre(frise, 2, prevues)).toEqual([]);
  });

  it("placerFenetre relie les tâches créées, y compris à un prérequis déjà placé", async () => {
    const MAINTENANT = new Date("2026-12-07T08:00:00Z");
    const d = deps();
    Object.assign(d.ligne, { ajouts: [sem("tournage"), sem("montage", ["tournage"])] });
    d.creees.push({ title: "Tournage", actionData: { cle: "tournage|2026-12-07", noeud: "tournage" } }); // id 1, déjà placé
    await placerFenetre("u", 9, MAINTENANT, d);
    const id = (cle: string) => d.creees.findIndex((c) => c.actionData.cle === cle) + 1;
    expect(id("montage|2026-12-07")).toBeGreaterThan(1);
    expect(d.lier).toHaveBeenCalledWith("u", id("montage|2026-12-07"), 1);
    expect(d.lier).toHaveBeenCalledWith("u", id("montage|2026-12-14"), id("tournage|2026-12-14"));
  });
});

describe("declenchementsAFaire", () => {
  const fait = (id: number, noeud: string, completedAt: string) => ({ id, noeud, titre: `Tâche ${id}`, completedAt });

  it("engagement fait le 7 → proposition ciblée le 10", () => {
    const t = declenchementsAFaire(frise, [fait(11, "engagement-marques", "2026-12-07")], "2026-12-08");
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({
      cle: "dec|11|propositions-ciblees|3", date: "2026-12-10", noeud: "propositions-ciblees",
      titre: "Propositions ciblées : suite de « Tâche 11 »", pourquoi: "Déclenché par « Tâche 11 » (J+3).",
      echeanceDure: null, deplacable: true,
    });
  });

  it("proposition faite → relances J+5 et J+12, même si les relances ont un module", () => {
    const t = declenchementsAFaire(frise, [fait(12, "propositions-ciblees", "2026-12-07")], "2026-12-08");
    expect(t.map((x) => [x.cle, x.date])).toEqual([["dec|12|relances|5", "2026-12-12"], ["dec|12|relances|12", "2026-12-19"]]);
  });

  it("date passée → aujourd'hui", () => {
    const t = declenchementsAFaire(frise, [fait(11, "engagement-marques", "2026-11-20")], "2026-12-08");
    expect(t[0].date).toBe("2026-12-08");
  });

  it("cible étape ou sans délai → rien", () => {
    expect(declenchementsAFaire(frise, [fait(13, "relances", "2026-12-07"), fait(14, "prospection-froid", "2026-12-07")], "2026-12-08")
      .filter((x) => !x.cle.includes("|relances|"))).toEqual([]);
    expect(declenchementsAFaire(frise, [fait(13, "relances", "2026-12-07")], "2026-12-08")).toEqual([]);
  });

  it("placerFenetre : suite créée une fois, décalée d'un jour non travaillé, même fenêtre pleine", async () => {
    const MAINTENANT = new Date("2026-12-07T08:00:00Z");
    const d = deps({ refuser: (x) => x.scheduledDate === "2026-12-10" && x.actionData.cle.startsWith("dec|") });
    await placerFenetre("u", 9, MAINTENANT, d); // fenêtre pleine jusqu'au 20
    d.creees.push({ title: "Engagement", completed: true, completedAt: "2026-12-07", actionData: { cle: "engagement-marques|2026-12-07", noeud: "engagement-marques" } });
    d.aujourdhui = () => "2026-12-08";
    d.ligne.placeJusqua = "2026-12-21";
    await placerFenetre("u", 9, MAINTENANT, d);
    await placerFenetre("u", 9, MAINTENANT, d);
    const suites = d.creees.filter((c) => c.actionData.cle.startsWith("dec|"));
    expect(suites).toHaveLength(1);
    expect(suites[0]).toMatchObject({ scheduledDate: "2026-12-11", milestoneId: 100, source: "plan_rebours" });
  });
});

describe("cadencesDuPlan", () => {
  it("leviers sans module avec cadence, en occurrences par semaine", () => {
    const c = cadencesDuPlan(frise);
    expect(c.get("engagement-marques")).toEqual({ parSemaine: 2, nom: "Engagement autour des marques visées (2 ou 3 likes ou commentaires)" });
    expect(c.has("contenu-agence")).toBe(false);
    expect(c.has("prise-de-parole")).toBe(false);
  });
});

describe("tâches créées valides pour la base", () => {
  it("chaque tâche du plan (étape, levier, suite) passe le schéma d'insertion des tâches", async () => {
    const d = deps();
    await placerFenetre("u", 9, new Date("2026-12-07T08:00:00Z"), d);
    d.creees.push({ title: "Engagement", completed: true, completedAt: "2026-12-07", actionData: { cle: "engagement-marques|2026-12-07", noeud: "engagement-marques" } });
    d.aujourdhui = () => "2026-12-08";
    await placerFenetre("u", 9, new Date("2026-12-08T08:00:00Z"), d);
    const appels = (d.creer as any).mock.calls.map((c: any[]) => c[1]);
    expect(appels.some((x: any) => x.actionData.cle.startsWith("dec|"))).toBe(true);
    for (const x of appels) expect(() => insertTaskSchema.parse({ ...x, userId: "u" })).not.toThrow();
  });

  it("une tâche porte la nature de son nœud (lot d)", async () => {
    const d = deps();
    await placerFenetre("u", 9, new Date("2026-12-07T08:00:00Z"), d);
    const appels = (d.creer as any).mock.calls.map((c: any[]) => c[1]);
    const de = (noeud: string) => appels.find((x: any) => x.actionData.noeud === noeud);
    expect(de("liste-cibles").taskEnergyType).toBe("deep_work");
    expect(natureDe(de("liste-cibles"))).toBe("reflexion");
  });
});

describe("compteCommePlacee", () => {
  it("une tâche retirée par l'annulation d'une avance ne compte plus : elle reviendra avec la phase", () => {
    expect(compteCommePlacee({ archivedAt: new Date(), actionData: { cle: "x|etape", annulee: true } })).toBe(false);
    expect(compteCommePlacee({ archivedAt: new Date(), actionData: { cle: "x|etape" } })).toBe(true);
    expect(compteCommePlacee({ archivedAt: null, actionData: { cle: "x|etape", annulee: true } })).toBe(true);
  });
});

// 24 déc. 2026 : la phase 1 finie, Naya avait coché 14 tâches que personne n'avait faites. Elle ne
// coche plus rien ; les répétitions des semaines passées sont rangées, le reste attend.
it("departDuRythme : retrouve le rang de la dernière répétition par les dates", () => {
  const deux = { min: 2, par: "semaine" as const };
  expect(departDuRythme(deux, ["2026-12-07", "2026-12-10", "2026-12-14", "2026-12-17"])).toBe("2026-12-14"); // la 2e : jeudi
  expect(departDuRythme(deux, ["2026-12-10", "2026-12-14", "2026-12-17", "2026-12-21"])).toBe("2026-12-21"); // la 1re : lundi
  expect(departDuRythme(deux, ["2026-12-17"])).toBe("2026-12-17");
  expect(departDuRythme({ min: 1, par: "semaine" }, ["2026-12-24", "2027-01-04"])).toBe("2027-01-04");
});

describe("fin de phase : les répétitions des semaines passées sont rangées, rien d'autre", () => {
  const MAINTENANT = new Date("2026-12-07T08:00:00Z");
  const NOM = "Contenu et échanges pensés pour les créatifs (apporteurs d'affaires)";
  const t = (id: number, cle: string, titre: string, plus: object = {}) =>
    [cle, { id, completed: false, completedAt: null, titre, noeud: cle.split("|")[0], ...plus }] as const;
  const jour = jourPlus(AUJ, 21);

  it("seulement les répétitions au nom du levier, datées avant aujourd'hui, encore ouvertes", () => {
    const placees = new Map([
      t(1, `contenu-createurs|${AUJ}`, NOM),
      t(2, `contenu-createurs|${jourPlus(AUJ, 7)}`, "Écrire à 5 créatifs de ton réseau"), // précisée : elle reste
      t(3, `contenu-createurs|${jourPlus(AUJ, 14)}`, NOM, { completed: true, completedAt: jour }),
      t(4, `contenu-createurs|${jourPlus(AUJ, 15)}`, NOM, { archivee: true }),
      t(5, `contenu-createurs|${jour}`, NOM), // celle d'aujourd'hui
      t(6, `contenu-createurs|${jourPlus(AUJ, 28)}`, NOM), // à venir
      t(7, "liste-cibles|etape", "Liste de 30 marques cibles"),
      t(8, `engagement-marques|${AUJ}`, "Engagement autour des marques visées (2 ou 3 likes ou commentaires) (2/2)"),
      t(9, `contenu-createurs|${jourPlus(AUJ, 1)}`, NOM, { jourChoisi: jourPlus(jour, 3) }), // déplacée par elle
      t(10, `contenu-createurs|${jourPlus(AUJ, 2)}`, NOM, { jourChoisi: jourPlus(jour, -3) }),
      t(11, `inconnu|${AUJ}`, "Levier disparu du plan"),
    ]);
    expect(repetitionsPassees(frise, placees, jour).map((x) => x.id)).toEqual([1, 8, 10]);
  });

  it("la semaine en cours reste, comme une répétition du week-end reportée au lundi", () => {
    const mardi = jourPlus(AUJ, 15), semaine = (iso: string) => ![0, 6].includes(new Date(iso + "T12:00:00Z").getUTCDay());
    const placees = new Map([
      t(1, `contenu-createurs|${jourPlus(AUJ, 14)}`, NOM), // lundi, hier
      t(2, `contenu-createurs|${jourPlus(AUJ, 12)}`, NOM), // samedi, faite lundi
      t(3, `contenu-createurs|${jourPlus(AUJ, 11)}`, NOM), // vendredi d'avant
    ]);
    expect(repetitionsPassees(frise, placees, mardi, semaine).map((x) => x.id)).toEqual([3]);
  });

  function apresPhase1() {
    let active = 100, lendemain = AUJ;
    const d = deps({ active: () => active });
    const archivees = new Set<number>();
    const lire = d.tachesPlacees;
    d.tachesPlacees = async (u, p) => new Map([...(await lire(u, p))].map(([c, x]) => [c, { ...x, archivee: archivees.has(x.id) }]));
    d.archiverTache = vi.fn(async (_u: string, id: number) => { archivees.add(id); });
    d.journal = vi.fn(async () => {});
    d.aujourdhui = () => lendemain;
    return { d, avancer: (j: string, etape = 101) => { lendemain = j; active = etape; } };
  }
  const cleDe = (d: any, id: number) => d.creees[id - 1].actionData.cle as string;

  it("placerFenetre les range une fois à l'ouverture de la phase suivante, et le note", async () => {
    const { d, avancer } = apresPhase1();
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.archiverTache).not.toHaveBeenCalled(); // premier placement : rien à ranger
    avancer(jourPlus(AUJ, 14));
    await placerFenetre("u", 9, MAINTENANT, d);
    const rangees = (d.archiverTache as any).mock.calls.map((c: any[]) => cleDe(d, c[1]));
    expect(rangees).toContain(`contenu-createurs|${AUJ}`);
    expect(rangees).toContain(`contenu-createurs|${jourPlus(AUJ, 7)}`);
    expect(rangees.every((c: string) => !c.endsWith("|etape") && c.split("|")[1] < jourPlus(AUJ, 14))).toBe(true);
    const lignes = (d.journal as any).mock.calls.flatMap((c: any[]) => c[0]);
    expect(lignes).toHaveLength(rangees.length);
    expect(lignes[0]).toMatchObject({ userId: "u", action: "perimee", taskId: expect.any(Number), avant: { title: expect.any(String) } });
    const n = rangees.length;
    await placerFenetre("u", 9, MAINTENANT, d); // même phase : plus rien
    expect((d.archiverTache as any).mock.calls).toHaveLength(n);
  });

  it("la répétition d'aujourd'hui et les suivantes restent, une seule fois chacune", async () => {
    const { d, avancer } = apresPhase1();
    await placerFenetre("u", 9, MAINTENANT, d);
    avancer(jourPlus(AUJ, 7));
    await placerFenetre("u", 9, MAINTENANT, d);
    const rangees = (d.archiverTache as any).mock.calls.map((c: any[]) => cleDe(d, c[1]));
    expect(rangees).not.toContain(`contenu-createurs|${jourPlus(AUJ, 7)}`);
    const suite = d.creees.filter((c) => c.actionData.noeud === "contenu-createurs").map((c) => c.actionData.cle);
    expect(suite).toEqual([0, 7, 14].map((n) => `contenu-createurs|${jourPlus(AUJ, n)}`));
  });

  it("une phase ouverte en avance : ses répétitions gardent leur rythme à la phase d'après, sans double", async () => {
    const { d, avancer } = apresPhase1();
    await placerFenetre("u", 9, MAINTENANT, d);
    const ouverte = jourPlus(AUJ, 17), suivante = jourPlus(AUJ, 65); // jeudis ; phases 2 et 3 en avance ou non
    avancer(ouverte);
    await placerFenetre("u", 9, MAINTENANT, d);
    for (let n = 1; n < 48; n++) { avancer(jourPlus(ouverte, n)); await placerFenetre("u", 9, MAINTENANT, d); }
    avancer(suivante, 102);
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.ligne.phasePlacee).toBe(3);
    const dates = d.creees.filter((c) => c.actionData.noeud === "propositions-ciblees" && !c.actionData.cle.startsWith("dec|")).map((c) => c.actionData.cle.split("|")[1]);
    expect(dates.length).toBeGreaterThan(6);
    const ecarts = dates.slice(1).map((x, i) => (Date.parse(x) - Date.parse(dates[i])) / 86_400_000);
    expect(ecarts.every((e) => e >= 7)).toBe(true);
  });

  /** Répétitions gardées, par semaine (lundi), au jour où elles sont vraiment posées. */
  function parSemaine(d: any, noeud: string, depuis: string): number[] {
    const m = new Map<string, number>();
    for (const c of d.creees) {
      if (c.actionData.noeud !== noeud || c.actionData.cle.startsWith("dec|") || c.retiree || c.scheduledDate < depuis) continue;
      const jour = new Date(c.scheduledDate + "T00:00:00Z").getUTCDay();
      const lundi = jourPlus(c.scheduledDate, -((jour + 6) % 7));
      m.set(lundi, (m.get(lundi) ?? 0) + 1);
    }
    return [...m.values()];
  }
  const semaineSeule = (d: any) => { // comme en vrai : le week-end est refusé, la tâche passe au lundi
    const creer = d.creer;
    d.creer = vi.fn(async (u: string, x: any) => [0, 6].includes(new Date(x.scheduledDate + "T00:00:00Z").getUTCDay())
      ? { ok: false as const, status: 400, message: "Saturday is not one of your work days." } : creer(u, x));
    const lire = d.tachesPlacees;
    d.tachesPlacees = async (u: string, p: number) => { // une tâche retirée par une annulation n'est plus placée
      const m = await lire(u, p);
      for (const c of d.creees) if (c.retiree) m.delete(c.actionData.cle);
      return m;
    };
  };

  it("phase ouverte en avance, annulée puis rouverte : aucune semaine en double à la phase d'après", async () => {
    for (const reouverte of [28, 23]) { // à la date prévue (lundi), ou encore en avance (mercredi)
      const { d, avancer } = apresPhase1();
      semaineSeule(d);
      await placerFenetre("u", 9, MAINTENANT, d);
      const passer = async (de: number, a: number, etape: number) => { for (let n = de; n < a; n++) { avancer(jourPlus(AUJ, n), etape); await placerFenetre("u", 9, MAINTENANT, d); } };
      await passer(17, 18, 101); // jeudi, en avance
      const deLaPhase2 = d.creees.filter((c) => c.milestoneId === 101);
      const faite = deLaPhase2.find((c) => c.actionData.cle === `propositions-ciblees|${jourPlus(AUJ, 17)}`);
      expect(faite).toBeTruthy();
      Object.assign(faite, { completed: true, completedAt: jourPlus(AUJ, 17) });
      for (const c of deLaPhase2) if (c !== faite) c.retiree = true; // « Annuler » l'avance
      await passer(18, reouverte, 100);
      await passer(reouverte, 65, 101);
      await passer(65, 80, 102);
      expect(d.ligne.phasePlacee).toBe(3);
      const semaines = parSemaine(d, "propositions-ciblees", jourPlus(AUJ, 35));
      expect(semaines.length).toBeGreaterThan(5);
      expect(Math.max(...semaines)).toBe(1);
    }
  });

  it("un levier à deux par semaine reste à deux, dans l'ordre, même si sa première répétition a été effacée", async () => {
    const { d, avancer } = apresPhase1();
    semaineSeule(d);
    await placerFenetre("u", 9, MAINTENANT, d);
    const passer = async (de: number, a: number, etape: number) => { for (let n = de; n < a; n++) { avancer(jourPlus(AUJ, n), etape); await placerFenetre("u", 9, MAINTENANT, d); } };
    const deux = frise.phases[1].leviers.find((l) => l.phaseDebut <= 2 && !l.module && l.cadence?.par === "semaine" && l.cadence.min === 2)!;
    expect(deux).toBeTruthy();
    await passer(16, 18, 101);
    const premiere = d.creees.find((c) => c.actionData.noeud === deux.id)!;
    premiere.retiree = true;
    await passer(18, 65, 101);
    await passer(65, 80, 102);
    expect(Math.max(...parSemaine(d, deux.id, jourPlus(AUJ, 28)))).toBe(2);
    const rangs = d.creees.filter((c) => c.actionData.noeud === deux.id && !c.retiree && !c.actionData.cle.startsWith("dec|"))
      .sort((x, y) => x.actionData.cle.localeCompare(y.actionData.cle)).map((c) => /\((\d)\/2\)$/.exec(c.title)![1]);
    expect(rangs.slice(1).every((r, i) => r !== rangs[i])).toBe(true); // 1, 2, 1, 2…
  });

  it("deux semaines de vacances : aucune action régulière créée pendant, ni reportée au retour ; les étapes, elles, passent au retour", async () => {
    const vac = new Set(Array.from({ length: 14 }, (_, n) => jourPlus(AUJ, 7 + n))); // du lundi 14 au dimanche 27 décembre
    const sans = deps(), d = deps();
    d.joursVacances = async () => vac;
    d.joursTravailles = async () => (iso: string) => ![0, 6].includes(new Date(iso + "T12:00:00Z").getUTCDay()) && !vac.has(iso);
    const RE = /\|\d{4}-\d{2}-\d{2}$/;
    for (let n = 0; n <= 28; n++) {
      sans.aujourdhui = d.aujourdhui = () => jourPlus(AUJ, n);
      await placerFenetre("u", 9, MAINTENANT, sans);
      await placerFenetre("u", 9, MAINTENANT, d);
    }
    expect(d.creees.filter((c) => vac.has(c.scheduledDate))).toEqual([]);
    const cles = (x: any[], regulieres: boolean) => x.filter((c) => RE.test(c.actionData.cle) === regulieres).map((c) => c.actionData.cle).sort();
    // Celles des vacances sont sautées, rien d'autre ne manque et rien ne s'ajoute.
    expect(cles(sans.creees, true).some((k) => vac.has(k.slice(-10)))).toBe(true);
    expect(cles(d.creees, true)).toEqual(cles(sans.creees, true).filter((k) => !vac.has(k.slice(-10))));
    expect(cles(d.creees, false)).toEqual(cles(sans.creees, false));
  });

  it("vacances retirées : les répétitions sautées reviennent, une fois, et rien de ce qui a été supprimé ailleurs", async () => {
    const sem = Array.from({ length: 5 }, (_, n) => jourPlus(AUJ, 7 + n)); // du 14 au 18 décembre
    const RE = /\|\d{4}-\d{2}-\d{2}$/;
    const attendues = tachesDeLaFenetre(frise, jalons, 1, AUJ, fin).filter((t) => RE.test(t.cle)).map((t) => t.cle);
    const d = deps();
    let vac = new Set(sem);
    d.joursVacances = async () => vac;
    await placerFenetre("u", 9, MAINTENANT, d);
    const cles = () => d.creees.map((c) => c.actionData.cle).filter((k) => RE.test(k)).sort();
    expect(cles().some((k) => vac.has(k.slice(-10)))).toBe(false);
    // Supprimée par elle entre-temps, hors vacances : elle ne revient pas.
    const perdue = d.creees.findIndex((c) => RE.test(c.actionData.cle));
    const [{ actionData: { cle: supprimee } }] = d.creees.splice(perdue, 1);
    vac = new Set();
    d.aujourdhui = () => jourPlus(AUJ, 1);
    const rendus = { debut: sem[0], fin: sem[4] };
    await reposerRepetitions("u", rendus, MAINTENANT, d);
    await reposerRepetitions("u", rendus, MAINTENANT, d);
    expect(cles()).toEqual(attendues.filter((k) => k !== supprimee).sort());
  });

  it("une répétition d'un samedi, reportée au lundi de vacances : sautée, pas empilée au retour", async () => {
    const samedi = jourPlus(AUJ, 5), vac = new Set(Array.from({ length: 5 }, (_, n) => jourPlus(AUJ, 7 + n)));
    const d = deps({ refuser: (x) => [0, 6].includes(new Date(x.scheduledDate + "T12:00:00Z").getUTCDay()) });
    d.joursVacances = async () => vac;
    d.ligne.placeJusqua = jourPlus(samedi, -1); d.ligne.phasePlacee = 1; d.ligne.phaseDepuis = samedi;
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.creees.filter((c) => c.actionData.cle.endsWith(`|${samedi}`))).toEqual([]);
  });

  it("une tâche neuve ne dépend jamais d'une répétition rangée", async () => {
    const { d, avancer } = apresPhase1();
    const sem = (id: string, dependDe: string[] = []) => ({ id, nom: id, cadence: { min: 1, max: 1, par: "semaine" as const, unite: id }, dependDe, declenche: [], critique: false, sources: [], nonSource: true });
    // « pitch » attend une étape de la phase 1 : il démarre en phase 2, un jeudi, avant la liste suivante.
    Object.assign(d.ligne, { ajouts: [sem("liste-presse"), sem("pitch", ["liste-presse", frise.phases[0].etapes[0].id])] });
    await placerFenetre("u", 9, MAINTENANT, d);
    const ouverte = jourPlus(AUJ, 17);
    avancer(ouverte);
    (d.lier as any).mockClear();
    await placerFenetre("u", 9, MAINTENANT, d);
    const rangees = new Set((d.archiverTache as any).mock.calls.map((c: any[]) => c[1]));
    expect([...rangees].map((id) => cleDe(d, id as number))).toContain(`liste-presse|${jourPlus(AUJ, 7)}`);
    expect(d.creees.some((c) => c.actionData.cle === `pitch|${ouverte}`)).toBe(true);
    for (const [, , y] of (d.lier as any).mock.calls) expect(rangees.has(y)).toBe(false);
  });

  it("un rangement ou un journal en panne n'empêche pas la phase suivante de s'ouvrir", async () => {
    const { d, avancer } = apresPhase1();
    await placerFenetre("u", 9, MAINTENANT, d);
    d.archiverTache = vi.fn(async () => { throw new Error("base"); });
    d.journal = vi.fn(async () => { throw new Error("journal"); });
    vi.spyOn(console, "error").mockImplementation(() => {});
    avancer(jourPlus(AUJ, 8));
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.ligne.phasePlacee).toBe(2);
    expect(d.journal).not.toHaveBeenCalled(); // rien de rangé, rien à noter
  });
});

describe("étapes de la phase active toujours présentes", () => {
  it("une étape retirée (annulation d'une avance) revient même quand la fenêtre est déjà placée", async () => {
    const d = deps();
    const M = new Date("2026-12-07T08:00:00Z");
    await placerFenetre("u", 9, M, d);
    const cle = `${frise.phases[0].etapes[0].id}|etape`;
    const i = d.creees.findIndex((c) => c.actionData.cle === cle);
    d.creees.splice(i, 1); // retirée : tachesPlacees ne la voit plus
    const avant = d.creees.length;
    await placerFenetre("u", 9, M, d);
    expect(d.creees.slice(avant).map((c) => c.actionData.cle)).toEqual([cle]);
  });
});

describe("placerFenetre — couche du cerveau", () => {
  const MAINTENANT = new Date("2026-12-07T08:00:00Z");
  const couche = { proposeeLe: AUJ, campagnes: [
    { cle: "uk", origine: "nouvelle", prospectionCampaignId: 42, nom: "UK", cible: null, offre: null, angle: null, marche: "GB", langue: "en", raison: "Saison anglaise.", vagues: [{ date: "2026-12-17", nombre: 15 }] },
  ] };
  const avecCouche = () => { const d = deps(); d.ligne.couche = couche; return d; };
  const deCouche = (d: any) => d.creees.filter((c: any) => String(c.actionData.cle).startsWith("couche|"));

  it("une couche avec une vague dans 10 jours : valider et lancer posées, avec leurs clés", async () => {
    const d = avecCouche();
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(deCouche(d).map((c: any) => [c.actionData.cle, c.scheduledDate])).toEqual([
      ["couche|uk|2026-12-17|valider", "2026-12-15"], ["couche|uk|2026-12-17|lancer", "2026-12-17"],
    ]);
    const lancer = deCouche(d)[1];
    expect(lancer).toMatchObject({ critique: true, source: "plan_rebours", pourquoi: expect.stringContaining("Saison anglaise.") });
    expect(lancer.actionData).toMatchObject({ echeanceDure: "2026-12-17", cerveau: { genre: "lancer", prospectionCampaignId: 42 } });
  });
  it("un second placement ne recrée rien", async () => {
    const d = avecCouche();
    await placerFenetre("u", 9, MAINTENANT, d);
    const n = d.creees.length;
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.creees.length).toBe(n);
  });
  it("activer_routine à J-7 réactive la routine une seule fois", async () => {
    const d = avecCouche();
    const DIX = new Date("2026-12-10T08:00:00Z");
    d.aujourdhui = () => "2026-12-10";
    await placerFenetre("u", 9, DIX, d);
    await placerFenetre("u", 9, DIX, d);
    expect(d.activerSourcing).toHaveBeenCalledTimes(1);
    expect(d.activerSourcing).toHaveBeenCalledWith("u", 42, DIX);
    expect(d.ligne.evenements).toContain("couche|uk|activer");
  });
  it("avant J-7 : la routine n'est pas activée", async () => {
    const d = avecCouche();
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.activerSourcing).not.toHaveBeenCalled();
  });
  it("une couche remplacée : les tâches non faites de l'ancienne sont archivées, les faites restent", async () => {
    const d = avecCouche();
    d.archiverTache = vi.fn(async () => {});
    await placerFenetre("u", 9, MAINTENANT, d);
    const valider = deCouche(d)[0];
    valider.completed = true; valider.completedAt = "2026-12-15";
    d.ligne.couche = { proposeeLe: AUJ, campagnes: [{ ...couche.campagnes[0], cle: "fr", nom: "FR" }] };
    await placerFenetre("u", 9, MAINTENANT, d);
    const ids = (d.archiverTache as any).mock.calls.map((c: any[]) => c[1]);
    const idDe = (cle: string) => d.creees.findIndex((c: any) => c.actionData.cle === cle) + 1;
    expect(ids).toEqual([idDe("couche|uk|2026-12-17|lancer")]);
  });
  it("une tâche de couche déjà archivée n'est pas réarchivée", async () => {
    const d = avecCouche();
    d.archiverTache = vi.fn(async () => {});
    await placerFenetre("u", 9, MAINTENANT, d);
    const placees = await d.tachesPlacees("u", 9);
    d.tachesPlacees = async () => new Map([...placees].map(([k, t]: any) => [k, { ...t, archivee: true }]));
    d.ligne.couche = null;
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.archiverTache).not.toHaveBeenCalled();
  });
  it("couche remplacée : les parties encore ouvertes sont archivées, jamais la tâche qui en a absorbé une", async () => {
    const d = avecCouche();
    d.archiverTache = vi.fn(async () => {});
    await placerFenetre("u", 9, MAINTENANT, d);
    const [premiere, seconde] = [...(await d.tachesPlacees("u", 9))].filter(([c]) => c.startsWith("couche|"));
    d.tachesPlacees = async () => new Map([[premiere[0], { ...premiere[1], porteur: 502, parties: [501, 502] }], [seconde[0], { ...seconde[1], porteur: 600, parties: [] }]]);
    d.ligne.couche = null;
    await placerFenetre("u", 9, MAINTENANT, d);
    expect((d.archiverTache as any).mock.calls.map((c: any[]) => c[1])).toEqual([501, 502]);
  });
  it("une couche nulle ne change rien au placement actuel", async () => {
    const a = deps(); await placerFenetre("u", 9, MAINTENANT, a);
    expect(deCouche(a)).toEqual([]);
    expect(a.activerSourcing).not.toHaveBeenCalled();
  });
  it("une vague passée n'est plus posée", async () => {
    const d = avecCouche();
    d.aujourdhui = () => "2026-12-18";
    await placerFenetre("u", 9, new Date("2026-12-18T08:00:00Z"), d);
    expect(deCouche(d)).toEqual([]);
  });
});

describe("placerFenetre — couche : relecture finale", () => {
  const semaine = (iso: string) => { const j = new Date(iso + "T12:00:00Z").getUTCDay(); return j !== 0 && j !== 6; };
  const coucheDe = (vagues: string[]) => ({ proposeeLe: AUJ, campagnes: [
    { cle: "uk", origine: "nouvelle", prospectionCampaignId: 42, nom: "UK", cible: null, offre: null, angle: null, marche: "GB", langue: "en", raison: "R.", vagues: vagues.map((date) => ({ date, nombre: 15 })) },
  ] });
  it("une vague un lundi garde sa tâche « Valider les messages » (reculée au vendredi)", async () => {
    const d = deps({ refuser: (x: any) => !semaine(x.scheduledDate) });
    d.ligne.couche = coucheDe(["2026-12-21"]);
    (d as any).joursTravailles = async () => semaine;
    await placerFenetre("u", 9, new Date("2026-12-07T08:00:00Z"), d);
    const v = d.creees.find((c: any) => c.actionData.cle === "couche|uk|2026-12-21|valider");
    expect(v?.scheduledDate).toBe("2026-12-18");
  });
  it("la recherche de prospects n'est réactivée qu'une fois par campagne (une pause de Jeanne tient aux vagues suivantes)", async () => {
    const d = deps();
    d.ligne.couche = coucheDe(["2026-12-17", "2026-12-24"]);
    d.aujourdhui = () => "2026-12-10";
    await placerFenetre("u", 9, new Date("2026-12-10T08:00:00Z"), d);
    d.aujourdhui = () => "2026-12-17";
    await placerFenetre("u", 9, new Date("2026-12-17T08:00:00Z"), d);
    expect(d.activerSourcing).toHaveBeenCalledTimes(1);
  });
});
