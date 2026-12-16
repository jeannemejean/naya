import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  accueilsEnAttente, dejaTraitee, executerAccueil, lignesAccueil, preparerAccueil, type DepsAccueil,
} from "./accueil-client";

const MAINTENANT = new Date("2026-12-16T10:00:00Z"); // mercredi
const lead: any = { id: 7, name: "Claire Martin", company: "Maison Martin", email: "claire@maison.test", stage: "signed", projectId: 3, prospectionCampaignId: 5 };
const projet = (x: any = {}) => ({ id: 40, name: "Maison Martin", ...x });

let n = 0;
const deps = (x: Partial<DepsAccueil> = {}): DepsAccueil => ({
  actif: () => true,
  lead: vi.fn(async () => lead),
  jours: vi.fn(async () => ({ aujourdhui: "2026-12-16", joursTravail: new Set(["mon", "tue", "wed", "thu", "fri"]) })),
  projetParent: vi.fn(async () => 3),
  projets: vi.fn(async () => [{ id: 3, name: "Agence JMD" }]),
  clients: vi.fn(async () => []),
  creerProjet: vi.fn(async () => projet()),
  creerClient: vi.fn(async () => ({ id: 60 })),
  creerTache: vi.fn(async () => ({ ok: true as const, tache: { id: ++n } as any })),
  rediger: vi.fn(async () => "Le brief."),
  propositions: vi.fn(async () => []),
  enAttente: vi.fn(async () => []),
  proposer: vi.fn(async () => ({ id: 90 })),
  completer: vi.fn(async () => true),
  ...x,
});
const taches = (d: DepsAccueil) => (d.creerTache as any).mock.calls.map((c: any[]) => c[1]);
beforeEach(() => { n = 0; });

describe("les lignes proposées", () => {
  const SEM = new Set(["mon", "tue", "wed", "thu", "fri"]);
  it("client, projet, puis trois tâches sur les trois jours travaillés suivants", () => {
    expect(lignesAccueil(lead, "2026-12-16", SEM)).toEqual([
      { genre: "client", nom: "Maison Martin", contact: "Claire" },
      { genre: "projet", nom: "Maison Martin" },
      { genre: "tache", cle: "bienvenue", jour: "2026-12-17" },
      { genre: "tache", cle: "lancement", jour: "2026-12-18" },
      { genre: "tache", cle: "acces", jour: "2026-12-21" },
    ]);
  });
  it("sans entreprise : la personne est le client, sans contact répété", () => {
    expect(lignesAccueil({ ...lead, company: "  " }, "2026-12-16", SEM)[0]).toEqual({ genre: "client", nom: "Claire Martin", contact: null });
  });
  it("aucun jour travaillé : toujours cinq lignes, les tâches sans date", () => {
    const l = lignesAccueil(lead, "2026-12-16", new Set());
    expect(l).toHaveLength(5);
    expect(l[2]).toEqual({ genre: "tache", cle: "bienvenue", jour: null });
  });
});

