// L'outil « accueillir_client » dans le moteur de propositions réel : registre, empreinte, validation.
import { beforeEach, describe, expect, it, vi } from "vitest";

const lead: any = { id: 7, userId: "u", name: "Claire Martin", company: "Maison Martin", email: null, stage: "signed", projectId: 3, prospectionCampaignId: null };
const storageMock = {
  getLead: vi.fn(), getUserPreferences: vi.fn(async () => ({})), getProject: vi.fn(async (id: number) => ({ id })),
  getProjects: vi.fn(async () => [{ id: 3, name: "Agence" }]), getClients: vi.fn(async () => []),
  createClient: vi.fn(async (c: any) => ({ id: 60, ...c })), getPrimaryProject: vi.fn(),
};
vi.mock("../../storage", () => ({ storage: storageMock }));
vi.mock("../../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("../fil/interrupteur", async (orig) => ({ ...(await orig() as any), filActifPour: (u: string) => u === "u" }));
const lignes: any[] = [];
vi.mock("../agent/depot", () => ({ depot: {
  ajouterProposition: vi.fn(async (userId: string, outil: string, args: any, changements: any, empreinte: any, expireA: Date) => {
    const p = { id: lignes.length + 1, userId, outil, arguments: args, changements, empreinte, statut: "en_attente", expireA };
    lignes.push(p); return p;
  }),
  propositionsCreeesDepuis: vi.fn(async () => lignes), propositionsEnAttente: vi.fn(async () => lignes.filter((l) => l.statut === "en_attente")),
  getProposition: vi.fn(async (id: number, userId: string) => lignes.find((l) => l.id === id && l.userId === userId)),
  reclamerProposition: vi.fn(async (id: number, _u: string, statut: string) => {
    const l = lignes.find((x) => x.id === id); if (l?.statut !== "en_attente") return false; l.statut = statut; return true;
  }),
  majProposition: vi.fn(),
  completerArguments: vi.fn(async (id: number, _u: string, args: any) => { lignes.find((x) => x.id === id).arguments = args; return true; }),
} }));
const creerTache = vi.fn(async (..._a: any[]) => ({ ok: true, tache: { id: 1 } }));
vi.mock("../taches/ecrire-tache", () => ({ creerTache }));
const creerProjet = vi.fn(async (..._a: any[]) => ({ ok: true, projet: { id: 40 } }));
vi.mock("../projets/ecrire-projet", () => ({ creerProjet }));
const redigerBrief = vi.fn(async (..._a: any[]) => "Le brief.");
vi.mock("./brief-client", () => ({ redigerBrief }));

const { REGISTRE, HORS_CONVERSATION, validerArgs } = await import("../agent/registre");
const { validerProposition, annulerProposition, tableLisible } = await import("../agent/propositions");
const { preparerAccueil, OUTIL_ACCUEIL } = await import("./accueil-client");
const { depsAccueil, lancerAccueil } = await import("./accueil-client-deps");
const T = new Date("2026-12-16T10:00:00Z");

beforeEach(() => { lignes.length = 0; vi.clearAllMocks(); storageMock.getLead.mockResolvedValue(lead); });

describe("accueillir_client dans le moteur de propositions", () => {
  it("au registre, jamais offert à la conversation", () => {
    expect(REGISTRE).toContain(OUTIL_ACCUEIL);
    expect(HORS_CONVERSATION.has("accueillir_client")).toBe(true);
    expect(validerArgs(OUTIL_ACCUEIL.schema, { leadId: 7 })).toBeNull();
    expect(tableLisible("leads")).toBe(true);
  });
  it("signé, puis validé : client, projet et tâches créés", async () => {
    expect(await preparerAccueil("u", 7, T, depsAccueil)).toBe("proposee");
    expect(lignes[0].changements.map((c: any) => `${c.libelle} ${c.apres}`)).toEqual([
      "Client Maison Martin (contact : Claire)", "Projet Maison Martin",
      "Tâche Envoyer le mail de bienvenue à Claire", "Tâche Caler l'appel de lancement avec Claire", "Tâche Rassembler les accès et documents de Maison Martin",
    ]);
    const r: any = await validerProposition("u", 1, T);
    expect(r).toMatchObject({ ok: true, echecs: [] });
    expect(creerProjet).toHaveBeenCalledWith("u", expect.objectContaining({ clientBrief: "Le brief." }));
    expect(redigerBrief).toHaveBeenCalledTimes(1); // gardé, pas réécrit au clic
    expect(storageMock.createClient).toHaveBeenCalledWith(expect.objectContaining({ userId: "u", parentProjectId: 3 }));
    expect(creerTache).toHaveBeenCalledTimes(3);
  });
  it("cinq mois plus tard, elle se valide encore", async () => {
    await preparerAccueil("u", 7, T, depsAccueil);
    expect(await validerProposition("u", 1, new Date("2027-05-10T10:00:00Z"))).toMatchObject({ ok: true });
  });
  it("étape changée entre-temps : rien n'est créé", async () => {
    await preparerAccueil("u", 7, T, depsAccueil);
    storageMock.getLead.mockResolvedValue({ ...lead, stage: "in_discussion" });
    expect(await validerProposition("u", 1, T)).toEqual({ ok: false, raison: "expiree" });
    expect(creerProjet).not.toHaveBeenCalled();
    expect(storageMock.createClient).not.toHaveBeenCalled();
  });
  it("« Non merci » : signer de nouveau ne repropose rien", async () => {
    await preparerAccueil("u", 7, T, depsAccueil);
    await annulerProposition("u", 1);
    expect(await preparerAccueil("u", 7, T, depsAccueil)).toBe("deja");
    expect(lignes).toHaveLength(1);
  });
  it("le projet d'une autre utilisatrice n'est jamais pris comme parent", async () => {
    storageMock.getProject.mockResolvedValueOnce(undefined as any);
    storageMock.getPrimaryProject.mockResolvedValueOnce({ id: 1 });
    expect(await depsAccueil.projetParent("u", lead)).toBe(1);
  });
  it("lancée à l'arrière-plan, une préparation qui lève ne remonte jamais", async () => {
    storageMock.getLead.mockRejectedValue(new Error("base"));
    const bruit = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(lancerAccueil("u", 7)).toBeUndefined();
    await vi.waitFor(() => expect(bruit).toHaveBeenCalled());
    bruit.mockRestore();
  });
});
