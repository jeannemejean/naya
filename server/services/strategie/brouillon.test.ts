import { describe, expect, it, vi } from "vitest";
import type { Brouillon } from "@shared/strategie/types";
vi.mock("./brouillon-deps", () => ({ depsBrouillon: {} }));
import { ecrireBrouillon, faconsDuBrouillon, ouvrirBrouillon, ouvrirSuite, planDuBrouillon, type DepsBrouillon } from "./brouillon";
import { occupeParSemaine } from "./libre";

const AUJ = new Date("2027-01-22T09:00:00Z");
const but = (id: number, o = {}) => ({ id, title: `But ${id}`, status: "active", dueDate: null as Date | null, ...o });
const deps = (o: Partial<DepsBrouillon> = {}) => {
  const lignes: any[] = [];
  const d = {
    projetAMoi: async () => true, enCours: async () => null, brouillon: async () => lignes[0] ?? null,
    objectifs: async () => [but(1, { dueDate: new Date("2027-05-10T10:00:00Z") }), but(2), but(3, { status: "paused" }), but(4, { status: "completed" })],
    inserer: vi.fn(async (s: any) => { if (lignes.length) return null; lignes.push({ id: 7, ...s }); return lignes[0]; }),
    lire: async (_u: string, id: number) => lignes.find((l) => l.id === id) ?? null,
    proposer: vi.fn(async () => [{ titre: "Écrire", complement: "", source: "naya" as const, noeuds: null }, { titre: "Tourner", complement: "", source: "naya" as const, noeuds: null }, { titre: "Aller voir", complement: "", source: "naya" as const, noeuds: null }]),
    preparer: vi.fn(async () => ({ plan: { id: "p" }, pour: "x", retirees: ["b"], horsPlan: [{ noeud: "b", titre: "Écrire l'offre" }], photo: [{}, {}], etapes: [], outils: [], minutes: 200, depasse: false, tropCourte: null, remplace: 2 }) as any),
    libres: async () => 6,
    maj: vi.fn(async (id: number, _u: string, c: any) => Object.assign(lignes.find((l) => l.id === id), c)), ...o,
  };
  return d as DepsBrouillon & { inserer: any; maj: any; proposer: any; preparer: any };
};

describe("ouvrirBrouillon", () => {
  it("reprend un objectif du projet, sa date, et met les autres actifs en attente", async () => {
    const r = await ouvrirBrouillon("u", 15, AUJ, deps());
    expect(r).toMatchObject({ ok: true, id: 7, brouillon: { etape: 1, goalId: 1, but: "But 1", echeance: "2027-05-10", attente: [2], mesure: null, cible: null } });
  });
  it("sans objectif : une page blanche, sans erreur", async () => {
    expect(await ouvrirBrouillon("u", 15, AUJ, deps({ objectifs: async () => [] }))).toMatchObject({ ok: true, brouillon: { goalId: null, but: "", echeance: null, attente: [] } });
  });
  it("un objectif demandé passe devant ; une date passée ne se reprend pas ; un objectif en attente peut être choisi", async () => {
    expect(await ouvrirBrouillon("u", 15, AUJ, deps(), 3)).toMatchObject({ brouillon: { goalId: 3, but: "But 3", attente: [1, 2] } });
    expect(await ouvrirBrouillon("u", 15, AUJ, deps({ objectifs: async () => [but(1, { dueDate: new Date("2026-11-01T10:00:00Z") }), but(2)] }))).toMatchObject({ brouillon: { goalId: 2, echeance: null } });
    expect(await ouvrirBrouillon("u", 15, AUJ, deps(), 99)).toMatchObject({ ok: false, code: "but_inconnu" });
  });
  it("projet d'un autre compte : introuvable", async () => {
    expect(await ouvrirBrouillon("u", 15, AUJ, deps({ projetAMoi: async () => false }))).toMatchObject({ ok: false, status: 404 });
  });
  it("ouvert puis quitté sans rien répondre : il suit les objectifs du projet", async () => {
    const d = deps(); await ouvrirBrouillon("u", 15, AUJ, d);
    d.objectifs = async () => [but(8)];
    expect(await ouvrirBrouillon("u", 15, AUJ, d)).toMatchObject({ id: 7, brouillon: { goalId: 8, but: "But 8", attente: [] } });
    await ecrireBrouillon("u", 7, { mesure: "clients" }, d); d.objectifs = async () => [but(9)];
    expect(await ouvrirBrouillon("u", 15, AUJ, d)).toMatchObject({ brouillon: { goalId: 8 } });
  });
  it("deux clics : le même brouillon, avec ses réponses ; une stratégie en cours : refus", async () => {
    const d = deps(); await ouvrirBrouillon("u", 15, AUJ, d);
    await ecrireBrouillon("u", 7, { but: "Signer", mesure: "clients" }, d);
    expect(await ouvrirBrouillon("u", 15, AUJ, d)).toMatchObject({ id: 7, brouillon: { but: "Signer" } });
    expect(d.inserer).toHaveBeenCalledTimes(1);
    expect(await ouvrirBrouillon("u", 15, AUJ, deps({ enCours: async () => ({ id: 3 }) as any }))).toMatchObject({ ok: false, code: "deja_en_cours" });
  });
});

