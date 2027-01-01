import { beforeEach, describe, expect, it } from "vitest";
import type { LignePost, LigneSuite, StatutSalon } from "@shared/salons";
import { annuler, changerJours, joursTenus, rafraichir, revenir, validerSuite, type DepsGeste, type FicheSalon } from "./geste";
import type { PostRelie } from "./voisins";

const lignePost = (s: Partial<LignePost> & { cle: string }): LignePost => ({
  genre: "post", role: "annonce", projetId: 15, projet: "Agence", reseau: "linkedin", format: "text", jour: "2027-01-12", heure: "08:30",
  titre: "On y sera", idee: "Dire le jour", langue: null, contentId: null, repris: false, remplace: null, ...s,
});
const SUITE: LigneSuite[] = [
  lignePost({ cle: "annonce-15", remplace: { id: 3, titre: "Sujet", vers: "2027-01-26" } }),
  { cle: "jour-2027-01-16", genre: "jour", jour: "2027-01-16", visite: null },
  lignePost({ cle: "post-332", role: "jour", jour: "2027-01-16", contentId: 332, repris: true }),
  { cle: "messages", genre: "messages", jour: "2027-01-18", tacheId: null, repris: false, titre: "Écrire aux marques rencontrées à Who's Next" },
  lignePost({ cle: "apres-15", role: "apres", jour: "2027-01-20" }),
];

type Post = { jour: string; salonId: number | null; role: string | null; valide?: boolean; publie?: boolean; range?: boolean };
let voisinage: { fiches: FicheSalon[]; posts: PostRelie[] };
let fiche: FicheSalon, posts: Map<number, Post>, taches: Map<number, { jour: string; range?: boolean }>, fermes: Set<string>, horsSuite: number[], d: DepsGeste, ateliers: number[][], messages: string[], panne: number | null, aujourdhui: string;
beforeEach(() => {
  fiche = { id: 1, nom: "Who's Next", genre: "salon", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], statut: "propose" as StatutSalon, campagnes: [{ id: 11, extrait: "x" }], suite: { lignes: SUITE }, changement: null, signal: null };
  posts = new Map([[332, { jour: "2027-01-16", salonId: null, role: null }], [3, { jour: "2027-01-12", salonId: null, role: null }]]);
  taches = new Map(); fermes = new Set(); ateliers = []; horsSuite = []; messages = []; panne = null; aujourdhui = "2026-12-28";
  voisinage = { fiches: [], posts: [] };
  let suivant = 900;
  d = {
    maintenant: () => new Date(`${aujourdhui}T09:00:00Z`), aujourdhui: () => aujourdhui,
    estTravaille: async () => (iso) => ![0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay()),
    fiche: async (_u, id) => (id === 1 ? structuredClone(fiche) : undefined),
    majFiche: async (_u, _id, patch) => { fiche = structuredClone({ ...fiche, ...patch }); },
    creerPost: async (_u, salonId, l) => { if (panne === posts.size) { panne = null; throw new Error("base coupée"); } const id = suivant++; posts.set(id, { jour: l.jour, salonId, role: l.role }); return id; },
    lierPost: async (_u, id, salonId, role) => { const p = posts.get(id); if (!p) return false; p.salonId = salonId; p.role = role; return true; },
    delierPost: async (_u, id) => { const p = posts.get(id)!; p.salonId = null; p.valide = false; },
    etatPost: async (_u, id) => { const p = posts.get(id); return !p || p.range ? null : { jour: p.jour, publie: !!p.publie, libre: !p.valide, lie: p.salonId !== null }; },
    deplacerPost: async (_u, id, jour) => { const p = posts.get(id)!; p.jour = jour; p.valide = false; },
    relirePost: async (_u, id) => { posts.get(id)!.valide = false; },
    rangerPost: async (_u, id) => { posts.get(id)!.range = true; },
    restaurerPost: async (_u, id) => { posts.get(id)!.range = false; },
    placerAteliers: async (_u, ids) => { ateliers.push(ids); },
    fermerJours: async (_u, jours) => { for (const j of jours) fermes.add(j); },
    rendreJours: async (_u, jours) => { for (const j of jours) fermes.delete(j); },
    creerTache: async (_u, _s, t) => { const id = suivant++; taches.set(id, { jour: t.jour }); return id; },
    deplacerTache: async (_u, id, jour) => { const t = taches.get(id); if (!t) return false; t.jour = jour; return true; },
    rangerTache: async (_u, id, range) => { taches.get(id)!.range = range; },
    postsQuiAnnoncent: async () => horsSuite,
    relireMessages: async (_u, f) => { messages.push(`${f.statut} ${f.changement?.anciens.join()}`); return 9; },
    voisinage: async () => ({ ...voisinage, fiches: [...voisinage.fiches, structuredClone(fiche)] }),
    seul: async (_u, fn) => ({ valeur: await fn() }),
  };
});
const tout = () => SUITE.map((l) => l.cle);

