import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Regle } from "./pur";

const st = vi.hoisted(() => ({
  reglesDuProjet: vi.fn(),
  regleDe: vi.fn(),
  creerRegle: vi.fn(),
  retirerRegle: vi.fn(),
}));
const s = vi.hoisted(() => ({ getProject: vi.fn(), getProjects: vi.fn() }));
const actif = vi.hoisted(() => ({ v: true, communaute: true }));
const dp = vi.hoisted(() => ({ propositionsEnAttente: vi.fn() }));
const juge = vi.hoisted(() => ({ regleEquivalente: vi.fn() }));
vi.mock("../agent/depot", () => ({ depot: dp }));
vi.mock("./meme-regle", () => juge);
vi.mock("./stockage", () => st);
vi.mock("../../storage", () => ({ storage: s }));
vi.mock("../fil/interrupteur", () => ({ reglesContenuActivesPour: () => actif.v, communauteActivePour: () => actif.communaute }));

const { OUTIL_RETENIR_REGLE, OUTIL_REPRENDRE_REGLES } = await import("./outils");
const ctx = { userId: "u", maintenant: new Date("2026-12-07T09:00:00Z"), fuseau: "Europe/Paris" };
const apercu = (a: any) => OUTIL_RETENIR_REGLE.aValider.apercu(ctx, a);
const regle = (id: number, texte: string): Regle => ({ id, projectId: 16, texte, sens: "suivre", source: "note" });

beforeEach(() => {
  vi.clearAllMocks();
  actif.v = true;
  actif.communaute = true;
  s.getProject.mockResolvedValue({ id: 16, name: "Jeanne — Personal branding" });
  s.getProjects.mockResolvedValue([{ id: 16, name: "Jeanne — Personal branding" }, { id: 15, name: "Agence JMD" }]);
  st.reglesDuProjet.mockResolvedValue([]);
  st.creerRegle.mockImplementation(async (_u: string, r: any) => ({ id: 50, ...r }));
  st.retirerRegle.mockResolvedValue(true);
  dp.propositionsEnAttente.mockResolvedValue([]);
  juge.regleEquivalente.mockResolvedValue(null);
});

describe("retenir_regle — aperçu", () => {
  it("interrupteur coupé : fil_inactif", async () => {
    actif.v = false;
    expect(await apercu({ projetId: 16, texte: "Plus direct", sens: "suivre" })).toEqual({ erreur: "fil_inactif" });
  });
  it("projet d'une autre : introuvable", async () => {
    s.getProject.mockResolvedValue(undefined);
    expect(await apercu({ projetId: 99, texte: "Plus direct", sens: "suivre" })).toEqual({ erreur: "introuvable" });
  });
  it("texte vide", async () => {
    expect(await apercu({ projetId: 16, texte: "   ", sens: "suivre" })).toEqual({ erreur: "texte_vide" });
  });
  it("doublon : deja_retenue", async () => {
    st.reglesDuProjet.mockResolvedValue([regle(3, "Jamais de ton corporate")]);
    expect(await apercu({ projetId: 16, texte: "jamais de ton corporate.", sens: "eviter" })).toEqual({ erreur: "deja_retenue" });
  });
  it("20 règles sans remplacement : plafond_atteint ; avec : l'ancienne est montrée", async () => {
    st.reglesDuProjet.mockResolvedValue(Array.from({ length: 20 }, (_, i) => regle(i + 1, `Règle ${i + 1}`)));
    expect(await apercu({ projetId: 16, texte: "Plus direct", sens: "suivre" })).toEqual({ erreur: "plafond_atteint" });
    const a: any = await apercu({ projetId: 16, texte: "Plus direct", sens: "suivre", remplace: 4 });
    expect(a.changements[0]).toEqual({ libelle: "Règle", avant: "Règle 4", apres: "Plus direct" });
    expect(a.resume).toBe("Retenir pour Jeanne — Personal branding : « Plus direct »");
  });
  it("remplacement inconnu", async () => {
    expect(await apercu({ projetId: 16, texte: "Plus direct", sens: "suivre", remplace: 77 })).toEqual({ erreur: "remplace_inconnue" });
  });
  it("toutes les marques", async () => {
    const a: any = await apercu({ projetId: null, texte: "Plus direct", sens: "suivre" });
    expect(a.resume).toBe("Retenir pour toutes tes marques : « Plus direct »");
    expect(st.reglesDuProjet).toHaveBeenCalledWith("u", null, "contenu");
  });
});