describe("ouvrirSuite : après une conclusion", () => {
  const FACON = { titre: "Écrire à 15 marques", complement: "avec une offre", source: "methode" as const, noeuds: ["x"] };
  const passee = (o = {}) => ({ id: 3, userId: "u", projectId: 15, statut: "conclue", goalId: 3, but: "Signer 3 clients", mesure: "clients", unite: "", cible: 3, heuresSemaine: 6, facon: FACON, poseeLe: "2026-10-22", echeance: "2027-01-22", echeanceInitiale: "2027-01-14", verdict: "partie", bilan: { valeur: 2, cible: 3 }, ...o });
  const avec = (o = {}, d = {}) => { const x = deps(d), lire = x.lire; x.lire = async (u, id) => (id === 3 ? (passee(o) as any) : lire(u, id)); return x; };
  it("continuer : même but, même chiffre, même façon, même durée ; un nouveau but quand l'ancien est tenu", async () => {
    const r = await ouvrirSuite("u", 15, 3, true, AUJ, avec());
    expect(r).toMatchObject({ ok: true, brouillon: { etape: 1, goalId: null, but: "Signer 3 clients", mesure: "clients", cible: 3, heures: 6, echeance: "2027-04-16", facons: [FACON], garder: FACON, choix: 0, attente: [1, 2], plan: null } });
  });
  it("continuer après un échec : le même objectif reprend", async () => {
    expect(await ouvrirSuite("u", 15, 3, true, AUJ, avec({ verdict: "arretee" }))).toMatchObject({ brouillon: { goalId: 3, attente: [1, 2] } });
  });
  it("une façon écrite par elle reste la sienne ; un but déjà dépassé demande un nouveau chiffre", async () => {
    const toi = { titre: "Animer un atelier", complement: "", source: "toi" as const, noeuds: null };
    const r = await ouvrirSuite("u", 15, 3, true, AUJ, avec({ facon: toi, bilan: { valeur: 4 } }));
    expect(r).toMatchObject({ brouillon: { choix: "toi", idee: "Animer un atelier", facons: [], cible: null } }); expect((r as any).brouillon.garder).toBeUndefined();
  });
  it("essayer autre chose après un échec : le même but, aucune façon reprise ; après une réussite : l'objectif suivant", async () => {
    expect(await ouvrirSuite("u", 15, 3, false, AUJ, avec({ verdict: "echouee" }))).toMatchObject({ brouillon: { goalId: 3, but: "Signer 3 clients", mesure: "clients", cible: 3, facons: [], choix: null } });
    expect(await ouvrirSuite("u", 15, 3, false, AUJ, avec({ verdict: "reussie" }))).toMatchObject({ brouillon: { goalId: 1, but: "But 1", mesure: null, facons: [] } });
  });
  it("sans chiffre à mesurer (plan repris) : la page s'ouvre quand même sur ce but, pas sur un autre", async () => {
    const d = avec({ verdict: "arretee", mesure: null, cible: null, facon: null }); await ouvrirSuite("u", 15, 3, true, AUJ, d);
    expect(await ouvrirBrouillon("u", 15, AUJ, d)).toMatchObject({ id: 7, brouillon: { goalId: 3, but: "Signer 3 clients", suite: 3 } });
  });
  it("les réponses déjà données ne sont pas écrasées ; une stratégie d'ailleurs, ou encore en cours : refus", async () => {
    const d = avec(); await ouvrirBrouillon("u", 15, AUJ, d); await ecrireBrouillon("u", 7, { but: "Autre", mesure: "main" }, d);
    expect(await ouvrirSuite("u", 15, 3, true, AUJ, d)).toMatchObject({ id: 7, brouillon: { but: "Autre" } });
    expect(await ouvrirSuite("u", 15, 3, true, AUJ, avec({ projectId: 16 }))).toMatchObject({ ok: false, status: 404 });
    expect(await ouvrirSuite("u", 15, 3, true, AUJ, avec({ statut: "en_cours" }))).toMatchObject({ ok: false });
  });
  it("un brouillon d'avant cette conclusion (annulée puis refaite) laisse la place", async () => {
    const d = avec({ updatedAt: new Date("2027-01-22T08:00:00Z") }), dater = async (iso: string) => { (await d.brouillon("u", 15) as any).updatedAt = new Date(iso); };
    await ouvrirBrouillon("u", 15, AUJ, d); await ecrireBrouillon("u", 7, { but: "Ancien", mesure: "main" }, d);
    await dater("2027-01-22T08:30:00Z"); expect(await ouvrirSuite("u", 15, 3, true, AUJ, d)).toMatchObject({ brouillon: { but: "Ancien" } });
    await dater("2027-01-22T07:30:00Z"); expect(await ouvrirSuite("u", 15, 3, true, AUJ, d)).toMatchObject({ id: 7, brouillon: { but: "Signer 3 clients" } });
  });
  it("un chiffre qu'elle donne elle-même repart d'où il en est", async () => {
    expect(await ouvrirSuite("u", 15, 3, true, AUJ, avec({ mesure: "main", unite: "devis", bilan: { valeur: 2 } }))).toMatchObject({ brouillon: { depart: 2, cible: 3 } });
    expect(await ouvrirSuite("u", 15, 3, true, AUJ, avec())).toMatchObject({ brouillon: { depart: null } });
  });
  it("les nouvelles façons s'ajoutent à celle qu'elle garde, qui reste la première", async () => {
    const d = avec(); await ouvrirSuite("u", 15, 3, true, AUJ, d);
    const r = await faconsDuBrouillon("u", 7, AUJ, d);
    expect(r.ok && r.brouillon.facons.map((f) => f.titre)).toEqual(["Écrire à 15 marques", "Écrire", "Tourner"]); expect(r.ok && r.brouillon.choix).toBe(0);
  });
});