describe("valider la suite", () => {
  it("crée ce qui manque, relie ce qui existe, ferme le jour et recule le sujet remplacé", async () => {
    expect(await validerSuite(d, "u", 1, tout())).toEqual({ ok: true });
    expect(fiche.statut).toBe("suivi");
    expect([...posts.values()].filter((p) => p.salonId === 1).map((p) => p.role)).toEqual(["jour", "annonce", "apres"]);
    expect(posts.get(3)!.jour).toBe("2027-01-26");
    expect([...fermes]).toEqual(["2027-01-16"]);
    expect([...taches.values()]).toEqual([{ jour: "2027-01-18" }]);
    expect(ateliers).toEqual([[900, 902]]);
    expect(fiche.suite!.lignes.every((l) => l.genre !== "post" || l.contentId !== null)).toBe(true);
  });
  it("une ligne décochée n'existe nulle part", async () => {
    await validerSuite(d, "u", 1, ["jour-2027-01-16", "inconnue"]);
    expect(posts.size).toBe(2);
    expect(posts.get(3)!.jour).toBe("2027-01-12");
    expect(taches.size).toBe(0);
    expect(fiche.suite!.lignes.map((l) => l.cle)).toEqual(["jour-2027-01-16"]);
  });
  it("une panne au milieu : la reprise ne crée rien en double", async () => {
    panne = 3;
    await expect(validerSuite(d, "u", 1, tout())).rejects.toThrow("base coupée");
    expect(fiche.statut).toBe("propose");
    expect(await validerSuite(d, "u", 1, tout())).toEqual({ ok: true });
    expect([...posts.values()].filter((p) => p.role === "annonce")).toHaveLength(1);
    expect([...posts.values()].filter((p) => p.role === "apres")).toHaveLength(1);
  });
  it("cliqué deux fois : la deuxième ne fait rien", async () => {
    await validerSuite(d, "u", 1, tout());
    const avant = posts.size;
    expect(await validerSuite(d, "u", 1, tout())).toEqual({ ok: true });
    expect([posts.size, taches.size]).toEqual([avant, 1]);
  });
  it("refuse une fiche inconnue, sans jour ou sans suite", async () => {
    expect(await validerSuite(d, "u", 2, [])).toEqual({ ok: false, raison: "introuvable" });
    fiche.jours = [];
    expect(await validerSuite(d, "u", 1, tout())).toEqual({ ok: false, raison: "pas_prete" });
    fiche.jours = ["2027-01-16"]; fiche.suite = null;
    expect(await validerSuite(d, "u", 1, tout())).toEqual({ ok: false, raison: "pas_prete" });
  });
  it("la tâche est refusée par le Planning : elle est prévenue, le reste est en place", async () => {
    d.creerTache = async () => null;
    expect(await validerSuite(d, "u", 1, tout())).toEqual({ ok: true, alertes: [expect.stringContaining("Écrire aux marques rencontrées à Who's Next")] });
    expect(fiche.statut).toBe("suivi");
  });
  it("validation interrompue, puis « je n'y vais pas » ou un autre jour : rien ne reste orphelin", async () => {
    for (const suite of [() => annuler(d, "u", 1), () => changerJours(d, "u", 1, ["2027-01-17"])]) {
      const fermer = d.fermerJours;
      d.fermerJours = async () => { throw new Error("planning occupé"); };
      await expect(validerSuite(d, "u", 1, tout())).rejects.toThrow("planning occupé");
      d.fermerJours = fermer;
      const crees = [...posts].filter(([id]) => id >= 900).map(([, p]) => p);
      expect(crees.length).toBeGreaterThan(0);
      expect(await suite()).toMatchObject({ ok: true });
      expect(crees.every((p) => p.range)).toBe(true);
      expect([...taches.values()].every((t) => t.range)).toBe(true);
      expect(posts.get(3)!.jour).toBe("2027-01-12"); // le sujet reculé reprend sa place
      fiche = { ...fiche, statut: "propose", jours: ["2027-01-16"], suite: { lignes: SUITE }, changement: null };
    }
  });
  it("le sujet à reculer a été validé entre-temps : il garde sa place", async () => {
    posts.get(3)!.valide = true;
    await validerSuite(d, "u", 1, tout());
    expect(posts.get(3)!.jour).toBe("2027-01-12");
  });
});

