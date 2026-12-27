import { describe, expect, it, vi } from "vitest";
import type { Strategie } from "@shared/schema";
import type { ItemPhoto } from "@shared/strategie/types";
import type { SourcesMesures } from "./mesures";
import { vueStrategie, type DepsVue } from "./vue";

vi.mock("./mesures-deps", () => ({ sourcesMesures: {} }));

const maintenant = new Date("2027-01-22T09:00:00Z"); // un vendredi
const item = (cle: string, jour: string, etape = 1): ItemPhoto => ({ noeud: cle.split("|")[0], cle, titre: cle.split("|")[0], etape, jour });
const PHOTO = [item("a|etape", "2027-01-04"), item("b|etape", "2027-01-06"), item("c|etape", "2027-01-08"), item("d|etape", "2027-01-27"), item("e|etape", "2027-03-02", 2)];
const frise = { phases: [{ numero: 1, debut: "2027-01-04", fin: "2027-01-31", etapes: [], leviers: [] }, { numero: 2, debut: "2027-02-01", fin: "2027-03-31", etapes: [], leviers: [] }] } as any;
const st = (o: Partial<Strategie> = {}): Strategie => ({
  id: 5, userId: "u", projectId: 1, goalId: 40, planId: 4, statut: "en_cours", but: "Signer 3 nouveaux clients", mesure: "clients", unite: "", depart: 2, cible: 3,
  echeance: "2027-03-31", echeanceInitiale: "2027-03-31", facon: { titre: "Écrire à des marques", complement: "en écrivant à des marques", source: "methode", noeuds: null },
  heuresSemaine: 6, arretDate: "2027-02-15", arretMesure: "rendez_vous", arretSeuil: 3, arretInitial: "2027-02-15", attente: [42], reference: PHOTO, rattrapage: null, releves: [],
  changements: [], annulation: null, brouillon: null, poseeLe: "2027-01-04", conclueLe: null, verdict: null, lecon: null, bilan: null, createdAt: null, updatedAt: null, ...o,
} as Strategie);
const placee = (id: number, o = {}) => ({ id, completed: false, completedAt: null, titre: `T${id}`, noeud: "n", archivee: false, jour: "2027-01-25", jourChoisi: null, ...o });
const mesures: SourcesMesures = {
  aDesProspects: async () => true, signes: async () => 3, reponses: async () => 6, messagesPartis: async () => 45, postsPublies: async () => 0,
  nomsProspects: async () => ["Studio Lune"], agenda: async () => [{ titre: "Point Studio Lune", at: new Date("2027-01-12T10:00:00Z") }], releves: async () => [], comptes: async () => [],
};
const deps = (o: Partial<DepsVue> = {}, strategies: Strategie[] = [st()]): DepsVue => ({
  projet: async (_u, id) => (id === 1 ? { id: 1, name: "Agence", client: false, principal: true, enPause: false, enPauseDepuis: null, campagnesArretees: 0 } : null),
  strategies: async () => strategies,
  objectifs: async () => [
    { id: 40, title: "Signer 3 nouveaux clients", status: "active", createdAt: new Date("2026-12-01T00:00:00Z"), etapes: 2 },
    { id: 42, title: "Refaire le site", status: "paused", createdAt: new Date("2026-11-02T00:00:00Z"), etapes: 0 },
    { id: 43, title: "Lancer une formation", status: "active", createdAt: new Date("2026-11-03T00:00:00Z"), etapes: 3 },
    { id: 44, title: "Vieux but", status: "completed", createdAt: null, etapes: 0 },
  ],
  plan: async () => ({ frise, jalons: [{ phase: 1, milestoneId: 11 }, { phase: 2, milestoneId: 12 }] }),
  etapes: async () => [{ id: 11, title: "Écrire", status: "active", order: 0, completedAt: null }, { id: 12, title: "Signer", status: "locked", order: 1, completedAt: null }],
  placees: async () => new Map([
    ["a|etape", placee(1, { completed: true, completedAt: "2027-01-05" })], ["b|etape", placee(2, { jour: "2027-01-06" })], ["c|etape", placee(3, { archivee: true, jour: "2027-01-08" })],
    ["d|etape", placee(4, { jour: "2027-01-27", heure: "10:00" })],
  ]) as any,
  cocheesDuBut: async () => [{ actionData: null }, { actionData: { planId: 4, cle: "a|etape" } }],
  autresPlans: async () => [{ id: 43, titre: "Lancer une formation" }],
  vacances: async () => new Set<string>(),
  dernierMouvement: async () => "2027-01-20",
  mesures, ...o,
});
const lire = async (o: Partial<DepsVue> = {}, s?: Strategie[]) => (await vueStrategie("u", 1, maintenant, deps(o, s)))!;