describe("préparer la proposition", () => {
  it("la proposition existe avant que le brief soit écrit", async () => {
    let finir!: (t: string) => void;
    const d = deps({ rediger: vi.fn(() => new Promise<string>((r) => { finir = r; })) });
    const p = preparerAccueil("u", 7, MAINTENANT, d);
    await vi.waitFor(() => expect(d.rediger).toHaveBeenCalled());
    expect(d.proposer).toHaveBeenCalledWith("u", { leadId: 7 }, MAINTENANT);
    expect(d.completer).not.toHaveBeenCalled();
    finir("Le brief.");
    expect(await p).toBe("proposee");
    expect(d.completer).toHaveBeenCalledWith("u", 90, { leadId: 7, brief: "Le brief." });
  });
  it("une rédaction qui lève ne perd pas la proposition", async () => {
    const d = deps({ rediger: vi.fn(async () => { throw new Error("x"); }) });
    expect(await preparerAccueil("u", 7, MAINTENANT, d)).toBe("proposee");
  });
  it("hors du fil, ou plus signé : rien", async () => {
    const a = deps({ actif: () => false });
    expect(await preparerAccueil("u", 7, MAINTENANT, a)).toBe("inactif");
    const b = deps({ lead: vi.fn(async () => ({ ...lead, stage: "in_discussion" })) });
    expect(await preparerAccueil("u", 7, MAINTENANT, b)).toBe("pas_signe");
    for (const d of [a, b]) expect(d.proposer).not.toHaveBeenCalled();
  });
  it("une seule proposition par prospect : « Non merci » et « validée » sont définitifs", () => {
    const p = (statut: string, leadId = 7, expireA = "2027-05-01T00:00:00Z") => ({ statut, arguments: { leadId }, expireA: new Date(expireA) });
    for (const s of ["en_attente", "validee", "annulee"]) expect(dejaTraitee([p(s)], 7, MAINTENANT)).toBe(true);
    expect(dejaTraitee([p("annulee", 8)], 7, MAINTENANT)).toBe(false);
  });
  it("une proposition seulement expirée n'empêche pas d'en refaire une", () => {
    const p = (statut: string, expireA: string) => ({ statut, arguments: { leadId: 7 }, expireA: new Date(expireA) });
    expect(dejaTraitee([p("expiree", "2027-05-01T00:00:00Z"), p("en_attente", "2026-12-01T00:00:00Z")], 7, MAINTENANT)).toBe(false);
  });
  it("deux passages à « Signé » en même temps : une seule proposition", async () => {
    const d = deps();
    const r = await Promise.all([preparerAccueil("u", 7, MAINTENANT, d), preparerAccueil("u", 7, MAINTENANT, d)]);
    expect(r.sort()).toEqual(["deja", "proposee"]);
    expect(d.proposer).toHaveBeenCalledTimes(1);
  });
});