describe("retenir_regle — exécution", () => {
  it("crée la règle puis retire celle qu'elle remplace", async () => {
    st.reglesDuProjet.mockResolvedValue([regle(4, "Ton neutre")]);
    const b = await OUTIL_RETENIR_REGLE.aValider.executer(ctx, { projetId: 16, texte: "Plus direct", sens: "suivre", remplace: 4, source: "note", sourceRef: "812" });
    expect(st.creerRegle).toHaveBeenCalledWith("u", { projectId: 16, texte: "Plus direct", sens: "suivre", source: "note", sourceRef: "812", portee: "contenu" });
    expect(st.retirerRegle).toHaveBeenCalledWith("u", 4);
    expect(st.creerRegle.mock.invocationCallOrder[0]).toBeLessThan(st.retirerRegle.mock.invocationCallOrder[0]);
    expect(b.reussis).toEqual(["Retenu : « Plus direct »"]);
  });
  it("source par défaut : conversation", async () => {
    await OUTIL_RETENIR_REGLE.aValider.executer(ctx, { projetId: 16, texte: "Plus direct", sens: "suivre" });
    expect(st.creerRegle.mock.calls[0][1].source).toBe("conversation");
  });
});

describe("retenir_regle — portée communauté", () => {
  it("aperçu : les réponses du projet, doublon cherché dans les règles communauté seulement", async () => {
    const a: any = await apercu({ projetId: 16, texte: "Toujours tutoyer", sens: "suivre", portee: "communaute" });
    expect(a.resume).toBe("Retenir pour les réponses de Jeanne — Personal branding : « Toujours tutoyer »");
    expect(st.reglesDuProjet).toHaveBeenCalledWith("u", 16, "communaute");
  });
  it("exécution : règle créée avec la portée communauté", async () => {
    await OUTIL_RETENIR_REGLE.aValider.executer(ctx, { projetId: 16, texte: "Toujours tutoyer", sens: "suivre", source: "note", sourceRef: "communaute:9", portee: "communaute" });
    expect(st.creerRegle.mock.calls[0][1]).toMatchObject({ portee: "communaute", sourceRef: "communaute:9" });
    expect(st.reglesDuProjet).toHaveBeenCalledWith("u", 16, "communaute");
  });
  it("communauté coupée : fil_inactif, même si les règles de contenu sont actives", async () => {
    actif.communaute = false;
    expect(await apercu({ projetId: 16, texte: "Toujours tutoyer", sens: "suivre", portee: "communaute" })).toEqual({ erreur: "fil_inactif" });
  });
  it("communauté sans projet : refusé", async () => {
    expect(await apercu({ projetId: null, texte: "Toujours tutoyer", sens: "suivre", portee: "communaute" })).toEqual({ erreur: "introuvable" });
  });
});

