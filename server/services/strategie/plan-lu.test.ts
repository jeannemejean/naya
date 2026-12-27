import { describe, expect, it } from "vitest";
import type { ItemPhoto } from "@shared/strategie/types";
import { miseEnPlace } from "@shared/strategie/mise-en-place";
import type { TachePlacee } from "../fil/plan-placement-deps";
import { compterACote, dateProposee, etapeOuverte, etapesDuPlan, prochaineTache, tachesDuCompte, tachesEnRetard, tachesLaissees, type EtapeReelle, titreCourt } from "./plan-lu";

const PHASES = [
  { numero: 1, debut: "2027-01-04", fin: "2027-01-17" }, { numero: 2, debut: "2027-01-18", fin: "2027-01-31" }, { numero: 3, debut: "2027-02-01", fin: "2027-02-28" },
];
const JALONS = [{ phase: 1, milestoneId: 11 }, { phase: 2, milestoneId: 12 }, { phase: 3, milestoneId: 13 }];
const etapes = (...s: string[]): EtapeReelle[] => s.map((status, i) => ({ id: 11 + i, title: `Étape ${i + 1}`, status, order: i }));
const item = (cle: string, jour: string, etape = 1, o: Partial<ItemPhoto> = {}): ItemPhoto => ({ noeud: cle.split("|")[0], cle, titre: cle.split("|")[0], etape, jour, ...o });
let id = 100;
const placee = (o: Partial<TachePlacee> = {}): TachePlacee => ({ id: ++id, completed: false, completedAt: null, titre: "T", noeud: "n", archivee: false, jour: null, jourChoisi: null, ...o });

const PHOTO = [
  item("liste|etape", "2027-01-04"), item("offre|etape", "2027-01-11"),
  item("relances|2027-01-06", "2027-01-06"), item("relances|2027-01-13", "2027-01-13"), item("relances|2027-01-20", "2027-01-20"), item("relances|2027-02-03", "2027-02-03"),
  item("devis|etape", "2027-01-18", 2), item("signer|etape", "2027-02-01", 3),
];
const base = {
  phases: PHASES, jalons: JALONS, etapes: etapes("active", "locked", "locked"), photo: PHOTO, vacances: new Set<string>(), aujourdhui: "2027-01-14",
  placees: new Map<string, TachePlacee>([
    ["liste|etape", placee({ id: 1, titre: "Lister 30 marques", completed: true, completedAt: "2027-01-05", jour: "2027-01-04" })],
    ["offre|etape", placee({ id: 2, titre: "Écrire l'offre", jour: "2027-01-15", heure: "10:00" })],
    ["relances|2027-01-06", placee({ id: 3, titre: "Relances", noeud: "relances", completed: true, completedAt: "2027-01-06", jour: "2027-01-06" })],
    ["relances|2027-01-13", placee({ id: 4, titre: "Relances", noeud: "relances", jour: "2027-01-13" })],
  ]),
};
const lire = (o: Partial<typeof base> = {}) => etapesDuPlan({ ...base, ...o });

describe("etapeOuverte", () => {
  it("la première active ou débloquée ; sinon la dernière finie ; sinon aucune", () => {
    expect(etapeOuverte(JALONS, etapes("completed", "unlocked", "locked"))).toBe(2);
    expect(etapeOuverte(JALONS, etapes("completed", "completed", "completed"))).toBe(3);
    expect(etapeOuverte(JALONS, etapes("completed", "locked", "locked"))).toBe(1);
    expect(etapeOuverte(JALONS, etapes("locked", "locked", "locked"))).toBe(0);
  });
});