describe("vueStrategie : en cours", () => {
  it("les deux chiffres, l'état et son geste", async () => {
    const v = await lire();
    expect(v).toMatchObject({
      statut: "en_cours", aujourdhui: "2027-01-22", miseEnPlace: { faites: 1, total: 5, prevues: 3, retard: 2, aCote: 1 },
      resultat: { valeur: 1, indisponible: null }, etat: { code: "a_surveiller", geste: "replacer", besoin: true }, phrase: { cle: "a_surveiller", valeurs: { n: 2 } }, aReplacer: 2,
    });
    expect(v.resultat!.part).toBeCloseTo(1 / 3);
    expect(v.strategie).toMatchObject({ id: 5, but: "Signer 3 nouveaux clients", cible: 3, arret: { date: "2027-02-15", seuil: 3, valeur: 1 }, annulable: null });
    expect(v.avant).toEqual([{ cle: "messages", valeur: 45, attendu: null }, { cle: "reponses", valeur: 6, attendu: null }, { cle: "rendez_vous", valeur: 1, attendu: null }]);
    expect(v.etapes.map((e) => [e.statut, e.faites, e.total])).toEqual([["en_cours", 1, 4], ["a_venir", 0, 1]]);
    expect(v.etapes[1].taches[0]).toMatchObject({ id: null, quand: { semaine: "2027-03-01" } });
  });
  it("un projet en pause : la page le sait, avec la date et les campagnes que la pause a arrêtées", async () => {
    const projet = async () => ({ id: 1, name: "Agence", client: false, principal: true, enPause: true, enPauseDepuis: "2027-01-10", campagnesArretees: 2 });
    expect((await lire({ projet })).pause).toEqual({ depuis: "2027-01-10", campagnes: 2 });
    expect((await lire()).pause).toBeNull();
  });
  it("une façon par messages sans campagne : la page le sait ; avec une campagne, ou sans messages, non", async () => {
    const parMessages = { phases: [{ ...frise.phases[0], leviers: [{ id: "x", module: "prospection" }] }, frise.phases[1]] } as any;
    const jalons = [{ phase: 1, milestoneId: 11 }, { phase: 2, milestoneId: 12 }];
    expect((await lire({ plan: async () => ({ frise: parMessages, jalons, campagnes: 0 }) })).campagneAttendue).toBe(true);
    expect((await lire({ plan: async () => ({ frise: parMessages, jalons, campagnes: 2 }) })).campagneAttendue).toBe(false);
    expect((await lire()).campagneAttendue).toBe(false);
  });
  it("en retard mais déjà replacées par la nuit : une phrase, pas de bouton, rien à faire", async () => {
    const v = await lire({ placees: async () => new Map([["a|etape", placee(1, { completed: true, completedAt: "2027-01-05" })], ["b|etape", placee(2)], ["c|etape", placee(3, { jour: "2027-01-28" })]]) as any });
    expect(v.etat).toMatchObject({ code: "a_surveiller", geste: "ouvrir", besoin: false });
    expect(v.phrase).toEqual({ cle: "a_surveiller_replacees", valeurs: { n: 2, jusquau: "2027-01-28" } });
  });
  it("une partie déjà replacée : la phrase et le bouton parlent du même nombre", async () => {
    const v = await lire({ placees: async () => new Map([["a|etape", placee(1, { jour: "2027-01-05" })], ["b|etape", placee(2, { jour: "2027-01-12" })], ["c|etape", placee(3, { jour: "2027-01-28" })]]) as any });
    expect(v.aReplacer).toBe(2);
    expect(v.phrase).toEqual({ cle: "a_surveiller_partie", valeurs: { n: 3, reste: 2 } });
  });
  it("en retard sans rien à replacer (l'étape s'est ouverte tard) : décaler la suite", async () => {
    const v = await lire({ placees: async () => new Map() });
    expect(v.etat).toMatchObject({ code: "a_surveiller", geste: "decaler", besoin: true });
    expect(v.phrase).toEqual({ cle: "a_surveiller_bloquee", valeurs: { n: 3 } });
    expect(v.strategie!.dateProposee! > v.strategie!.echeance).toBe(true);
    expect((await lire()).strategie!.dateProposee).toBeNull();
  });
  it("étape passée à la suite : ce qu'elle a laissé n'alerte plus", async () => {
    const etapes = async () => [{ id: 11, title: "Écrire", status: "completed", order: 0, completedAt: new Date("2027-01-21T10:00:00Z") }, { id: 12, title: "Signer", status: "active", order: 1 }];
    const v = await lire({ etapes });
    expect(v.miseEnPlace).toMatchObject({ faites: 1, total: 5, prevues: 3, laissees: 2, retard: 0 });
    expect(v.etat.code).toBe("en_bonne_voie");
  });
  it("dans le rythme : la prochaine tâche", async () => {
    const faite = (id: number) => placee(id, { completed: true, completedAt: "2027-01-08" });
    const v = await lire({ placees: async () => new Map([["a|etape", faite(1)], ["b|etape", faite(2)], ["c|etape", faite(3)], ["d|etape", placee(4, { jour: "2027-01-27", heure: "10:00" })]]) as any });
    expect(v.etat.code).toBe("en_bonne_voie");
    expect(v.phrase).toEqual({ cle: "prochaine", valeurs: { titre: "T4", jour: "2027-01-27", heure: "10:00" } });
  });
  it("plan repris au premier jour : à compléter, avec ce que Naya voit et les mesures possibles", async () => {
    const v = await lire({}, [st({ mesure: null, cible: null, depart: null, arretDate: null, arretSeuil: null, arretMesure: null })]);
    expect(v).toMatchObject({ etat: { code: "a_completer" }, aCompleter: { signesVus: 3 }, resultat: null, strategie: { arret: null } });
    expect(v.mesures.map((m) => m.mesure)).toContain("clients");
  });
  it("une source en panne ne bloque pas la page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const v = await lire({ mesures: { ...mesures, signes: async () => { throw new Error("panne"); } } });
    expect(v.resultat).toMatchObject({ valeur: null, indisponible: "lecture", part: 0 });
    expect(v.miseEnPlace!.faites).toBe(1);
  });
  it("ce qui attend : les autres objectifs, en attente ou encore actifs ; pas ceux qui sont finis", async () => {
    const v = await lire();
    expect(v.attente).toEqual([
      { id: 42, titre: "Refaire le site", actif: false, depuis: "2027-01-04", etapes: 0 }, { id: 43, titre: "Lancer une formation", actif: true, depuis: "2026-11-03", etapes: 3 },
    ]);
    expect(v.autresPlans).toEqual([{ id: 43, titre: "Lancer une formation" }]);
  });
  it("l'objectif d'une stratégie échouée ou arrêtée n'attend pas", async () => {
    const v = await lire({}, [st(), st({ id: 3, goalId: 42, statut: "conclue", verdict: "echouee", conclueLe: "2026-12-20", lecon: "L" })]);
    expect(v.attente.map((o) => o.id)).toEqual([43]);
    expect(v.passees).toEqual([expect.objectContaining({ id: 3, verdict: "echouee", au: "2026-12-20", lecon: "L", annulable: false })]);
  });
  it("un brouillon d'avant la dernière conclusion ne passe pas devant « Et maintenant ? »", async () => {
    const b = { etape: 2, mesure: "clients", facons: [], retirees: [], attente: [] } as any, le = (h: string) => new Date(`2027-01-21T${h}:00:00Z`);
    const lignes = (h: string) => [st({ id: 9, statut: "brouillon", brouillon: b, updatedAt: le(h) }), st({ id: 3, goalId: 42, statut: "conclue", verdict: "partie", conclueLe: "2027-01-21", updatedAt: le("10") })];
    expect((await lire({}, lignes("09"))).brouillon).toBeNull(); expect((await lire({}, lignes("11"))).brouillon).toMatchObject({ etape: 2 });
  });
  it("une conclusion s'annule 24 h, tant qu'aucune autre stratégie n'est en cours", async () => {
    const conclue = (jusqua: string) => st({ id: 3, goalId: 42, statut: "conclue", verdict: "partie", conclueLe: "2027-01-21", annulation: { geste: "conclusion", le: "x", jusqua, avant: {} } });
    const demain = "2999-01-01T00:00:00Z";
    expect((await lire({}, [conclue(demain)])).passees[0].annulable).toBe(true);
    expect((await lire({}, [conclue("2020-01-01T00:00:00Z")])).passees[0].annulable).toBe(false);
    expect((await lire({}, [st(), conclue(demain)])).passees[0].annulable).toBe(false);
    const projet = async () => ({ id: 1, name: "Agence", client: false, principal: true, enPause: true, enPauseDepuis: "2027-01-10", campagnesArretees: 0 });
    expect((await lire({ projet }, [conclue(demain)])).passees[0].annulable).toBe(false); // elle relancerait les campagnes
  });
  it("point d'arrêt atteint : la phrase sait de quel chiffre on parle", async () => {
    const v = await lire({}, [st({ arretDate: "2027-01-21" })]);
    expect(v.etat).toMatchObject({ code: "arret_atteint", geste: "conclure" });
    expect(v.phrase).toEqual({ cle: "arret_atteint", valeurs: { valeur: 1, seuil: 3, jour: "2027-01-21", mesure: "rendez_vous", unite: "" } });
  });
  it("en vacances : on ne juge pas", async () => {
    const v = await lire({ vacances: async () => new Set(["2027-01-22", "2027-01-23", "2027-01-24", "2027-02-10"]) });
    expect(v.etat.code).toBe("vacances");
    expect(v.phrase.valeurs).toEqual({ jusquau: "2027-01-24" });
  });
  it("sans nouvelles : les jours de vacances ne comptent pas", async () => {
    const faite = (id: number) => placee(id, { completed: true, completedAt: "2027-01-08" });
    const placees = async () => new Map([["a|etape", faite(1)], ["b|etape", faite(2)], ["c|etape", faite(3)]]) as any;
    expect((await lire({ placees, dernierMouvement: async () => "2027-01-10" })).etat).toMatchObject({ code: "sans_nouvelles", jours: 12 });
    const vacances = async () => new Set(["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14"]);
    expect((await lire({ placees, vacances, dernierMouvement: async () => "2027-01-10" })).joursSansNouvelles).toBe(8);
  });
  it("le dernier geste s'annule tant que son délai court", async () => {
    const annulation = { geste: "modification" as const, le: "2027-01-22T08:00:00Z", jusqua: "2027-01-23T08:00:00Z", avant: {} };
    expect((await lire({}, [st({ annulation })])).strategie!.annulable).toBe("modification");
    expect((await lire({}, [st({ annulation: { ...annulation, jusqua: "2027-01-22T08:30:00Z" } })])).strategie!.annulable).toBeNull();
  });
  it("un plan supprimé : la page s'ouvre encore, avec la photo seule", async () => {
    const v = await lire({ plan: async () => null, placees: async () => new Map() }, [st({ planId: null })]);
    expect(v.miseEnPlace).toMatchObject({ total: 5, faites: 0 });
    expect(v.etapes).toEqual([]);
  });
});