describe("reprendre_regles", () => {
  const args = { regles: [
    { projetId: 16, texte: "1 à 2 reels par semaine", sens: "suivre" as const },
    { projetId: 15, texte: "Pas de post : les actus tournent déjà", sens: "suivre" as const },
    { projetId: null, texte: "Prioriser l'édito", sens: "suivre" as const },
  ] };
  it("aperçu : la phrase de reprise, une ligne par règle", async () => {
    const a: any = await OUTIL_REPRENDRE_REGLES.aValider.apercu(ctx, args);
    expect(a.resume).toBe("J'ai retrouvé 3 choses que tu m'as dites sur ton contenu. Lesquelles je garde ?");
    expect(a.changements.map((c: any) => c.libelle)).toEqual(["Jeanne — Personal branding", "Agence JMD", "Toutes mes marques"]);
  });
  it("exécution : seulement les lignes retenues, sans doublon", async () => {
    await OUTIL_REPRENDRE_REGLES.aValider.executer(ctx, { ...args, lignesRetenues: [1] } as any);
    expect(st.creerRegle).toHaveBeenCalledTimes(1);
    expect(st.creerRegle.mock.calls[0][1]).toMatchObject({ projectId: 15, source: "reprise" });
  });
  it("exécution : une règle déjà retenue est sautée", async () => {
    st.reglesDuProjet.mockImplementation(async (_u: string, p: number | null) => (p === 16 ? [regle(1, "1 à 2 reels par semaine")] : []));
    await OUTIL_REPRENDRE_REGLES.aValider.executer(ctx, args as any);
    expect(st.creerRegle).toHaveBeenCalledTimes(2);
  });
});

describe("schémas", () => {
  it("le projet est facultatif (absent = toutes les marques), pour le validateur d'arguments", () => {
    expect((OUTIL_RETENIR_REGLE.schema as any).required).toEqual(["texte", "sens"]);
    expect((OUTIL_REPRENDRE_REGLES.schema as any).properties.regles.items.required).toEqual(["texte", "sens"]);
  });
});

describe("relecture à la validation (revue finale I1)", () => {
  const exec = (a: any) => OUTIL_RETENIR_REGLE.aValider.executer(ctx, a);
  it("une règle identique validée entre-temps : rien n'est créé", async () => {
    st.reglesDuProjet.mockResolvedValue([regle(9, "Plus direct")]);
    const b = await exec({ projetId: 16, texte: "plus direct.", sens: "suivre" });
    expect(st.creerRegle).not.toHaveBeenCalled();
    expect(b.echecs.length).toBe(1);
  });
  it("plafond atteint entre-temps : rien n'est créé", async () => {
    st.reglesDuProjet.mockResolvedValue(Array.from({ length: 20 }, (_, i) => regle(i + 1, `Règle ${i + 1}`)));
    const b = await exec({ projetId: 16, texte: "Plus direct", sens: "suivre" });
    expect(st.creerRegle).not.toHaveBeenCalled();
    expect(b.echecs.length).toBe(1);
  });
  it("la règle à remplacer a déjà été retirée : rien n'est créé", async () => {
    st.reglesDuProjet.mockResolvedValue([regle(5, "Autre")]);
    const b = await exec({ projetId: 16, texte: "Plus direct", sens: "suivre", remplace: 4 });
    expect(st.creerRegle).not.toHaveBeenCalled();
    expect(st.retirerRegle).not.toHaveBeenCalled();
    expect(b.echecs.length).toBe(1);
  });
  it("interrupteur coupé entre-temps : rien n'est créé", async () => {
    actif.v = false;
    const b = await exec({ projetId: 16, texte: "Plus direct", sens: "suivre" });
    expect(st.creerRegle).not.toHaveBeenCalled();
    expect(b.echecs.length).toBe(1);
  });
  it("reprise : le plafond vaut aussi à la validation", async () => {
    const base = Array.from({ length: 19 }, (_, i) => regle(i + 1, `Règle ${i + 1}`));
    st.reglesDuProjet.mockImplementation(async (_u: string, p: number | null) => (p === 16 ? base : []));
    st.creerRegle.mockImplementation(async (_u: string, r: any) => { const n = { id: 60 + base.length, ...r }; base.push(n); return n; });
    await OUTIL_REPRENDRE_REGLES.aValider.executer(ctx, { regles: [
      { projetId: 16, texte: "A", sens: "suivre" }, { projetId: 16, texte: "B", sens: "suivre" },
    ] } as any);
    expect(st.creerRegle).toHaveBeenCalledTimes(1);
  });
});

