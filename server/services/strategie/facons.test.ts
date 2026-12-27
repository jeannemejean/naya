import { describe, expect, it, vi } from "vitest";
import type { Brouillon, Facon } from "@shared/strategie/types";
import { BIBLIOTHEQUE } from "../methodes/bibliotheque";
import type { PlanPrepare } from "../methodes/preparer";
vi.mock("./facons-deps", () => ({ depsFacons: {} }));
import { preparerPlanDeFacon, proposerFacons, type DepsFacons } from "./facons";

const MAINTENANT = new Date("2027-01-22T09:00:00Z");
const m = BIBLIOTHEQUE.find((x) => x.facons?.length)!;
const plan = (o: Partial<PlanPrepare> = {}): PlanPrepare => ({ methodeId: m.id, methodeVersion: m.version, provisoire: false, methode: null, pointDeDepart: {}, ajouts: [], reglages: m.leviers.filter((l) => !m.facons![0].noeuds.includes(l.id)).map((l) => ({ id: l.id, actif: false })), echeance: "2027-04-30", echeanceProposee: false, aujourdhui: "2027-01-22", ...o });
const b = (o: Partial<Brouillon> = {}): Brouillon => ({ etape: 2, goalId: 9, but: "Signer 3 clients", mesure: "clients", unite: "", depart: 0, cible: 3, echeance: "2027-04-30", facons: [], choix: 0, idee: "", heures: 5, plan: null, retirees: [], arret: null, attente: [], ...o });
const TROIS = JSON.stringify({ facons: [{ titre: "Publier des analyses", complement: "sur LinkedIn", detail: "Tes posts parlent déjà aux marques." }, { titre: "Demander des recommandations.", complement: "à tes anciens clients", detail: "Deux ont déjà dit oui." }, { titre: "Aller voir les salons", complement: "de ton secteur", detail: "" }] });
const deps = (o: Partial<DepsFacons> = {}) => ({
  demander: vi.fn(async () => TROIS), lecons: vi.fn(async () => [{ but: "Signer 2 clients", facon: "Poster chaque jour", verdict: "echouee" as const, lecon: "Trop de posts, pas assez de messages" }]),
  preparer: vi.fn(async () => plan()), iaBloquee: async () => false, famille: async () => null, ouvre: async () => () => true, vacances: async () => new Set<string>(), etapesOuvertes: async () => 3, ...o,
}) as DepsFacons & { demander: any; preparer: any };

describe("proposerFacons", () => {
  it("but de clients : la méthode documentée d'abord, puis deux de l'IA", async () => {
    const f = (await proposerFacons("u", b(), 15, deps())) as Facon[];
    expect(f.map((x) => [x.titre, x.source])).toEqual([["Écrire à des marques", "methode"], ["Publier des analyses", "naya"], ["Demander des recommandations", "naya"]]);
    expect(f[0].noeuds).toEqual(m.facons![0].noeuds); expect(f[1].noeuds).toBeNull();
  });
  it("la méthode a échoué la dernière fois sur ce projet : elle n'est plus proposée d'abord ; budget épuisé, elle reste là", async () => {
    const lecons = async () => [{ but: "Signer 3 clients", facon: "Écrire à des marques", verdict: "echouee" as const, lecon: "" }], d = deps({ lecons });
    const f = (await proposerFacons("u", b(), 15, d)) as Facon[];
    expect(f.map((x) => x.source)).toEqual(["naya", "naya", "naya"]);
    expect(d.demander.mock.calls[0][0].consigne).toContain("« Écrire à des marques » : échouée.");
    expect(await proposerFacons("u", b(), 15, deps({ lecons, iaBloquee: async () => true }))).toHaveLength(1);
    // Réussie depuis : elle revient.
    expect(((await proposerFacons("u", b(), 15, deps({ lecons: async () => [{ ...(await lecons())[0], verdict: "reussie" as const }, ...(await lecons())] }))) as Facon[])[0].source).toBe("methode");
  });
  it("autre but : trois de l'IA, sans la méthode", async () => {
    const f = (await proposerFacons("u", b({ mesure: "abonnes:12", unite: "Instagram" }), 15, deps())) as Facon[];
    expect(f.map((x) => x.source)).toEqual(["naya", "naya", "naya"]);
  });
  it("les leçons d'avant et le but chiffré sont dans la consigne", async () => {
    const d = deps(); await proposerFacons("u", b(), 15, d);
    const c = d.demander.mock.calls[0][0].consigne;
    for (const x of ["Signer 3 clients", "Poster chaque jour", "Trop de posts, pas assez de messages", "30 avril 2027"]) expect(c).toContain(x);
  });
  it("« Autre chose » qui parle quand même de clients : la méthode est proposée", async () => {
    const f = (await proposerFacons("u", b({ mesure: "main", unite: "contrats" }), 15, deps({ famille: async () => "premier_client" }))) as Facon[];
    expect(f[0].source).toBe("methode");
  });
  it("budget d'IA épuisé : la méthode seule, sinon le refus le dit, sans appel", async () => {
    const d = deps({ iaBloquee: async () => true });
    expect(await proposerFacons("u", b(), 15, d)).toHaveLength(1);
    expect(await proposerFacons("u", b({ mesure: "abonnes:12" }), 15, d)).toEqual({ erreur: "ia_bloquee" });
    expect(d.demander).not.toHaveBeenCalled();
  });
  it("illisible : un nouvel essai, puis la méthode seule si elle existe, sinon indisponible", async () => {
    const d = deps({ demander: vi.fn().mockResolvedValueOnce("désolée").mockResolvedValueOnce(TROIS) });
    expect(await proposerFacons("u", b({ mesure: "main", unite: "ventes" }), 15, d)).toHaveLength(3);
    const nul = () => deps({ demander: vi.fn(async () => { throw new Error("panne"); }) });
    expect(await proposerFacons("u", b(), 15, nul())).toHaveLength(1);
    const e = nul(); expect(await proposerFacons("u", b({ mesure: "main", unite: "ventes" }), 15, e)).toEqual({ erreur: "indisponible" });
    expect(e.demander).toHaveBeenCalledTimes(2);
  });
});

