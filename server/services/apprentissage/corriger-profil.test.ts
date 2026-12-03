import { describe, it, expect, vi, beforeEach } from "vitest";

const storageMock = { getUserPreferences: vi.fn(), upsertUserPreferences: vi.fn() };
vi.mock("../../storage", () => ({ storage: storageMock }));
vi.mock("../fil/interrupteur", async (orig) => ({ ...(await orig() as any), planReboursActifPour: (u: string) => u === "u" }));
vi.mock("../../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));

const { OUTIL_CORRIGER_PROFIL } = await import("./corriger-profil");
const ctx = (userId = "u") => ({ userId, maintenant: new Date("2026-12-07T08:00:00Z"), fuseau: "Europe/Paris" });
const ARGS = { nature: "creation" as const, moment: "apres_midi" as const, n: 9, total: 10 };

beforeEach(() => {
  vi.clearAllMocks();
  storageMock.getUserPreferences.mockResolvedValue({ profilJournee: { prospection: "matin", creation: "matin" } });
  storageMock.upsertUserPreferences.mockResolvedValue({});
});

describe("corriger_profil", () => {
  it("aperçu : résumé et un changement", async () => {
    const a: any = await OUTIL_CORRIGER_PROFIL.aValider.apercu(ctx(), ARGS);
    expect(a.resume).toMatch(/création.*l'après-midi.*9 fois sur 10/);
    expect(a.changements).toEqual([{ libelle: "Création", avant: "le matin", apres: "l'après-midi" }]);
  });
  it("refus : déjà appliqué, hors interrupteur, nature ou moment invalide", async () => {
    storageMock.getUserPreferences.mockResolvedValue({ profilJournee: { creation: "apres_midi" } });
    expect(await OUTIL_CORRIGER_PROFIL.aValider.apercu(ctx(), ARGS)).toEqual({ erreur: "deja_applique" });
    expect(await OUTIL_CORRIGER_PROFIL.aValider.apercu(ctx("autre"), ARGS)).toEqual({ erreur: "fil_inactif" });
    expect(await OUTIL_CORRIGER_PROFIL.aValider.apercu(ctx(), { ...ARGS, nature: "sport" as any })).toEqual({ erreur: "nature_invalide" });
    expect(await OUTIL_CORRIGER_PROFIL.aValider.apercu(ctx(), { ...ARGS, moment: "soir" as any })).toEqual({ erreur: "moment_invalide" });
  });
  it("exécution : seule la nature proposée change, le reste du profil (relu) est gardé", async () => {
    storageMock.getUserPreferences.mockResolvedValue({ profilJournee: { prospection: "apres_midi", creation: "matin", admin: "matin" } });
    const b = await OUTIL_CORRIGER_PROFIL.aValider.executer(ctx(), ARGS);
    expect(storageMock.upsertUserPreferences).toHaveBeenCalledWith("u", { profilJournee: { prospection: "apres_midi", creation: "apres_midi", admin: "matin" } });
    expect(b.reussis).toHaveLength(1);
  });
  it("dans le registre, hors conversation, et parmi les propositions du fil", async () => {
    const { REGISTRE, HORS_CONVERSATION, validerArgs } = await import("../agent/registre");
    const { OUTILS_FIL_PROPOSITIONS } = await import("../fil/etapes");
    expect(REGISTRE.some((o) => o.nom === "corriger_profil")).toBe(true);
    expect(HORS_CONVERSATION.has("corriger_profil")).toBe(true);
    expect(OUTILS_FIL_PROPOSITIONS).toContain("corriger_profil");
    expect(validerArgs(OUTIL_CORRIGER_PROFIL.schema, { ...ARGS, moment: "soir" })).not.toBeNull();
  });
});