describe("la veille, un autre salon déjà validé", () => {
  const relie = (x: Partial<PostRelie> & { id: number }): PostRelie => ({ salonId: 7, projetId: 15, projet: "Agence", role: "annonce", anglais: false, titre: "Je serai à Maison&Objet", reseau: "linkedin", format: "text", jour: "2027-01-14", heure: "08:30", etat: "a_rediger", ...x });
  beforeEach(() => {
    voisinage = { fiches: [{ ...fiche, id: 7, nom: "Maison&Objet", debut: "2027-01-14", jours: ["2027-01-15"], statut: "suivi" }], posts: [relie({ id: 440 }), relie({ id: 289, role: "apres", jour: "2027-01-21" })] };
    posts.set(440, { jour: "2027-01-14", salonId: 7, role: "annonce" }); posts.set(289, { jour: "2027-01-21", salonId: 7, role: "apres" });
  });
  it("valider ne recrée ni l'annonce ni le retour, même depuis une page ouverte avant", async () => {
    const avant = posts.size;
    expect(await validerSuite(d, "u", 1, tout())).toEqual({ ok: true });
    expect(posts.size).toBe(avant);
    expect(posts.get(3)!.jour).toBe("2027-01-12"); // rien à poser : le sujet garde sa place
    expect([posts.get(440)!.salonId, posts.get(289)!.salonId]).toEqual([7, 7]);
    expect(posts.get(332)!.salonId).toBe(1);
    expect([...fermes]).toEqual(["2027-01-16"]);
    expect(fiche.suite!.lignes.map((l) => l.cle)).toEqual(["jour-2027-01-16", "post-332", "messages"]);
  });
  it("le salon annulé emporte une annonce qui parlait aussi de l'autre : elle le sait", async () => {
    await validerSuite(d, "u", 1, tout());
    voisinage = { fiches: [{ ...fiche, id: 7, nom: "Maison&Objet", jours: ["2027-01-17"], statut: "suivi" }], posts: [] };
    fiche = { ...fiche, suite: { lignes: [lignePost({ cle: "annonce-15", contentId: 901 })] } };
    posts.set(901, { jour: "2027-01-12", salonId: 1, role: "annonce" });
    voisinage.posts = [relie({ id: 901, salonId: 1, titre: "Je serai à Who's Next", jour: "2027-01-12" })];
    expect(await annuler(d, "u", 1)).toEqual({ ok: true, messages: 9, alertes: ["« Je serai à Who's Next » parlait aussi de Maison&Objet : ce post est rangé, aucun autre ne le remplace."] });
  });
});

describe("le sujet qui cède sa place", () => {
  it("il a déjà changé de jour : il n'est pas déplacé une deuxième fois", async () => {
    posts.get(3)!.jour = "2027-02-25";
    await validerSuite(d, "u", 1, tout());
    expect(posts.get(3)!.jour).toBe("2027-02-25");
  });
});