describe("ecrireBrouillon", () => {
  it("garde le reste ; changer d'objectif change ce qui attend", async () => {
    const d = deps(); await ouvrirBrouillon("u", 15, AUJ, d);
    await ecrireBrouillon("u", 7, { cible: 3, mesure: "clients" }, d);
    const r = await ecrireBrouillon("u", 7, { goalId: 2 }, d);
    expect(r).toMatchObject({ ok: true, brouillon: { cible: 3, mesure: "clients", goalId: 2, attente: [1] } });
  });
  it("une stratégie déjà posée ne s'écrit plus comme un brouillon", async () => {
    const d = deps({ lire: async () => ({ id: 7, statut: "en_cours", brouillon: null }) as any });
    expect(await ecrireBrouillon("u", 7, { cible: 3 }, d)).toMatchObject({ ok: false, code: "pas_un_brouillon" });
  });
});

describe("faconsDuBrouillon", () => {
  const pret = async (o = {}) => { const d = deps(o); await ouvrirBrouillon("u", 15, AUJ, d); await ecrireBrouillon("u", 7, { but: "Signer 3 clients", mesure: "clients", cible: 3, echeance: "2027-04-30" }, d); return d; };
  it("garde les façons, conseille la première, propose des heures d'après le temps libre", async () => {
    const d = await pret(), r = await faconsDuBrouillon("u", 7, AUJ, d);
    expect(r).toMatchObject({ ok: true, libres: 6, brouillon: { choix: 0, heures: 5, facons: [{ titre: "Écrire" }, { titre: "Tourner" }, {}] } });
  });
  it("sans changement du but, l'IA n'est pas rappelée ; but changé : nouvelles façons, choix et plan oubliés", async () => {
    const d = await pret(); await faconsDuBrouillon("u", 7, AUJ, d);
    await ecrireBrouillon("u", 7, { choix: 1, cible: 4, echeance: "2027-05-30" }, d);
    await planDuBrouillon("u", 7, AUJ, d);
    expect(await faconsDuBrouillon("u", 7, AUJ, d)).toMatchObject({ brouillon: { choix: 1 } });
    expect(d.proposer).toHaveBeenCalledTimes(1);
    await ecrireBrouillon("u", 7, { but: "Gagner 500 abonnés" }, d);
    expect(await faconsDuBrouillon("u", 7, AUJ, d)).toMatchObject({ brouillon: { choix: 0, plan: null, retirees: [] } });
    expect(d.proposer).toHaveBeenCalledTimes(2);
  });
  it("une réponse écrite pendant que Naya cherche n'est pas perdue", async () => {
    const d = await pret(), trois = d.proposer.getMockImplementation();
    d.proposer.mockImplementation(async () => { await ecrireBrouillon("u", 7, { choix: "toi", idee: "Tourner des Reels", heures: 8 }, d); return trois(); });
    expect(await faconsDuBrouillon("u", 7, AUJ, d)).toMatchObject({ brouillon: { choix: "toi", idee: "Tourner des Reels", heures: 8, facons: [{}, {}, {}] } });
  });
  it("moins de trois façons : la prochaine visite réessaie", async () => {
    const d = await pret({ proposer: vi.fn(async () => [{ titre: "Écrire", complement: "", source: "methode", noeuds: ["a"] }]) });
    await faconsDuBrouillon("u", 7, AUJ, d); await faconsDuBrouillon("u", 7, AUJ, d);
    expect(d.proposer).toHaveBeenCalledTimes(2);
  });
  it("but incomplet, ou IA en panne : dit pourquoi, sans rien écrire", async () => {
    const vide = deps({ objectifs: async () => [] }); await ouvrirBrouillon("u", 15, AUJ, vide);
    expect(await faconsDuBrouillon("u", 7, AUJ, vide)).toMatchObject({ ok: false, status: 400, code: "but_vide" });
    const d = await pret({ proposer: vi.fn(async () => ({ erreur: "ia_bloquee" as const })) });
    expect(await faconsDuBrouillon("u", 7, AUJ, d)).toMatchObject({ ok: false, status: 429, code: "ia_bloquee" });
  });
});

