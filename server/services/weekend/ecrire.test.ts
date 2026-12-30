import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROFIL_DEFAUT } from "@shared/vie-perso";
import type { Detail, Idee, Instant, Weekend } from "@shared/weekend";
import { GESTE_CUISINE } from "./consignes";
import { idees, preparer, type DepsEcrire } from "./ecrire";
import type { DepsWeekend } from "./types";

const VEN = "2027-01-08", SAM = "2027-01-09";
const idee = (titre: string, dureeMin = 40): Idee => ({ titre, dureeMin, pourquoi: "facile" });
const TROIS = [idee("Gyoza"), idee("Tarte fine"), idee("Nuggets")];
const AUTRES = [idee("Crêpes"), idee("Ramen"), idee("Flan")];
const RECETTE = {
  ingredients: [{ article: "Farine", quantite: "200 g" }], etapes: ["Un.", "Deux.", "Trois.", "Quatre.", "Cuire 8–10 min."],
  plans: ["La farce — de près", "Le pliage", "Le couvercle"], premierGeste: "Sortir la farine et caler ton téléphone.",
};
const NETTE = { ingredients: RECETTE.ingredients, etapes: [...RECETTE.etapes.slice(0, 4), "Cuire 8-10 min."], plans: ["La farce, de près", "Le pliage", "Le couvercle"] };
const passe = (p: Partial<Weekend>): Weekend => ({ samedi: "2027-01-02", statut: "decide", choix: "cuisiner", jour: null, heure: null, dureeMin: null, detail: {}, reponse: null, raison: null, ...p });
const panne = () => Object.assign(new Error("structure_invalide"), { coutEur: 0 });

/** Une base en mémoire (mêmes règles d'écriture que deps.ts) et une IA qui rend `sorties` dans l'ordre. */
function monde(o: { ligne?: Partial<Weekend>; quand?: Instant; passes?: Weekend[]; sorties?: unknown[]; budget?: number; langue?: "fr" | "en" } = {}) {
  const m = { ligne: (o.ligne ? passe({ samedi: SAM, choix: null, statut: "ouvert", ...o.ligne }) : null) as Weekend | null, quand: o.quand ?? { jour: VEN, min: 17 * 60 }, budget: o.budget ?? 8 };
  const sorties = [...(o.sorties ?? [])];
  const generer = vi.fn(async (_o: { system: string; prompt: string; rapide: boolean; etape: string; delaiMs?: number; reprises?: number }) => {
    const s = sorties.shift();
    if (s === undefined || s instanceof Error) throw s ?? panne();
    return { valeur: s, coutEur: 0.01 };
  });
  const d = {
    lire: vi.fn(async () => structuredClone(m.ligne)),
    passes: vi.fn(async () => o.passes ?? []),
    creerSiAbsent: vi.fn(async () => structuredClone((m.ligne ??= passe({ samedi: SAM, choix: null, statut: "ouvert" })))),
    ecrire: vi.fn(async (_u, _s, depuis, modif, si) => {
      if (!m.ligne || !depuis.includes(m.ligne.statut) || (si?.decision && si.decision !== m.ligne.detail.decision)) return false;
      const detail = Object.fromEntries(Object.entries({ ...m.ligne.detail, ...modif.detail }).filter(([, v]) => v !== undefined));
      m.ligne = { ...m.ligne, ...modif, detail };
      return true;
    }),
    joursLibres: vi.fn(async () => [SAM]),
    profil: vi.fn(async () => PROFIL_DEFAUT),
    projetCuisine: () => 18,
    maintenant: () => m.quand,
    reserverAppel: vi.fn(async () => m.budget-- > 0),
    contexte: vi.fn(async () => "CONTEXTE"),
    langue: vi.fn(async () => o.langue ?? "fr"),
    generer,
    recettes: vi.fn(async () => ["Soupe", "Riz sauté", "Quiche"].map((titre) => ({ titre, lien: null, notes: null, avis: "aime" }))),
    membres: vi.fn(async () => [{ prenom: "Milan", estMoi: false, regime: "", exclusions: "crevettes", aime: "", aimePas: "", repasMaison: "les_deux" }]),
  } as unknown as DepsWeekend & DepsEcrire;
  return { m, d, generer, detail: () => m.ligne!.detail };
}
const titres = (r: { idees: Idee[] }) => r.idees.map((i) => i.titre);
const SOUPE = ["Soupe", "Riz sauté", "Quiche"];