describe("une proposition qui a vieilli", () => {
  it("l'annonce dont le jour est passé glisse à demain, et disparaît la veille du salon", () => {
    const annonce = (auj: string) => rafraichir({ lignes: SUITE }, ["2027-01-16"], auj).lignes.find((l) => l.cle === "annonce-15")?.jour;
    expect(annonce("2027-01-11")).toBe("2027-01-12");
    expect(annonce("2027-01-13")).toBe("2027-01-14");
    expect(annonce("2027-01-15")).toBeUndefined();
  });
});

describe("changer de jour", () => {
  beforeEach(async () => { await validerSuite(d, "u", 1, tout()); posts.get(900)!.valide = true; });
  it("le planning, les posts et la tâche suivent ; l'annonce déjà validée est à relire ; les messages sont retenus", async () => {
    expect(await changerJours(d, "u", 1, ["2027-01-18"])).toEqual({ ok: true, messages: 9 });
    expect(fiche).toMatchObject({ jours: ["2027-01-18"], signal: null, changement: { genre: "jour", anciens: ["2027-01-16"] } });
    expect([...fermes]).toEqual(["2027-01-18"]);
    expect(posts.get(332)!.jour).toBe("2027-01-18");
    expect(posts.get(900)).toMatchObject({ jour: "2027-01-12", valide: false });
    expect(posts.get(902)!.jour).toBe("2027-01-20"); // déjà après le retour : elle ne bouge pas sans raison
    expect([...taches.values()]).toEqual([{ jour: "2027-01-19" }]);
    expect(messages).toEqual(["suivi 2027-01-16"]);
  });
  it("le post d'après trop tôt recule du même écart, sur un jour travaillé", async () => {
    await changerJours(d, "u", 1, ["2027-01-20"]);
    expect(posts.get(902)!.jour).toBe("2027-01-25"); // 20 + 4 jours tombe un dimanche
  });
  it("avancé avant l'annonce : elle passe à la veille", async () => {
    await changerJours(d, "u", 1, ["2027-01-12"]);
    expect(posts.get(900)!.jour).toBe("2027-01-11");
    expect(fiche).toMatchObject({ debut: "2027-01-12", fin: "2027-01-18" });
    expect([...taches.values()]).toEqual([{ jour: "2027-01-13" }]);
  });
  it("un post déjà publié ne bouge pas", async () => {
    posts.get(900)!.publie = true;
    await changerJours(d, "u", 1, ["2027-01-12"]);
    expect(posts.get(900)!.jour).toBe("2027-01-12");
  });
  it("changé deux fois : les deux anciens jours restent connus ; revenir au premier le retire", async () => {
    await changerJours(d, "u", 1, ["2027-01-18"]);
    await changerJours(d, "u", 1, ["2027-01-17"]);
    expect(fiche.changement!.anciens).toEqual(["2027-01-16", "2027-01-18"]);
    await changerJours(d, "u", 1, ["2027-01-16"]);
    expect(fiche.changement!.anciens).toEqual(["2027-01-17", "2027-01-18"]);
  });
  it("refuse un jour passé, illisible ou une liste vide ; le même jour ne change rien", async () => {
    for (const j of [["2026-12-01"], ["demain"], []]) expect(await changerJours(d, "u", 1, j)).toEqual({ ok: false, raison: "dates" });
    expect(await changerJours(d, "u", 1, ["2027-01-16"])).toEqual({ ok: true, messages: 0 });
    expect(fiche.changement).toBeNull();
  });
  it("journée laissée libre à la validation : la nouvelle l'est aussi", async () => {
    fiche = { ...fiche, suite: { lignes: fiche.suite!.lignes.filter((l) => l.genre !== "jour") } }; fermes.clear();
    await changerJours(d, "u", 1, ["2027-01-18"]);
    expect(fermes.size).toBe(0);
  });
  it("plusieurs jours, le premier est fait : on peut garder, ajouter ou retirer la suite, le jour fait reste", async () => {
    fiche = { ...fiche, jours: ["2027-01-16", "2027-01-17"], signal: { jours: ["2027-01-18"], campagneId: 11 } }; aujourdhui = "2027-01-17";
    expect(await changerJours(d, "u", 1, ["2027-01-16", "2027-01-17"])).toEqual({ ok: true, messages: 0 });
    expect(fiche.signal).toBeNull();
    expect(await changerJours(d, "u", 1, ["2027-01-16", "2027-01-18"])).toMatchObject({ ok: true });
    expect(fiche.jours).toEqual(["2027-01-16", "2027-01-18"]);
    expect(await changerJours(d, "u", 1, ["2027-01-15", "2027-01-18"])).toEqual({ ok: false, raison: "dates" });
  });
  it("un post validé hors de la suite qui dit l'ancien jour redevient à relire", async () => {
    posts.set(77, { jour: "2027-01-13", salonId: null, role: null, valide: true }); horsSuite = [77];
    await changerJours(d, "u", 1, ["2027-01-18"]);
    expect(posts.get(77)).toMatchObject({ valide: false, jour: "2027-01-13" });
  });
  it("pas encore validé : le jour se corrige et la suite se refait", async () => {
    fiche = { ...fiche, statut: "propose", jours: [] };
    expect(await changerJours(d, "u", 1, ["2027-01-17"])).toEqual({ ok: true, messages: 0 });
    expect(fiche).toMatchObject({ statut: "propose", jours: ["2027-01-17"], suite: null, changement: null });
  });
  it("pas encore validée, mais la campagne disait un autre jour : l'ancien est retenu, les messages prêts aussi", async () => {
    fiche = { ...fiche, statut: "propose", jours: ["2027-01-16"] };
    expect(await changerJours(d, "u", 1, ["2027-01-17"])).toEqual({ ok: true, messages: 9 });
    expect(fiche).toMatchObject({ statut: "propose", suite: null, changement: { genre: "jour", anciens: ["2027-01-16"] } });
  });
});

