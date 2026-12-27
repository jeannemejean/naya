// Une réponse va là où elle sert, sans jamais écraser ce qu'elle a écrit. Dépendances en mémoire.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { filDe, lireDate, rangerReponse, type DepsReponses } from "./reponses";
import { rangerResultat, type DepsResultats, type TacheLue } from "./resultats";

let d: { [K in keyof DepsReponses]: ReturnType<typeof vi.fn> };
const rep = () => d as unknown as DepsReponses;
beforeEach(() => {
  d = {
    projet: vi.fn(async (_u, id) => (id === 7 ? { id: 7, nom: "Lune", note: "Ancienne note", principal: false } : null)),
    objectif: vi.fn(async (_u, id) => (id === 12 ? { id: 12, projetId: 7, titre: "Signer 3 clients", cible: null, actuel: "1", echeance: null } : id === 99 ? { id: 99, projetId: 8, titre: "x", cible: null, actuel: null, echeance: null } : null)),
    adn: vi.fn(async () => ({ propre: true, champs: { priceRange: null, offers: "Audit" } })),
    majAdn: vi.fn(), majObjectif: vi.fn(), majNote: vi.fn(), creerPreuve: vi.fn(async () => 5), retenir: vi.fn(async () => 500),
  };
});
const ranger = (cle: any, texte: string, objectifId: number | null = null) => rangerReponse(rep(), { userId: "u1", projetId: 7, cle, objectifId, texte });

describe("rangerReponse", () => {
  it("champ vide : rempli, et daté en mémoire", async () => {
    expect(await ranger("tarifs", "900 €")).toMatchObject({ range: "champ", souvenirId: 500, ecrit: { table: "brand_dna", id: 7, avant: { priceRange: null }, apres: { priceRange: "900 €" } } });
    expect(d.majAdn).toHaveBeenCalledWith("u1", 7, { priceRange: "900 €" });
    expect(d.retenir).toHaveBeenCalledWith("u1", 7, expect.stringContaining("900 €"), "cap", "reponse:tarifs");
  });
  it("champ déjà rempli : jamais écrasé, la réponse vit en mémoire", async () => {
    expect(await ranger("offre", "Autre offre")).toMatchObject({ range: "memoire", ecrit: null });
    expect(d.majAdn).not.toHaveBeenCalled();
  });
  it("projet secondaire sans identité propre : celle de la marque principale n'est pas touchée", async () => {
    d.adn.mockResolvedValue({ propre: false, champs: {} });
    expect(await ranger("tarifs", "900 €")).toMatchObject({ range: "memoire" });
    expect(d.majAdn).not.toHaveBeenCalled();
  });
  it("où en est le projet : mis à jour, l'ancienne note est gardée", async () => {
    await ranger("situation", "Le pilote tourne");
    expect(d.retenir).toHaveBeenCalledWith("u1", 7, expect.stringContaining("Ancienne note"), "founder", "ancienne_situation");
    expect(d.majNote).toHaveBeenCalledWith("u1", 7, "Le pilote tourne");
  });
  it("objectif : chiffre, date ; une date illisible ou l'objectif d'un autre projet est refusé, rien d'écrit", async () => {
    expect(await ranger("objectif_actuel", "2", 12)).toMatchObject({ ecrit: { table: "project_goals", avant: { currentValue: "1" }, apres: { currentValue: "2" } } });
    expect(await ranger("objectif_echeance", "2027-02-30", 12)).toEqual({ erreur: "date_invalide" });
    expect(await ranger("objectif_cible", "3", 99)).toEqual({ erreur: "objectif_introuvable" });
    expect(d.retenir).toHaveBeenCalledTimes(1);
  });
  it("objectif porté par une stratégie : cible et date vivent en mémoire, l'objectif n'est pas changé à côté", async () => {
    d.objectif.mockResolvedValue({ id: 12, projetId: 7, titre: "Signer 3 clients", cible: null, actuel: "1", echeance: null, strategie: true });
    expect(await ranger("objectif_cible", "5", 12)).toMatchObject({ range: "memoire", ecrit: null });
    expect(await ranger("objectif_echeance", "2027-06-30", 12)).toMatchObject({ range: "memoire", ecrit: null });
    expect(d.majObjectif).not.toHaveBeenCalled();
    expect(await ranger("objectif_actuel", "2", 12)).toMatchObject({ range: "champ" });
  });
  it("une preuve est proposée, jamais citable d'office ; projet d'une autre : refusé", async () => {
    expect(await ranger("preuve", "+40 % de demandes")).toMatchObject({ ecrit: { table: "project_proofs", id: 5, avant: null } });
    expect(await rangerReponse(rep(), { userId: "u1", projetId: 8, cle: "offre", objectifId: null, texte: "x" })).toEqual({ erreur: "projet_introuvable" });
  });
  it("ce qui est privé n'entre jamais dans le fil relu pour écrire à des inconnus", () => {
    for (const c of ["contraintes", "revenu", "situation", "objectif_actuel", "preuve", "succes", "parcours"] as const) expect(filDe(c), c).toBe("founder");
    expect(lireDate("2027-01-31")?.toISOString()).toBe("2027-01-31T12:00:00.000Z");
  });
});