describe("etapesDuPlan", () => {
  it("chaque étape a son titre, ses dates et son état", () => {
    expect(lire().map((e) => [e.id, e.numero, e.titre, e.du, e.au, e.statut])).toEqual([
      [11, 1, "Étape 1", "2027-01-04", "2027-01-17", "en_cours"], [12, 2, "Étape 2", "2027-01-18", "2027-01-31", "a_venir"], [13, 3, "Étape 3", "2027-02-01", "2027-02-28", "a_venir"],
    ]);
  });
  it("une étape pas encore ouverte : ses tâches ont une semaine et aucun numéro", () => {
    const [, , e3] = lire();
    expect(e3.taches).toEqual(expect.arrayContaining([{ id: null, titre: "signer", quand: { semaine: "2027-02-01" }, faite: false, cle: "signer|etape" }]));
    expect(e3.taches.every((t) => t.id === null && t.quand.semaine && !t.quand.jour)).toBe(true);
  });
  it("créée : son jour et son heure réels ; cochée : le jour où elle l'a été", () => {
    const t = lire()[0].taches;
    expect(t.find((x) => x.cle === "offre|etape")).toEqual({ id: 2, titre: "Écrire l'offre", quand: { jour: "2027-01-15", heure: "10:00" }, faite: false, cle: "offre|etape" });
    expect(t.find((x) => x.cle === "liste|etape")).toEqual({ id: 1, titre: "Lister 30 marques", quand: { jour: "2027-01-05" }, faite: true, cle: "liste|etape" });
  });
  it("la somme des étapes est exactement le compte de la mise en place", () => {
    for (const placees of [base.placees, new Map([...base.placees, ["relances|2027-01-14", placee({ noeud: "relances", completed: true, completedAt: "2027-01-14" })], ["relances|2027-01-15", placee({ noeud: "relances" })]])] as Map<string, TachePlacee>[]) {
      const l = lire({ placees });
      const mep = miseEnPlace({ photo: PHOTO, taches: tachesDuCompte(placees), aCote: 0, aujourdhui: base.aujourdhui, vacances: base.vacances, etapeOuverte: 1 });
      expect(l.reduce((n, e) => n + e.faites, 0)).toBe(mep.faites);
      expect(l.reduce((n, e) => n + e.total, 0)).toBe(mep.total);
      expect(l.every((e) => e.taches.length === e.total)).toBe(true);
    }
  });
  it("une répétition se lit dans l'étape où elle tombe, même si le geste a commencé avant", () => {
    const l = lire();
    expect(l[0].taches.filter((t) => t.cle.startsWith("relances")).map((t) => t.cle)).toEqual(["relances|2027-01-06", "relances|2027-01-13"]);
    expect(l[1].taches.map((t) => t.cle)).toContain("relances|2027-01-20");
    expect(l[2].taches.map((t) => t.cle)).toContain("relances|2027-02-03");
  });
  it("étape finie en avance : la répétition encore ouverte passe dans l'étape en cours", () => {
    const l = lire({ etapes: etapes("completed", "active", "locked") });
    expect(l[0].statut).toBe("faite");
    expect(l[1].taches.find((t) => t.id === 4)).toBeTruthy();
  });
  it("retirée du plan, ou répétition tombée pendant des vacances : elle n'est plus là", () => {
    const l = lire({ photo: PHOTO.map((i) => (i.cle === "offre|etape" ? { ...i, retiree: true as const } : i)), vacances: new Set(["2027-01-20"]) });
    const cles = l.flatMap((e) => e.taches.map((t) => t.cle));
    expect(cles).not.toContain("offre|etape");
    expect(cles).not.toContain("relances|2027-01-20");
  });
  it("découpée : la partie à faire maintenant, avec son titre", () => {
    const l = lire({ placees: new Map([["liste|etape", placee({ id: 1, jour: "2027-01-20", porteur: 9, parties: [8, 9], suite: { id: 8, titre: "Lister (2/3)", jour: "2027-01-15", heure: null } })]]) });
    expect(l[0].taches.find((t) => t.cle === "liste|etape")).toMatchObject({ id: 8, titre: "Lister (2/3)", quand: { jour: "2027-01-15" } });
  });
  it("un plan sans étape enregistrée ne casse pas", () => {
    expect(lire({ jalons: [], etapes: [] }).map((e) => [e.id, e.statut])).toEqual([[null, "a_venir"], [null, "a_venir"], [null, "a_venir"]]);
  });
});