describe("planDuBrouillon", () => {
  it("garde le plan et rend un aperçu léger", async () => {
    const d = deps(); await ouvrirBrouillon("u", 15, AUJ, d);
    await ecrireBrouillon("u", 7, { but: "Signer 3 clients", mesure: "clients", cible: 3, echeance: "2027-04-30", choix: "toi", idee: "Écrire" }, d);
    const r = await planDuBrouillon("u", 7, AUJ, d);
    expect(r).toEqual({ ok: true, apercu: { etapes: [], taches: 2, minutes: 200, depasse: false, tropCourte: null, remplace: 2, outils: [], retirees: [{ noeud: "b", titre: "Écrire l'offre" }] } });
    expect(d.maj.mock.calls.at(-1)![2].brouillon).toMatchObject({ plan: { id: "p" }, planPour: "x", retirees: ["b"] });
  });
  it("pas de façon, ou pas de plan : dit pourquoi", async () => {
    const d = deps({ preparer: vi.fn(async () => ({ erreur: "indisponible" as const })) }); await ouvrirBrouillon("u", 15, AUJ, d);
    await ecrireBrouillon("u", 7, { but: "Signer", mesure: "clients", cible: 3, echeance: "2027-04-30" }, d);
    expect(await planDuBrouillon("u", 7, AUJ, d)).toMatchObject({ ok: false, status: 502, code: "indisponible" });
  });
});

describe("occupeParSemaine", () => {
  it("les quatre semaines passées, sans celles du projet ni les vacances", () => {
    const t = (jour: string, projectId: number | null, minutes: number | null = 60) => ({ jour, projectId, minutes });
    const s = occupeParSemaine({ taches: [t("2027-01-12", 3), t("2027-01-13", 15), t("2027-01-14", null, null), t("2026-12-23", 3, 90)], projectId: 15, aujourdhui: "2027-01-22", minutesParJour: 300, ouvre: (j) => j !== "2027-01-15", vacances: new Set() });
    expect(s).toHaveLength(4);
    expect(s.map((x) => x.occupe)).toEqual([90, 0, 0, 105]);
    expect(s.at(-1)!.capacite).toBe(300 * 6); // une semaine de 7 jours ouverts, moins le 15
  });
  it("une semaine de vacances ne compte pas ; sans aucune tâche faite, on ne sait pas", () => {
    const base = { projectId: 15, aujourdhui: "2027-01-22", minutesParJour: 300, ouvre: () => true };
    const vacances = new Set(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(occupeParSemaine({ ...base, taches: [{ jour: "2027-01-12", projectId: 3, minutes: 60 }], vacances })).toHaveLength(3);
    expect(occupeParSemaine({ ...base, taches: [{ jour: "2027-01-12", projectId: 15, minutes: 60 }], vacances: new Set() })).toHaveLength(4);
    expect(occupeParSemaine({ ...base, taches: [], vacances: new Set() })).toEqual([]);
  });
});