describe("vueStrategie : rien en cours", () => {
  it("aucune stratégie, un objectif : à poser", async () => {
    const v = await lire({}, []);
    expect(v).toMatchObject({ statut: "aucune", etat: { code: "a_poser", besoin: true }, phrase: { cle: "a_poser" }, strategie: null, miseEnPlace: null, resultat: null, brouillon: null });
    expect(v.attente.map((o) => o.id)).toEqual([40, 42, 43]);
    expect(v.mesures.length).toBeGreaterThan(0);
  });
  it("compte presque vide : aucun NaN, « Autre chose » comme seule mesure", async () => {
    const vide: SourcesMesures = { ...mesures, aDesProspects: async () => false };
    const v = await lire({ objectifs: async () => [], dernierMouvement: async () => null, mesures: vide }, []);
    expect(v.phrase.cle).toBe("a_poser_sans_but");
    expect(v.mesures.map((m) => m.mesure)).toEqual(["main"]);
    expect(JSON.stringify(v)).not.toMatch(/NaN|Infinity/);
  });
  it("un brouillon : à finir, avec ses réponses et son numéro", async () => {
    const v = await lire({}, [st({ id: 8, statut: "brouillon", brouillon: { etape: 2, but: "Écrire" } as any })]);
    expect(v).toMatchObject({ statut: "brouillon", etat: { code: "a_finir" }, brouillon: { id: 8, etape: 2, but: "Écrire" } });
  });
  it("le chiffre de la semaine ne se redemande pas la semaine de la pose : le départ vient d'être donné", async () => {
    const avec = async (poseeLe: string) => (await lire({}, [st({ mesure: "main", unite: "inscrits", depart: 5, cible: 40, releves: [], poseeLe, arretDate: null, arretSeuil: null })])).etat.code;
    expect(await avec("2027-01-04")).toBe("chiffre_attendu");
    expect(await avec("2027-01-20")).not.toBe("chiffre_attendu");
  });
  it("un brouillon ouvert sans aucune réponse : toujours à poser", async () => {
    expect(await lire({}, [st({ id: 8, statut: "brouillon", brouillon: { etape: 1, but: "Écrire", mesure: null } as any })])).toMatchObject({ statut: "brouillon", etat: { code: "a_poser" } });
  });
  it("projet d'un autre compte : rien", async () => {
    expect(await vueStrategie("u", 99, maintenant, deps())).toBeNull();
  });
});
