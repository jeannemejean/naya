// Revue finale I4 (spec 2026-12-06, objectif 3) : un post de présence applique les règles de la marque.
import { describe, it, expect, vi } from "vitest";

const appel = vi.hoisted(() => ({ opts: null as any }));
vi.mock("../../db", () => ({ db: {} }));
vi.mock("../../storage", () => ({ storage: {} }));
vi.mock("../usage", () => ({ isAiBlocked: vi.fn() }));
vi.mock("../claude", () => ({ CLAUDE_MODELS: { smart: "s" }, callClaudeWithContext: vi.fn(async (o: any) => { appel.opts = o; return "texte"; }) }));
vi.mock("../profils-veille/tri", () => ({ tendancesPourLeContenu: vi.fn(async () => "TENDANCES") }));
vi.mock("../atelier/deps", () => ({ depsQuotidien: {} }));
vi.mock("../campagne/placement", () => ({ joursTravailles: vi.fn() }));
vi.mock("../connexions/portee", () => ({ comptesDuPerimetre: vi.fn(), porteeDe: vi.fn(), porteeReseauxDe: vi.fn() }));
vi.mock("./carte", () => ({ chargerCarte: vi.fn() }));
vi.mock("./rattachement", () => ({ choisirRattachement: vi.fn() }));
const releve = vi.hoisted(() => ({ postsMetricoolDuProjet: vi.fn() }));
vi.mock("../metricool/releve", () => releve);
vi.mock("../regles/contexte", () => ({ sectionReglesPour: vi.fn(async (_u: string, p: number | null) => `REGLES ${p}`) }));

const { depsPresence } = await import("./presence-deps");

describe("présence : les règles de la marque", () => {
  it("la section des règles du projet entre dans l'écriture, à côté des tendances", async () => {
    await (depsPresence as any).ia("u", 16, "consigne", ["instagram"]);
    expect(appel.opts.additionalSystemContext).toContain("TENDANCES");
    expect(appel.opts.additionalSystemContext).toContain("REGLES 16");
  });
});

describe("présence : posts externes et suivi Metricool (spec 2026-12-10, comptes)", () => {
  const debut = new Date("2026-12-01T00:00:00Z"), fin = new Date("2026-12-08T00:00:00Z");
  const lu = { reseau: "linkedin", prevuLe: new Date("2026-12-03T09:00:00Z"), publie: true };
  it("suivi allumé : les posts externes sont déjà dans content, la lecture en direct ne les ajoute pas", async () => {
    vi.stubEnv("METRICOOL_SUIVI_USERS", "u,autre");
    releve.postsMetricoolDuProjet.mockReset().mockResolvedValue([lu]);
    expect(await depsPresence.postsExternes!("u", 9, debut, fin)).toEqual([]);
    expect(releve.postsMetricoolDuProjet).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
  it("suivi éteint : lecture en direct inchangée", async () => {
    vi.stubEnv("METRICOOL_SUIVI_USERS", "autre");
    releve.postsMetricoolDuProjet.mockReset().mockResolvedValue([lu]);
    expect(await depsPresence.postsExternes!("u", 9, debut, fin)).toEqual([
      { platform: "linkedin", scheduledFor: lu.prevuLe, publishedAt: lu.prevuLe, postStatus: "posted" },
    ]);
    vi.unstubAllEnvs();
  });
});