describe("ne plus y aller", () => {
  beforeEach(async () => { await validerSuite(d, "u", 1, tout()); posts.get(332)!.valide = true; });
  it("ce que Naya a créé est rangé, ses posts à elle restent mais ne partent plus, le jour est rendu", async () => {
    expect(await annuler(d, "u", 1)).toEqual({ ok: true, messages: 9 });
    expect(fiche).toMatchObject({ statut: "annule", changement: { genre: "annulation", anciens: ["2027-01-16"] } });
    expect([posts.get(900)!.range, posts.get(902)!.range]).toEqual([true, true]);
    expect(posts.get(332)).toMatchObject({ salonId: null, valide: false });
    expect(posts.get(332)!.range).toBeUndefined();
    expect(fermes.size).toBe(0);
    expect([...taches.values()]).toEqual([{ jour: "2027-01-18", range: true }]);
  });
  it("interrompue : le nouvel essai va jusqu'au bout au lieu de répondre que c'est fait", async () => {
    const ranger = d.rangerPost;
    d.rangerPost = async () => { throw new Error("en cours de publication"); };
    await expect(annuler(d, "u", 1)).rejects.toThrow("en cours de publication");
    expect(fiche).toMatchObject({ statut: "annule", changement: { enCours: true } });
    d.rangerPost = ranger; aujourdhui = "2026-12-29";
    expect(await annuler(d, "u", 1)).toEqual({ ok: true, messages: 9 });
    expect([posts.get(900)!.range, posts.get(902)!.range, fermes.size, messages]).toEqual([true, true, 0, ["annule 2027-01-16"]]);
    expect(fiche.changement).toEqual({ genre: "annulation", le: "2026-12-28T09:00:00.000Z", anciens: ["2027-01-16"] });
  });
  it("déjà annulé : un deuxième appui ne défait rien de plus", async () => {
    await annuler(d, "u", 1);
    posts.get(332)!.valide = true; // réécrit et validé depuis
    expect(await annuler(d, "u", 1)).toEqual({ ok: true, messages: 0 });
    expect(posts.get(332)!.valide).toBe(true);
  });
  it("un post validé hors de la suite qui l'annonce redevient à relire", async () => {
    posts.set(77, { jour: "2027-01-13", salonId: null, role: null, valide: true }); horsSuite = [77];
    await annuler(d, "u", 1);
    expect(posts.get(77)).toMatchObject({ valide: false });
  });
  it("un jour est déjà fait : seuls les jours restants sont rendus, ses notes gardent leur suite", async () => {
    fiche = { ...fiche, jours: ["2027-01-16", "2027-01-17"] }; aujourdhui = "2027-01-17"; fermes.add("2027-01-17");
    expect(await annuler(d, "u", 1)).toMatchObject({ ok: true });
    expect(fiche).toMatchObject({ statut: "suivi", jours: ["2027-01-16"] });
    expect(fermes.has("2027-01-17")).toBe(false);
    expect(posts.get(902)!.range).toBeUndefined();
    expect([...posts.values()].every((p) => p.jour >= "2027-01-12")).toBe(true);
  });
  it("déjà parti à Metricool et impossible à retirer : elle est prévenue, une seule fois", async () => {
    const ranger = d.rangerPost;
    d.rangerPost = async (u, id) => { await ranger(u, id); return "Retire-le dans Metricool."; };
    expect(await annuler(d, "u", 1)).toEqual({ ok: true, messages: 9, alertes: ["Retire-le dans Metricool."] });
  });
  it("un post déjà publié n'est pas touché", async () => {
    posts.get(900)!.publie = true;
    await annuler(d, "u", 1);
    expect(posts.get(900)!.range).toBeUndefined();
  });
  it("finalement si : tout revient", async () => {
    await annuler(d, "u", 1);
    expect(await revenir(d, "u", 1)).toEqual({ ok: true });
    expect(fiche).toMatchObject({ statut: "suivi", changement: null });
    expect([posts.get(900)!.range, posts.get(332)!.salonId, [...fermes], [...taches.values()][0].range]).toEqual([false, 1, ["2027-01-16"], false]);
  });
  it("une proposition refusée : les messages prêts qui l'annoncent sont retenus, et elle peut revenir", async () => {
    fiche = { ...fiche, statut: "propose", suite: { lignes: SUITE } };
    expect(await annuler(d, "u", 1)).toEqual({ ok: true, messages: 9 });
    expect(fiche).toMatchObject({ statut: "ecarte", changement: { genre: "annulation", anciens: ["2027-01-16"] } });
    expect(messages).toEqual(["ecarte 2027-01-16"]);
    expect(await revenir(d, "u", 1)).toEqual({ ok: true });
    expect(fiche).toMatchObject({ statut: "propose", changement: null });
  });
});