describe("preparerPlanDeFacon", () => {
  const facons: Facon[] = [{ titre: "Écrire à des marques", complement: "", source: "methode", noeuds: m.facons![0].noeuds }];
  it("le plan, ses tâches datées, son temps, et les étapes qu'il remplace", async () => {
    const d = deps(), r = await preparerPlanDeFacon("u", b({ facons }), 15, MAINTENANT, d);
    if ("erreur" in r) throw new Error(r.erreur);
    expect(d.preparer.mock.calls[0][0]).toMatchObject({ userId: "u", projectId: 15, objectifId: 9, titre: "Signer 3 clients" });
    expect(d.preparer.mock.calls[0][2]).toMatchObject({ facon: facons[0], famille: "premier_client", heures: 5, sansAjouts: true });
    expect(r.photo.length).toBeGreaterThan(8); expect(r.photo.every((i) => i.jour >= "2027-01-22")).toBe(true);
    expect(r).toMatchObject({ remplace: 3, tropCourte: null });
    expect(r.depasse).toBe(r.minutes > 300);
    expect(r.etapes.map((e) => e.numero)).toEqual([1, 2, 3, 4]);
    // Un jour pour les deux premières semaines, une semaine ensuite ; ce que Naya fait elle-même est dit à part.
    const quand = r.etapes.flatMap((e) => e.taches.map((t) => t.quand));
    expect(quand.filter((q) => q.jour).every((q) => q.jour! < "2027-02-05")).toBe(true);
    expect(quand.some((q) => q.semaine)).toBe(true); expect(quand.some((q) => q.heure)).toBe(false);
    expect(r.outils.map((o) => o.noeud)).toContain("prospection-froid");
  });
  it("retirer une tâche ou un geste ne rappelle pas l'IA ; changer de date ou d'heures non plus", async () => {
    const d = deps(), un = await preparerPlanDeFacon("u", b({ facons }), 15, MAINTENANT, d);
    if ("erreur" in un) throw new Error(un.erreur);
    const suite = b({ facons, plan: un.plan, planPour: un.pour, retirees: ["offre-entree", "relances"], echeance: "2027-06-30", heures: 8 });
    const deux = await preparerPlanDeFacon("u", suite, 15, MAINTENANT, d);
    if ("erreur" in deux) throw new Error(deux.erreur);
    expect(d.preparer).toHaveBeenCalledTimes(1);
    expect(deux.photo.some((i) => i.noeud === "offre-entree" || i.noeud === "relances")).toBe(false);
    expect(deux.plan.echeance).toBe("2027-06-30");
    expect(deux.horsPlan.map((x) => x.noeud)).toEqual(["offre-entree", "relances"]); expect(deux.horsPlan.every((x) => x.titre !== x.noeud)).toBe(true);
    // Remettre : la tâche revient.
    const trois = await preparerPlanDeFacon("u", { ...suite, retirees: [] }, 15, MAINTENANT, d);
    expect("photo" in trois && trois.photo.some((i) => i.noeud === "offre-entree")).toBe(true);
  });
  it("changer de façon ou de but refait le plan", async () => {
    const d = deps(), un = await preparerPlanDeFacon("u", b({ facons }), 15, MAINTENANT, d);
    if ("erreur" in un) throw new Error(un.erreur);
    await preparerPlanDeFacon("u", b({ facons, plan: un.plan, planPour: un.pour, choix: "toi", idee: "Tourner des Reels" }), 15, MAINTENANT, d);
    expect(d.preparer).toHaveBeenCalledTimes(2);
    expect(d.preparer.mock.calls[1][2].facon).toMatchObject({ titre: "Tourner des Reels", source: "toi", noeuds: null });
  });
  it("date trop courte : la première date possible", async () => {
    const r = await preparerPlanDeFacon("u", b({ facons, echeance: "2027-02-01" }), 15, MAINTENANT, deps({ preparer: vi.fn(async () => plan({ echeance: "2027-02-01" })) }));
    expect("tropCourte" in r && r.tropCourte! > "2027-02-01").toBe(true);
  });
  it("aucune façon choisie, ou IA en panne : dit pourquoi", async () => {
    expect(await preparerPlanDeFacon("u", b({ facons, choix: null }), 15, MAINTENANT, deps())).toEqual({ erreur: "facon_manque" });
    expect(await preparerPlanDeFacon("u", b({ facons }), 15, MAINTENANT, deps({ preparer: vi.fn(async () => ({ erreur: "methode_indisponible" as const })) }))).toEqual({ erreur: "indisponible" });
  });
});