describe("rangerResultat", () => {
  const tache = (resultat: unknown, over: Partial<TacheLue> = {}): TacheLue => ({ id: 3, title: "Fixer le prix", projectId: 7, goalId: null, actionData: { resultat }, ...over });
  const deps = (t: TacheLue | null, actifs = [{ id: 12 }]) => ({
    tache: vi.fn(async () => t), objectifsActifs: vi.fn(async () => actifs), nomProjet: vi.fn(async () => "Lune"),
    souvenir: vi.fn(async () => 600), livrable: vi.fn(async () => {}), reponses: rep(),
  }) satisfies DepsResultats;
  const envoyer = (x: ReturnType<typeof deps>, texte = "900 €") => rangerResultat(x, { userId: "u1", tacheId: 3, texte });

  it("avec une clé : rangé à sa place, gardé sur la tâche, un seul souvenir", async () => {
    const x = deps(tache({ question: "Quel prix as-tu retenu ?", cle: "tarifs" }));
    expect(await envoyer(x)).toEqual({ ok: true, cle: "tarifs" });
    expect(x.souvenir).not.toHaveBeenCalled();
    expect(x.livrable).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), "u1", "900 €", 500);
  });
  it("sans clé : en mémoire privée, avec la question", async () => {
    const x = deps(tache({ question: "Qu'a dit la cliente du devis ?", cle: null }));
    await envoyer(x, "Elle hésite sur le délai");
    expect(x.souvenir).toHaveBeenCalledWith("u1", 7, expect.stringMatching(/cliente du devis.*\n.*délai/s));
  });
  it("objectif : celui de la tâche, sinon l'unique objectif actif ; ambigu, la réponse n'est pas perdue", async () => {
    const r = { question: "Combien de clients signés ?", cle: "objectif_actuel" };
    expect(await envoyer(deps(tache(r)), "2")).toEqual({ ok: true, cle: "objectif_actuel" });
    const x = deps(tache(r), [{ id: 12 }, { id: 13 }]);
    expect(await envoyer(x, "2")).toEqual({ ok: true, cle: null });
    expect(x.souvenir).toHaveBeenCalled();
  });
  it("tâche d'une autre, sans question, ou réponse vide : rien d'écrit", async () => {
    expect(await envoyer(deps(null))).toEqual({ erreur: "introuvable" });
    expect(await envoyer(deps(tache(null)))).toEqual({ erreur: "sans_question" });
    expect(await envoyer(deps(tache({ question: "Quel prix as-tu retenu ?" })), "  ")).toEqual({ erreur: "reponse_vide" });
  });
});
