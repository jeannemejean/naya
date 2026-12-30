import { afterEach, describe, expect, it, vi } from "vitest";
import { MutationObserver, QueryClient, QueryObserver } from "@tanstack/react-query";
import type { Weekend } from "@shared/weekend";
import en from "@/locales/en";
import fr from "@/locales/fr";
import {
  CLE_WEEKEND, apresGeste, courseACocher, dureeDite, envoyerGeste, faiteAilleurs, intervalleWeekend, jourDit, lienDepot, prochainEcran, suivreTaches,
  verifierAgenda, type Issue, type VueWeekend,
} from "./weekend";

const w = (x: Partial<Weekend> = {}): Weekend => ({
  samedi: "2027-01-09", statut: "decide", choix: "cuisiner", jour: "2027-01-09", heure: "11:00", dureeMin: 105, detail: {}, reponse: null, raison: null, ...x,
});
const vue = (x: Partial<VueWeekend> = {}): VueWeekend => ({
  actif: true, carte: "question", weekend: null, joursLibres: ["2027-01-09", "2027-01-10"], derniersBouger: [], rappel: null,
  flemmeDabord: false, aPublier: [], courses: null, projetCuisine: 12, peutChanger: true, aujourdhui: "2027-01-08", ...x,
});

describe("prochainEcran", () => {
  it("rien sans l'option, sans réponse du serveur, ou quand il n'y a pas de carte", () => {
    expect(prochainEcran(undefined, {})).toBeNull();
    expect(prochainEcran({ actif: false }, { choix: "monde" })).toBeNull();
    expect(prochainEcran(vue({ carte: null }), {})).toBeNull();
  });
  it("chaque carte du serveur donne son écran", () => {
    expect(prochainEcran(vue(), {})).toEqual({ nom: "question" });
    expect(prochainEcran(vue({ carte: "rien", weekend: w({ choix: "rien" }) }), {})).toEqual({ nom: "rien" });
    expect(prochainEcran(vue({ carte: "decide", weekend: w() }), {})).toEqual({ nom: "decide" });
    expect(prochainEcran(vue({ carte: "jour", weekend: w() }), {})).toEqual({ nom: "jour", principale: "recette" });
    expect(prochainEcran(vue({ carte: "bilan", weekend: w() }), {})).toEqual({ nom: "bilan" });
  });
  it("un choix ouvert montre son écran, et s'efface dès que la question n'est plus posée", () => {
    for (const choix of ["cuisiner", "monde", "bouger", "autre"] as const) expect(prochainEcran(vue(), { choix })).toEqual({ nom: choix });
    expect(prochainEcran(vue({ carte: "decide", weekend: w({ choix: "monde" }) }), { choix: "monde" })).toEqual({ nom: "decide" });
  });
  it("flemmeDabord met la version flemme en action principale, pour la cuisine seulement", () => {
    expect(prochainEcran(vue({ carte: "jour", weekend: w(), flemmeDabord: true }), {})).toEqual({ nom: "jour", principale: "flemme" });
    expect(prochainEcran(vue({ carte: "jour", weekend: w({ choix: "bouger" }) }), {})).toEqual({ nom: "jour", principale: "fait" });
  });
  it("la proposition de projet passe avant « décidé » et l'attente, jamais devant le jour venu", () => {
    const enCours = w({ detail: { preparation: "en_cours" } });
    expect(prochainEcran(vue({ carte: "decide", weekend: w() }), { proposer: true })).toEqual({ nom: "projet" });
    expect(prochainEcran(vue({ carte: "decide", weekend: enCours }), { proposer: true })).toEqual({ nom: "projet" });
    expect(prochainEcran(vue({ carte: "decide", weekend: w() }), { proposer: false })).toEqual({ nom: "decide" });
    expect(prochainEcran(vue({ carte: "decide", weekend: w({ choix: "monde" }) }), { proposer: true })).toEqual({ nom: "decide" });
    expect(prochainEcran(vue({ carte: "jour", weekend: w() }), { proposer: true })?.nom).toBe("jour");
    // Décidé le matin même : elle vient de choisir, la question se pose une fois.
    expect(prochainEcran(vue({ carte: "jour", weekend: w() }), { proposer: true, vientDeDecider: true })).toEqual({ nom: "projet" });
    expect(prochainEcran(vue(), { proposer: true })).toEqual({ nom: "question" });
  });
  it("la recette qui s'écrit a son écran ; un message ou un premier geste attendent dans « décidé »", () => {
    const detail = { preparation: "en_cours" as const };
    expect(prochainEcran(vue({ carte: "decide", weekend: w({ detail }) }), {})).toEqual({ nom: "attente" });
    expect(prochainEcran(vue({ carte: "decide", weekend: w({ choix: "monde", detail }) }), {})).toEqual({ nom: "decide" });
  });
  it("recette ouverte, puis version flemme", () => {
    expect(prochainEcran(vue({ carte: "decide", weekend: w() }), { recette: true })).toEqual({ nom: "recette" });
    expect(prochainEcran(vue({ carte: "jour", weekend: w({ detail: { flemme: true } }) }), { recette: true })).toEqual({ nom: "flemme" });
  });
  it("après une réponse ou un retrait, une ligne reste ; après un rechargement, plus rien", () => {
    const fait = vue({ carte: null, weekend: w({ reponse: "fait" }) });
    expect(prochainEcran(fait, { apres: "bravo" })).toEqual({ nom: "bravo" });
    expect(prochainEcran(fait, {})).toBeNull();
    const retire = vue({ carte: null, weekend: w({ statut: "pas_cette_fois" }) });
    expect(prochainEcran(retire, { retire: "pas_cette_fois" })).toEqual({ nom: "retire" });
    expect(prochainEcran(retire, { retire: "pas_maintenant" })).toBeNull();
  });
  it("un refus se lit même quand il n'y a plus de carte", () => {
    expect(prochainEcran(vue({ carte: null }), { avis: "trop_tard" })).toEqual({ nom: "avis" });
  });
});