describe("tachesEnRetard", () => {
  const retard = (o: Partial<typeof base> = {}) => tachesEnRetard({ ...base, ...o });
  it("rangée alors que la personne lui avait choisi un jour à venir : jamais comptée « à replacer »", () => {
    const placees = new Map([["liste|etape", placee({ id: 1, jour: "2027-01-20", jourChoisi: "2027-01-20", archivee: true })], ["offre|etape", placee({ id: 2, jour: "2027-01-11", archivee: true })]]);
    expect(retard({ placees }).map((t) => [t.id, t.aReplacer])).toEqual([[1, false], [2, true]]);
  });
  it("prévues avant aujourd'hui et pas cochées, avec le jour où elles sont maintenant", () => {
    expect(retard()).toEqual([
      { cle: "offre|etape", id: 2, titre: "Écrire l'offre", jour: "2027-01-15", archivee: false, jourChoisi: null, prevue: "2027-01-11", aReplacer: false },
      { cle: "relances|2027-01-13", id: 4, titre: "Relances", jour: "2027-01-13", archivee: false, jourChoisi: null, prevue: "2027-01-13", aReplacer: true },
    ]);
  });
  it("rangée par la reprise : à replacer", () => {
    const placees = new Map([...base.placees, ["offre|etape", placee({ id: 2, jour: "2027-01-12", archivee: true })]] as [string, TachePlacee][]);
    expect(retard({ placees }).find((t) => t.id === 2)).toMatchObject({ archivee: true, aReplacer: true });
  });
  it("une répétition faite un autre jour compte : pas de retard en trop", () => {
    const placees = new Map([...base.placees, ["relances|2027-01-13", placee({ id: 4, noeud: "relances", jour: "2027-01-13" })], ["relances|2027-01-12", placee({ noeud: "relances", completed: true, completedAt: "2027-01-12" })]] as [string, TachePlacee][]);
    expect(retard({ placees }).map((t) => t.cle)).toEqual(["offre|etape"]);
  });
  it("celles d'une étape pas ouverte n'y sont pas : il n'y a rien à replacer", () => {
    expect(retard({ aujourdhui: "2027-02-10" }).some((t) => t.cle === "devis|etape")).toBe(false);
  });
  it("étape close par la personne : ce qu'elle a laissé n'est pas en retard, mais ne disparaît pas du compte", () => {
    const placees = new Map([...base.placees, ["offre|etape", placee({ id: 2, archivee: true })], ["relances|2027-01-13", placee({ id: 4, noeud: "relances", archivee: true })]] as [string, TachePlacee][]);
    const o = { placees, etapes: etapes("completed", "active", "locked"), aujourdhui: "2027-01-18" };
    expect(retard(o)).toEqual([]);
    expect(tachesLaissees({ ...base, ...o })).toBe(2);
    const l = lire(o);
    expect(l[0]).toMatchObject({ statut: "faite", faites: 2, total: 4 });
    expect(l[0].taches.some((t) => t.retard)).toBe(false);
    expect(tachesLaissees({ ...base, ...o, etapes: base.etapes })).toBe(0);
  });
  it("une étape close en avance : ce qui n'était pas encore dû n'est pas compté comme laissé", () => {
    expect(tachesLaissees({ ...base, etapes: etapes("completed", "active", "locked"), aujourdhui: "2027-01-05", placees: new Map() })).toBe(1);
  });
  it("à l'écran, seul ce qui est à replacer est marqué en retard", () => {
    const t = lire()[0].taches;
    expect(t.find((x) => x.id === 4)?.retard).toBe(true);
    expect(t.find((x) => x.id === 2)?.retard).toBeUndefined();
  });
});

describe("compterACote", () => {
  it("les tâches cochées pour ce but hors du plan, relances nées d'une autre tâche comprises", () => {
    const l = [
      { actionData: null }, { actionData: { planId: 9, cle: "dec|4|relances|3", noeud: "relances" } },
      { actionData: { planId: 9, cle: "liste|etape", noeud: "liste" } }, { actionData: { planId: 9, cle: "relances|2027-01-14", noeud: "relances" } },
      { actionData: { planId: 9, partieDe: { cle: "offre|etape", rang: 1, sur: 2 } } }, { actionData: { clesAbsorbees: [{ planId: 9, cle: "offre|etape" }] } },
      { actionData: { planId: 7, cle: "liste|etape", noeud: "liste" } },
    ];
    expect(compterACote(l, 9, PHOTO)).toBe(3);
  });
});

describe("prochaineTache", () => {
  it("la plus proche encore à faire, aujourd'hui compris", () => {
    expect(prochaineTache(lire(), "2027-01-14")).toEqual({ titre: "Écrire l'offre", jour: "2027-01-15", heure: "10:00" });
    expect(prochaineTache(lire(), "2027-01-16")).toBeNull();
  });
});

describe("dateProposee", () => {
  const phases = [{ numero: 1, debut: "2027-01-01", fin: "2027-01-31" }, { numero: 2, debut: "2027-02-01", fin: "2027-04-30" }];
  const o = { echeance: "2027-04-30", suggeree: null, phases, ouverte: 1, aujourdhui: "2027-02-10" };
  it("celle que la reprise suggère déjà, si elle est plus loin", () => {
    expect(dateProposee({ ...o, suggeree: "2027-05-21" })).toBe("2027-05-21");
    expect(dateProposee({ ...o, suggeree: "2027-04-01" })).toBe("2027-05-14");
  });
  it("sinon la fin plus le retard de l'étape, en semaines entières, une au moins", () => {
    expect(dateProposee(o)).toBe("2027-05-14"); // 10 jours de retard : deux semaines
    expect(dateProposee({ ...o, aujourdhui: "2027-01-20" })).toBe("2027-05-07");
  });
});

describe("titreCourt", () => {
  it("un titre fait de plusieurs tâches perd ses parenthèses", () => {
    expect(titreCourt("Liste de 30 marques cibles · Offre d'entrée à faible risque (essai, mission courte) · Vitrine de 2 ou 3 preuves (projets spec compris)"))
      .toBe("Liste de 30 marques cibles · Offre d'entrée à faible risque · Vitrine de 2 ou 3 preuves");
  });
  it("un titre simple, ou écrit par la personne, reste tel quel", () => {
    expect(titreCourt("Écrire aux marques (les 15 premières)")).toBe("Écrire aux marques (les 15 premières)");
    expect(titreCourt("Tourner · (essai)")).toBe("Tourner · (essai)");
  });
});