describe("valider", () => {
  it("tout coché : le projet avec son brief, le client, trois tâches datées reliées aux deux", async () => {
    const d = deps();
    const b = await executerAccueil("u", { leadId: 7, brief: "Le brief." }, d);
    expect(b.echecs).toEqual([]);
    expect(b.reussis).toHaveLength(5);
    expect(d.creerProjet).toHaveBeenCalledWith("u", expect.objectContaining({
      name: "Maison Martin", type: "Client Project", projectKind: "client", clientName: "Maison Martin", clientContact: "Claire Martin", clientBrief: "Le brief.",
    }));
    expect(d.creerClient).toHaveBeenCalledWith("u", expect.objectContaining({
      parentProjectId: 3, name: "Maison Martin", contactName: "Claire Martin", email: "claire@maison.test", lifecycleStage: "onboarding",
    }));
    expect(taches(d).map((t: any) => [t.scheduledDate, t.projectId, t.clientId])).toEqual([["2026-12-17", 40, 60], ["2026-12-18", 40, 60], ["2026-12-21", 40, 60]]);
    expect(taches(d)[0].title).toBe("Envoyer le mail de bienvenue à Claire");
  });
  it("jamais rattachées au prospect : supprimer la fiche ne supprime pas l'accueil du client", async () => {
    const d = deps();
    await executerAccueil("u", { leadId: 7 }, d);
    expect(taches(d).every((t: any) => t.leadId === undefined && t.milestoneId === undefined)).toBe(true);
  });
  it("validée trois semaines plus tard : les tâches tombent dans l'avenir", async () => {
    const d = deps({ jours: vi.fn(async () => ({ aujourdhui: "2027-01-08", joursTravail: new Set(["mon", "tue", "wed", "thu", "fri"]) })) });
    await executerAccueil("u", { leadId: 7 }, d);
    expect(taches(d).map((t: any) => t.scheduledDate)).toEqual(["2027-01-11", "2027-01-12", "2027-01-13"]);
  });
  it("lignes décochées : elles ne sont pas créées", async () => {
    const d = deps();
    await executerAccueil("u", { leadId: 7, lignesRetenues: [0, 1, 3] }, d);
    expect(taches(d)).toHaveLength(1);
    expect(taches(d)[0]).toMatchObject({ scheduledDate: "2026-12-18", title: "Caler l'appel de lancement avec Claire" });
  });
  it("client décoché : tâches sans client ; projet décoché : tâches sur le projet parent", async () => {
    const a = deps();
    await executerAccueil("u", { leadId: 7, lignesRetenues: [1, 2] }, a);
    expect(a.creerClient).not.toHaveBeenCalled();
    expect(taches(a)[0]).toMatchObject({ projectId: 40, clientId: null });
    const b = deps();
    await executerAccueil("u", { leadId: 7, lignesRetenues: [0, 2] }, b);
    expect(b.creerProjet).not.toHaveBeenCalled();
    expect(taches(b)[0]).toMatchObject({ projectId: 3, clientId: 60 });
  });
  it("client et projet du même nom déjà là : repris, jamais en double", async () => {
    const d = deps({
      clients: vi.fn(async () => [{ id: 61, name: "maison martin " }]), projets: vi.fn(async () => [{ id: 41, name: "Maison Martin" }]),
    });
    const b = await executerAccueil("u", { leadId: 7 }, d);
    expect(d.creerClient).not.toHaveBeenCalled();
    expect(d.creerProjet).not.toHaveBeenCalled();
    expect(taches(d)[0]).toMatchObject({ projectId: 41, clientId: 61 });
    expect(b.reussis[0]).toMatch(/déjà/);
  });
  it("la création du client échoue : le projet et les tâches existent quand même, l'échec est dit", async () => {
    const d = deps({ creerClient: vi.fn(async () => { throw new Error("base"); }) });
    const b = await executerAccueil("u", { leadId: 7 }, d);
    expect(b.echecs).toEqual(["Client : Maison Martin"]);
    expect(b.reussis).toHaveLength(4);
    expect(taches(d)[0]).toMatchObject({ projectId: 40, clientId: null });
  });
  it("une tâche refusée : dite, les autres passent", async () => {
    const d = deps({ creerTache: vi.fn().mockResolvedValueOnce({ ok: false, status: 400, message: "x" }).mockResolvedValue({ ok: true, tache: { id: 1 } }) });
    const b = await executerAccueil("u", { leadId: 7 }, d);
    expect(b.echecs).toHaveLength(1);
    expect(b.reussis).toHaveLength(4);
  });
  it("aucun projet parent : le client se range sous le projet qu'on vient de créer", async () => {
    const d = deps({ projetParent: vi.fn(async () => null) });
    await executerAccueil("u", { leadId: 7 }, d);
    expect(d.creerClient).toHaveBeenCalledWith("u", expect.objectContaining({ parentProjectId: 40 }));
  });
  it("brief pas encore prêt au clic : écrit à ce moment-là", async () => {
    const d = deps();
    await executerAccueil("u", { leadId: 7 }, d);
    expect(d.creerProjet).toHaveBeenCalledWith("u", expect.objectContaining({ clientBrief: "Le brief." }));
  });
  it("projet décoché : aucun brief à écrire, aucun appel à l'IA", async () => {
    const d = deps();
    await executerAccueil("u", { leadId: 7, lignesRetenues: [0] }, d);
    expect(d.rediger).not.toHaveBeenCalled();
  });
});

describe("la proposition affichée", () => {
  const p = (id: number, leadId: number) => ({ id, arguments: { leadId } });
  it("rend les lignes du jour, pour les prospects encore signés seulement", async () => {
    const d = deps({
      enAttente: vi.fn(async () => [p(90, 7), p(91, 8), p(92, 9)]),
      lead: vi.fn(async (_u: string, id: number) => (id === 7 ? lead : id === 8 ? { ...lead, id: 8, stage: "in_discussion" } : undefined)),
    });
    const v = await accueilsEnAttente("u", MAINTENANT, d);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ propositionId: 90, leadId: 7, nom: "Claire Martin" });
    expect(v[0].lignes).toHaveLength(5);
  });
  it("hors du fil : rien", async () => {
    expect(await accueilsEnAttente("u", MAINTENANT, deps({ actif: () => false, enAttente: vi.fn(async () => [p(90, 7)]) }))).toEqual([]);
  });
});