describe("relecture", () => {
  it("toutes les 3 s tant que Naya écrit, sinon jamais", () => {
    expect(intervalleWeekend(vue({ weekend: w({ detail: { preparation: "en_cours" } }) }))).toBe(3000);
    for (const preparation of ["prete", "sans_ia", undefined] as const) expect(intervalleWeekend(vue({ weekend: w({ detail: { preparation } }) }))).toBe(false);
    expect(intervalleWeekend({ actif: false })).toBe(false);
    expect(intervalleWeekend(undefined)).toBe(false);
  });
});

describe("textes", () => {
  it("jour, durée, lien de dépôt", () => {
    expect(jourDit("fr", "2027-01-09")).toBe("samedi");
    expect(jourDit("en", "2027-01-10")).toBe("Sunday");
    expect([25, 60, 75].map(dureeDite)).toEqual(["25 min", "1 h", "1 h 15"]);
    expect(lienDepot(12)).toBe("/deposer?projet=12");
    expect(lienDepot(null)).toBe("/deposer");
  });
  it("français et anglais ont les mêmes clés", () => {
    const cles = (o: object, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? cles(v, `${p}${k}.`) : [`${p}${k}`])).sort();
    expect(cles(fr.weekend).length).toBeGreaterThan(50);
    expect(cles(en.weekend)).toEqual(cles(fr.weekend));
  });
});

describe("faiteAilleurs", () => {
  const ouverte = vue({ carte: "jour", weekend: w({ detail: { decision: "d1" } }) });
  const faite = (x: Partial<Weekend> = {}) => vue({ carte: null, weekend: w({ reponse: "fait", detail: { decision: "d1" }, ...x }) });
  it("vrai quand la carte ouverte vient d'être faite, pour la même décision", () => {
    expect(faiteAilleurs(ouverte, faite())).toBe(true);
    expect(faiteAilleurs(ouverte, faite({ reponse: "flemme" }))).toBe(true);
  });
  it("faux au premier affichage, sans changement, pour un autre choix, « pas fait » ou un retrait", () => {
    expect(faiteAilleurs(undefined, faite())).toBe(false);
    expect(faiteAilleurs({ actif: false }, faite())).toBe(false);
    expect(faiteAilleurs(faite(), faite())).toBe(false);
    expect(faiteAilleurs(ouverte, ouverte)).toBe(false);
    expect(faiteAilleurs(ouverte, faite({ detail: { decision: "d2" } }))).toBe(false);
    expect(faiteAilleurs(ouverte, faite({ reponse: "pas_fait" }))).toBe(false);
    expect(faiteAilleurs(ouverte, vue({ carte: null, weekend: w({ statut: "pas_cette_fois", detail: { decision: "d1" } }) }))).toBe(false);
  });
});