describe("un jour rendu que plusieurs salons se partagent", () => {
  const jour = (j: string, visite: any = null): LigneSuite => ({ cle: `jour-${j}`, genre: "jour", jour: j, visite });
  const tient = (x: Partial<FicheSalon>, ...lignes: LigneSuite[]): FicheSalon => ({ ...fiche, statut: "suivi", suite: { lignes }, ...x });
  it("reste fermé pour l'autre salon suivi, jamais pour celui qui le rend", () => {
    const l = [tient({ id: 1 }, jour("2027-01-16")), tient({ id: 2 }, jour("2027-01-15"), jour("2027-01-16"))];
    expect(joursTenus(l, ["2027-01-16"], "2027-01-10", 1)).toEqual([{ id: 2, jours: ["2027-01-16"] }]);
    expect(joursTenus(l, ["2027-01-16"], "2027-01-10")).toHaveLength(2); // des vacances retirées : aucun salon ne le rend
  });
  it("une visite posée, un salon annulé ou un jour passé ne ferment rien", () => {
    const l = [tient({ id: 1 }, jour("2027-01-16", { id: 4, titre: "Visite", heure: null })), tient({ id: 2, statut: "annule" }, jour("2027-01-16")), tient({ id: 3 }, jour("2027-01-09"))];
    expect(joursTenus(l, ["2027-01-16", "2027-01-09"], "2027-01-10")).toEqual([]);
  });
});