let erreurs: ReturnType<typeof vi.spyOn>;
beforeEach(() => { erreurs = vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { erreurs.mockRestore(); });

describe("idees", () => {
  it("première ouverture : crée la ligne et garde les idées ; rouvrir ne rappelle pas l'IA", async () => {
    const x = monde({ sorties: [{ idees: TROIS }] });
    expect(await idees("u", { autres: false }, x.d)).toEqual({ idees: TROIS, restantes: 2 });
    expect(x.detail()).toEqual({ idees: TROIS });
    expect(await idees("u", { autres: false }, x.d)).toEqual({ idees: TROIS, restantes: 2 });
    expect(x.generer).toHaveBeenCalledTimes(1);
    expect(x.d.contexte).toHaveBeenCalledWith("u", 18, "utilisatrice");
    const [appel] = x.generer.mock.calls[0];
    expect(appel).toMatchObject({ rapide: true, delaiMs: 35_000, reprises: 0 });
    expect(appel.system).toContain("CONTEXTE");
    expect(appel.system).toContain("Tu es Naya");
    expect(appel.system).toContain("## Langue de travail");
    expect(appel.prompt).toContain("crevettes");
  });
  it("deux premières ouvertures ensemble : un seul appel, la même réponse", async () => {
    const x = monde({ sorties: [{ idees: TROIS }, { idees: AUTRES }] });
    const [a, b] = await Promise.all([idees("u", { autres: false }, x.d), idees("u", { autres: false }, x.d)]);
    expect(b).toEqual(a);
    expect(x.generer).toHaveBeenCalledTimes(1);
  });
  it("« autres idées » deux fois, la troisième est refusée avec les mêmes idées", async () => {
    const x = monde({ sorties: [{ idees: TROIS }, { idees: AUTRES }, { idees: [idee("Pho"), idee("GYOZA"), idee("ramen")] }] });
    await idees("u", { autres: false }, x.d);
    expect(await idees("u", { autres: true }, x.d)).toEqual({ idees: AUTRES, restantes: 1 });
    // Celles des deux premières fournées ne reviennent pas.
    expect(await idees("u", { autres: true }, x.d)).toEqual({ idees: [idee("Pho")], restantes: 0 });
    expect(await idees("u", { autres: true }, x.d)).toEqual({ idees: [idee("Pho")], restantes: 0 });
    expect(x.generer).toHaveBeenCalledTimes(3);
  });
  it("« autres idées » en échec : garde les idées, sans compter l'essai", async () => {
    const x = monde({ ligne: { detail: { idees: TROIS, fournees: 1 } }, sorties: [panne(), { idees: TROIS }] });
    for (let k = 0; k < 2; k++) expect(await idees("u", { autres: true }, x.d)).toEqual({ idees: TROIS, restantes: 1 });
    expect(x.detail()).toEqual({ idees: TROIS, fournees: 1 });
  });
  it("écarte les déjà faites (« fait » seulement) et les trop longues", async () => {
    const passes = [
      passe({ raison: "trop_gros", reponse: "pas_fait", detail: { idee: idee("Tarte fine") } }),
      passe({ reponse: "fait", detail: { idee: idee(" gyoza ") } }), passe({ reponse: "flemme", detail: { idee: idee("Nuggets") } }),
    ];
    const x = monde({ passes, sorties: [{ idees: [idee("Gyoza", 20), idee("Tarte fine", 45), idee("Nuggets", 30)] }] });
    expect(titres(await idees("u", { autres: false }, x.d))).toEqual(["Nuggets"]);
    const { prompt } = x.generer.mock.calls[0][0];
    expect(prompt).toContain("30 minutes au plus");
    expect(prompt).toMatch(/Déjà cuisiné[^\n]*\n- gyoza\n(?!- Nuggets)/);
    expect(x.d.passes).toHaveBeenCalledWith("u", SAM, 8);
  });
  it("deux fois le même plat dans une fournée : montré une fois", async () => {
    const x = monde({ sorties: [{ idees: [idee("Crêpes"), idee("crepes "), idee("Flan")] }] });
    expect(titres(await idees("u", { autres: false }, x.d))).toEqual(["Crêpes", "Flan"]);
  });
  it("plus aucune idée valable, IA en panne ou plafond atteint : la version sans IA, marquée", async () => {
    const tropGros = [passe({ raison: "trop_gros", reponse: "pas_fait" })];
    for (const o of [{ passes: tropGros, sorties: [{ idees: TROIS }] }, { sorties: [panne()] }, { budget: 0 }]) {
      const x = monde(o);
      expect(titres(await idees("u", { autres: false }, x.d))).toEqual(SOUPE);
      expect(x.detail().sansIa).toBe(true);
      if (o.budget === 0) expect(x.generer).not.toHaveBeenCalled();
    }
  });
  it("après une version sans IA, « autres idées » réussie enlève la marque", async () => {
    const x = monde({ ligne: { detail: { idees: [idee("Soupe", 90)], sansIa: true } }, sorties: [{ idees: TROIS }] });
    await idees("u", { autres: true }, x.d);
    expect(x.detail()).toEqual({ idees: TROIS, fournees: 1, ideesVues: ["Soupe"] });
  });
  it("hors de la question : ni ligne ni appel", async () => {
    const tot = monde({ quand: { jour: VEN, min: 10 * 60 } });
    expect(await idees("u", { autres: false }, tot.d)).toEqual({ idees: [], restantes: 0 });
    expect(tot.m.ligne).toBeNull();
    const decide = monde({ ligne: { statut: "decide", choix: "cuisiner", detail: { idees: TROIS } } });
    expect(await idees("u", { autres: true }, decide.d)).toEqual({ idees: TROIS, restantes: 0 });
    expect(decide.d.reserverAppel).not.toHaveBeenCalled();
  });
  it("décidé pendant l'écriture : les idées de la ligne ne changent pas", async () => {
    const x = monde({ ligne: { detail: { idees: TROIS } }, sorties: [{ idees: AUTRES }] });
    x.d.contexte = async () => { x.m.ligne!.statut = "decide"; return ""; };
    expect(await idees("u", { autres: true }, x.d)).toEqual({ idees: TROIS, restantes: 0 });
    expect(x.detail()).toEqual({ idees: TROIS });
  });
  it("le journal ne porte que l'étape et le début du message", async () => {
    const x = monde({ sorties: [new Error("Failed query: update\nparams: Milan,secret")] });
    await idees("u", { autres: false }, x.d);
    expect(JSON.stringify(erreurs.mock.calls)).toContain("week_end_idees");
    expect(JSON.stringify(erreurs.mock.calls)).not.toMatch(/Milan|params/);
  });
});

describe("preparer", () => {
  const choisi = (choix: Weekend["choix"], detail: Detail, o: Parameters<typeof monde>[0] = {}) =>
    monde({ ...o, ligne: { statut: "decide", choix, jour: SAM, heure: "15:00", dureeMin: 90, detail: { decision: "d1", ...detail } } });
  const CUISINE = { idee: idee("Gyoza", 75) };

  it("cuisiner : la recette et le premier geste, en un appel au modèle fort", async () => {
    const x = choisi("cuisiner", CUISINE, { sorties: [RECETTE] });
    await preparer("u", SAM, x.d);
    expect(x.detail()).toMatchObject({ preparation: "prete", recette: NETTE, premierGeste: RECETTE.premierGeste, idee: CUISINE.idee });
    expect(x.generer).toHaveBeenCalledTimes(1);
    expect(x.generer.mock.calls[0][0]).toMatchObject({ rapide: false, delaiMs: 150_000, reprises: 0 });
    expect(x.generer.mock.calls[0][0].prompt).toContain("crevettes");
    expect(x.d.contexte).toHaveBeenCalledWith("u", 18, "utilisatrice");
  });
  it("marque « en cours » et l'instant avant d'appeler, avec déjà le texte de secours", async () => {
    const x = choisi("cuisiner", CUISINE, { sorties: [RECETTE] });
    let pendant: Detail = {};
    x.d.contexte = async () => { pendant = structuredClone(x.detail()); return ""; };
    await preparer("u", SAM, x.d);
    expect(pendant).toMatchObject({ preparation: "en_cours", premierGeste: GESTE_CUISINE.fr });
    expect(new Date(pendant.prepareeDepuis!).toISOString()).toBe(pendant.prepareeDepuis);
  });
  it("IA en erreur ou plafond atteint : sans IA, le créneau ne bouge pas", async () => {
    for (const o of [{ sorties: [panne()] }, { budget: 0 }]) {
      const x = choisi("cuisiner", CUISINE, o);
      await preparer("u", SAM, x.d);
      expect(x.m.ligne).toMatchObject({ statut: "decide", jour: SAM, heure: "15:00", dureeMin: 90, detail: { preparation: "sans_ia", premierGeste: GESTE_CUISINE.fr } });
      expect(x.detail().recette).toBeUndefined();
    }
  });
  it("idée venue sans IA : aucun appel, pas de recette", async () => {
    const x = choisi("cuisiner", { ...CUISINE, sansIa: true });
    await preparer("u", SAM, x.d);
    expect(x.detail().preparation).toBe("sans_ia");
    expect(x.d.reserverAppel).not.toHaveBeenCalled();
  });
  it("monde : le message, dans un contexte sans rien de privé ; sinon le message type", async () => {
    const x = choisi("monde", { qui: "Milan", quoi: "un café avec milan" }, { sorties: [{ message: "Coucou [PRENOM], un café samedi ?" }] });
    await preparer("u", SAM, x.d);
    const [appel] = x.generer.mock.calls[0];
    expect(appel).toMatchObject({ rapide: true, delaiMs: 35_000, reprises: 0 });
    expect(appel.system + appel.prompt).not.toMatch(/milan/i);
    expect(appel.prompt).toContain("un café avec [PRENOM]");
    expect(x.detail()).toMatchObject({ preparation: "prete", message: "Coucou Milan, un café samedi ?", messagePour: "2027-01-09 15:00" });
    expect(x.d.contexte).toHaveBeenCalledWith("u", null, "tiers");
    const y = choisi("monde", { qui: "Milan" }, { langue: "en", budget: 0 });
    await preparer("u", SAM, y.d);
    expect(y.detail()).toMatchObject({ preparation: "sans_ia", message: "Hey Milan, what are you up to on Saturday around 3 pm? I'd love to see you.", messagePour: "2027-01-09 15:00" });
  });
  it("monde : jeton oublié ou abîmé, le message type ; personne sans prénom, rien d'elle n'est envoyé", async () => {
    for (const message of ["Coucou, un café ?", "Coucou [Prénom], un café ?"]) {
      const x = choisi("monde", { qui: "Milan" }, { sorties: [{ message }] });
      await preparer("u", SAM, x.d);
      expect(x.detail()).toMatchObject({ preparation: "sans_ia", message: "Coucou Milan, tu fais quoi samedi vers 15 h ? J'ai très envie de te voir." });
      // Le nom est dans le secours, jamais dans ce qui part à l'IA.
      const [appel] = x.generer.mock.calls[0];
      expect(appel.system + appel.prompt).not.toMatch(/milan/i);
    }
    const z = choisi("monde", { qui: "ma sœur" }, { budget: 0 });
    await preparer("u", SAM, z.d);
    expect(z.detail().message).toBe("Coucou, tu fais quoi samedi vers 15 h ? J'ai très envie de te voir.");
    const y = choisi("monde", { qui: "ma sœur" }, { sorties: [{ message: "Coucou, on se voit samedi ?" }] });
    await preparer("u", SAM, y.d);
    expect(y.generer.mock.calls[0][0].prompt).toContain("À qui : non précisé");
    expect(y.generer.mock.calls[0][0].prompt).not.toContain("sœur");
    expect(y.detail()).toMatchObject({ preparation: "prete", message: "Coucou, on se voit samedi ?" });
  });
  it("un texte vidé par le nettoyage ne passe pas", async () => {
    const x = choisi("autre", { quoi: "Trier" }, { sorties: [{ premierGeste: "—" }] });
    await preparer("u", SAM, x.d);
    expect(x.detail()).toMatchObject({ preparation: "sans_ia", premierGeste: "Trier" });
  });
  it("une seule tentative par décision, même ratée ; une décision neuve relance", async () => {
    const x = choisi("cuisiner", CUISINE, { sorties: [panne(), RECETTE] });
    await preparer("u", SAM, x.d);
    await preparer("u", SAM, x.d);
    expect(x.generer).toHaveBeenCalledTimes(1);
    expect(x.detail()).toMatchObject({ preparation: "sans_ia", prepareePour: "d1" });
    x.m.ligne!.detail.decision = "d2"; // « annuler » après « pas cette fois »
    await preparer("u", SAM, x.d);
    expect(x.detail()).toMatchObject({ preparation: "prete", prepareePour: "d2" });
  });
  it("autre : un premier geste ; sans IA, sa phrase telle quelle", async () => {
    const x = choisi("autre", { quoi: "Trier mes photos" }, { sorties: [{ premierGeste: "Ouvrir le dossier de décembre." }] });
    await preparer("u", SAM, x.d);
    expect(x.detail()).toMatchObject({ preparation: "prete", premierGeste: "Ouvrir le dossier de décembre." });
    expect(x.generer.mock.calls[0][0]).toMatchObject({ rapide: true, delaiMs: 35_000, reprises: 0 });
    const y = choisi("autre", { quoi: "Trier mes photos" });
    await preparer("u", SAM, y.d);
    expect(y.detail()).toMatchObject({ preparation: "sans_ia", premierGeste: "Trier mes photos" });
  });
  it("bouger, rien, pas décidé ou déjà prêt : aucun appel, rien d'écrit", async () => {
    const xs = [choisi("bouger", { quoi: "vélo" }), choisi("rien", {}), choisi("cuisiner", { ...CUISINE, preparation: "prete" }), monde({ ligne: { detail: { decision: "d1" } } }), monde()];
    for (const x of xs) {
      await preparer("u", SAM, x.d);
      expect(x.d.reserverAppel).not.toHaveBeenCalled();
      expect(x.d.ecrire).not.toHaveBeenCalled();
    }
  });
  it("choix changé pendant l'écriture : la recette de l'ancien choix n'arrive jamais, ni son échec", async () => {
    for (const sortie of [RECETTE, panne()]) {
      const x = choisi("cuisiner", CUISINE, { sorties: [sortie] });
      const nouveau: Detail = { decision: "d2", idee: idee("Flan"), preparation: "en_cours", prepareeDepuis: "2027-01-08T16:00:00.000Z" };
      x.d.contexte = async () => { x.m.ligne!.detail = nouveau; return ""; };
      await preparer("u", SAM, x.d);
      expect(x.detail()).toEqual(nouveau);
    }
  });
  it("ce qui a été coché entre-temps reste", async () => {
    const x = choisi("cuisiner", CUISINE, { sorties: [RECETTE] });
    x.d.contexte = async () => { x.m.ligne!.detail.flemme = true; return ""; };
    await preparer("u", SAM, x.d);
    expect(x.detail()).toMatchObject({ flemme: true, preparation: "prete" });
  });
  it("lancé deux fois ensemble : un seul appel", async () => {
    const x = choisi("cuisiner", CUISINE, { sorties: [RECETTE, RECETTE] });
    await Promise.all([preparer("u", SAM, x.d), preparer("u", SAM, x.d)]);
    expect(x.generer).toHaveBeenCalledTimes(1);
  });
  it("base en panne : ne lève jamais, et n'écrit pas de recette sans connaître le foyer", async () => {
    const x = choisi("cuisiner", CUISINE, { sorties: [RECETTE] });
    x.d.membres = async () => { throw new Error("coupée"); };
    await expect(preparer("u", SAM, x.d)).resolves.toBeUndefined();
    expect(x.generer).not.toHaveBeenCalled();
    expect(x.detail().preparation).toBe("sans_ia");
    x.d.lire = async () => { throw new Error("coupée"); };
    await expect(preparer("u", SAM, x.d)).resolves.toBeUndefined();
  });
});