/** Le serveur : une réponse par appel, dans l'ordre. */
const serveur = (...reponses: Array<{ statut: number; corps: unknown } | Error>) => {
  const f = vi.fn(async (_url: string, _init?: RequestInit) => {
    const r = reponses.shift();
    if (!r) throw new Error("appel de trop");
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.corps), { status: r.statut });
  });
  vi.stubGlobal("fetch", f);
  return f;
};
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const cache = (v: unknown = vue()) => { const qc = new QueryClient(); qc.setQueryData(CLE_WEEKEND, v); return qc; };

describe("envoyerGeste", () => {
  it("un double appui n'envoie qu'une fois, et la vue rendue remplace l'ancienne", async () => {
    const neuve = vue({ carte: "decide", weekend: w() });
    const f = serveur({ statut: 200, corps: { vue: neuve } });
    const qc = cache(), verrou = { current: false };
    const [un, deux] = await Promise.all([envoyerGeste(qc, verrou, "/geste", { geste: "flemme" }), envoyerGeste(qc, verrou, "/geste", { geste: "flemme" })]);
    expect(un).toEqual({ erreur: null, proposition: null, vue: neuve });
    expect(deux).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toBe("/api/weekend/geste");
    expect(JSON.parse(f.mock.calls[0][1]!.body as string)).toEqual({ geste: "flemme" });
    expect(qc.getQueryData(CLE_WEEKEND)).toEqual(neuve);
    expect(verrou.current).toBe(false);
  });
  it("409 : la raison, la proposition et la vue fraîche", async () => {
    const fraiche = vue({ joursLibres: ["2027-01-10"] }), proposition = { jour: "2027-01-09", heure: "12:00" };
    serveur({ statut: 409, corps: { erreur: "prise", proposition, vue: fraiche } });
    const qc = cache();
    expect(await envoyerGeste(qc, { current: false }, "/decider", {})).toEqual({ erreur: "prise", proposition, vue: fraiche });
    expect(qc.getQueryData(CLE_WEEKEND)).toEqual(fraiche);
  });
  it("panne (500, réseau, réponse illisible) : « panne », la vue reste, on relit, et l'on peut réessayer", async () => {
    for (const r of [{ statut: 500, corps: { message: "x" } }, new Error("réseau"), { statut: 200, corps: "?" }]) {
      serveur(r);
      const avant = vue({ carte: "jour", weekend: w() }), qc = cache(avant), verrou = { current: false };
      expect(await envoyerGeste(qc, verrou, "/geste", {})).toEqual({ erreur: "panne", proposition: null, vue: null });
      expect(qc.getQueryData(CLE_WEEKEND)).toEqual(avant);
      expect(qc.getQueryState(CLE_WEEKEND)!.isInvalidated).toBe(true);
      expect(verrou.current).toBe(false);
    }
  });
});

describe("apresGeste", () => {
  const avant = { choix: "monde" as const }, ensuite = { vientDeDecider: true };
  const issue = (erreur: Issue["erreur"]): Issue => ({ erreur, proposition: null, vue: null });
  it("passé : la suite ; une heure qui ne va pas : le formulaire reste", () => {
    expect(apresGeste("/decider", issue(null), avant, ensuite)).toEqual(ensuite);
    expect(apresGeste("/decider", issue("prise"), avant, ensuite)).toEqual(avant);
    expect(apresGeste("/decider", issue("passee"), avant, ensuite)).toEqual(avant);
  });
  it("refusé ou en panne : la phrase, sur l'écran d'avant, sauf s'il n'a plus d'objet", () => {
    expect(apresGeste("/geste", issue("prise"), avant, ensuite)).toEqual({ ...avant, avis: "prise" });
    expect(apresGeste("/decider", issue("panne"), avant, ensuite)).toEqual({ ...avant, avis: "panne" });
    expect(apresGeste("/geste", issue("trop_tard"), avant, ensuite)).toEqual({ avis: "trop_tard" });
    expect(apresGeste("/geste", issue("introuvable"), avant, ensuite)).toEqual({ avis: "introuvable" });
  });
});