describe("retenir_regle : source metricool", () => {
  it("validerArgs accepte source: metricool", async () => {
    const { validerArgs } = await import("../agent/registre");
    expect(validerArgs(OUTIL_RETENIR_REGLE.schema, { projetId: 16, texte: "Ton direct", sens: "suivre", source: "metricool", sourceRef: "mc-42" })).toBeNull();
    expect(validerArgs(OUTIL_RETENIR_REGLE.schema, { texte: "x", sens: "suivre", source: "inconnue" })).not.toBeNull();
  });
});

describe("doublons reformulés ou déjà proposés (10 déc. 2026 : la même consigne validée deux fois)", () => {
  const enAttente = (texte: string, projetId: number | null = 16, extra: any = {}) => ({ id: 1, outil: "retenir_regle", arguments: { projetId, texte, sens: "suivre", ...extra } });
  it("le même texte déjà proposé pour la marque : deja_proposee, sans appel au juge", async () => {
    dp.propositionsEnAttente.mockResolvedValue([enAttente("Un seul post News par semaine.")]);
    expect(await apercu({ projetId: 16, texte: "un seul post news par semaine", sens: "suivre" })).toEqual({ erreur: "deja_proposee" });
    expect(juge.regleEquivalente).not.toHaveBeenCalled();
  });
  it("le juge compare aux règles actives puis aux propositions en attente de la même marque et portée seulement", async () => {
    st.reglesDuProjet.mockResolvedValue([regle(12, "Sur LinkedIn, un seul post News par semaine")]);
    dp.propositionsEnAttente.mockResolvedValue([
      enAttente("Les Reels #ReadingRoom ne comptent pas"), enAttente("Autre marque", 15), enAttente("Réponses courtes", 16, { portee: "communaute" }),
    ]);
    juge.regleEquivalente.mockResolvedValueOnce(0);
    expect(await apercu({ projetId: 16, texte: "LinkedIn : une news par semaine", sens: "suivre" })).toEqual({ erreur: "deja_retenue" });
    expect(juge.regleEquivalente).toHaveBeenCalledWith("u", 16, "LinkedIn : une news par semaine",
      ["Sur LinkedIn, un seul post News par semaine", "Les Reels #ReadingRoom ne comptent pas"]);
    juge.regleEquivalente.mockResolvedValueOnce(1);
    expect(await apercu({ projetId: 16, texte: "Ne pas compter les ReadingRoom", sens: "suivre" })).toEqual({ erreur: "deja_proposee" });
  });
  it("aucune équivalente : la proposition passe", async () => {
    st.reglesDuProjet.mockResolvedValue([regle(12, "Plus de reels")]);
    expect(await apercu({ projetId: 16, texte: "Moins de carrousels", sens: "suivre" })).toMatchObject({ resume: expect.any(String) });
  });
  it("un remplacement n'est pas comparé à la règle qu'il remplace", async () => {
    st.reglesDuProjet.mockResolvedValue([regle(12, "Un post News par semaine"), regle(13, "Plus de reels")]);
    await apercu({ projetId: 16, texte: "Deux posts News par semaine", sens: "suivre", remplace: 12 });
    expect(juge.regleEquivalente.mock.calls[0][3]).toEqual(["Plus de reels"]);
  });
  it("à la validation : une jumelle reformulée déjà retenue → rien n'est créé", async () => {
    st.reglesDuProjet.mockResolvedValue([regle(14, "Sur LinkedIn, un seul post News par semaine")]);
    juge.regleEquivalente.mockResolvedValue(0);
    const b = await OUTIL_RETENIR_REGLE.aValider.executer(ctx, { projetId: 16, texte: "LinkedIn : une news hebdo, les 3 par jour sont abandonnées", sens: "suivre" });
    expect(st.creerRegle).not.toHaveBeenCalled();
    expect(b.echecs).toEqual(["Une règle dit déjà la même chose : rien n'a été ajouté."]);
  });
});