describe("courseACocher", () => {
  const coches = (qc: QueryClient) => qc.getQueryData<VueWeekend>(CLE_WEEKEND)!.weekend!.detail.coches;
  it("se voit avant la réponse ; refusée ou en panne, revient et le dit", async () => {
    for (const r of [{ statut: 409, corps: { erreur: "trop_tard", vue: vue() } }, { statut: 500, corps: {} }]) {
      const qc = cache(vue({ carte: "decide", weekend: w({ detail: { coches: [2] } }) })), echec = vi.fn();
      let pendant: number[] | undefined;
      vi.stubGlobal("fetch", async () => { pendant = coches(qc); return new Response(JSON.stringify(r.corps), { status: r.statut }); });
      await expect(new MutationObserver(qc, courseACocher(qc, echec)).mutate({ index: 0, coche: true })).rejects.toThrow();
      expect(pendant).toEqual([2, 0]);
      expect(coches(qc)).toEqual([2]);
      expect(echec).toHaveBeenCalledTimes(1);
    }
  });
  it("acceptée : elle reste", async () => {
    serveur({ statut: 200, corps: { vue: vue() } });
    const qc = cache(vue({ carte: "decide", weekend: w({ detail: { coches: [2] } }) })), echec = vi.fn();
    await new MutationObserver(qc, courseACocher(qc, echec)).mutate({ index: 2, coche: false });
    expect(coches(qc)).toEqual([]);
    expect(echec).not.toHaveBeenCalled();
  });
});

describe("suivreTaches", () => {
  /** Aujourd'hui ouverte : une liste de tâches et la carte, toutes deux à l'écran. */
  const page = async (v: unknown) => {
    vi.useFakeTimers();
    const qc = new QueryClient(), lireCarte = vi.fn(async () => v), lireListe = vi.fn(async () => []);
    const fins = [
      new QueryObserver(qc, { queryKey: CLE_WEEKEND, queryFn: lireCarte }).subscribe(() => {}),
      suivreTaches(qc),
      new QueryObserver(qc, { queryKey: ["/api/tasks/range", "a", "b"], queryFn: lireListe, staleTime: Infinity }).subscribe(() => {}),
      new QueryObserver(qc, { queryKey: ["/api/tasks"], queryFn: lireListe, staleTime: Infinity }).subscribe(() => {}),
    ];
    await vi.advanceTimersByTimeAsync(1000);
    return { qc, lireCarte, lireListe, attendre: () => vi.advanceTimersByTimeAsync(1000), finir: () => fins.forEach((f) => f()) };
  };
  it("les listes relues après un geste ailleurs : la carte se relit une fois, sans boucle", async () => {
    const p = await page(vue());
    expect(p.lireCarte).toHaveBeenCalledTimes(1); // la première lecture des listes ne compte pas
    for (const n of [2, 3]) {
      void p.qc.invalidateQueries({ queryKey: ["/api/tasks/range"] });
      void p.qc.invalidateQueries({ queryKey: ["/api/tasks"] });
      await p.attendre();
      expect(p.lireCarte).toHaveBeenCalledTimes(n);
      await p.attendre();
      expect(p.lireCarte).toHaveBeenCalledTimes(n);
    }
    expect(p.lireListe).toHaveBeenCalledTimes(6);
    p.finir();
  });
  it("une bascule optimiste, une autre lecture ou la carte elle-même ne déclenchent rien", async () => {
    const p = await page(vue());
    p.qc.setQueryData(["/api/tasks"], [{ id: 1, completed: true }]);
    p.qc.setQueryData(["/api/projects"], []);
    await p.attendre();
    expect(p.lireCarte).toHaveBeenCalledTimes(1);
    void p.qc.invalidateQueries({ queryKey: CLE_WEEKEND });
    await p.attendre();
    expect(p.lireCarte).toHaveBeenCalledTimes(2);
    p.finir();
  });
  it("sans l'option, aucune requête ; une fois la carte quittée non plus", async () => {
    const sans = await page({ actif: false });
    void sans.qc.invalidateQueries({ queryKey: ["/api/tasks"] });
    await sans.attendre();
    expect(sans.lireCarte).toHaveBeenCalledTimes(1);
    sans.finir();
    const p = await page(vue());
    p.finir();
    void p.qc.invalidateQueries({ queryKey: ["/api/tasks"], refetchType: "all" });
    await p.attendre();
    expect(p.lireCarte).toHaveBeenCalledTimes(1);
  });
});

describe("verifierAgenda", () => {
  it("vrai si le fichier est là ; faux sur un refus ou une panne", async () => {
    serveur({ statut: 200, corps: "x" }, { statut: 404, corps: {} }, new Error("réseau"));
    expect([await verifierAgenda(), await verifierAgenda(), await verifierAgenda()]).toEqual([true, false, false]);
  });
});
