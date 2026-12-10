// Revue finale I4 (spec 2026-12-06, objectif 3) : un post de présence applique les règles de la marque.
import { describe, it, expect, vi, afterEach } from "vitest";

const appel = vi.hoisted(() => ({ opts: null as any }));
const base = vi.hoisted(() => ({ refsConnues: [] as string[], where: null as any }));
vi.mock("../../db", () => ({ db: { select: () => ({ from: () => ({ where: async (w: any) => { base.where = w; return base.refsConnues.map((ref) => ({ ref })); } }) }) } }));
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
  afterEach(() => vi.unstubAllEnvs());
  const avant = (id: string, reseau = "linkedin") => ({ id, reseau, prevuLe: "", publie: true, texte: "t" });
  it("suivi allumé, plage entièrement depuis J-1 : aucune lecture en direct, rien", async () => {
    vi.stubEnv("METRICOOL_SUIVI_USERS", "u,autre");
    releve.postsMetricoolDuProjet.mockReset();
    const debut = new Date(Date.now() - 3_600_000);
    expect(await depsPresence.postsExternes!("u", 9, debut, new Date(Date.now() + 86_400_000))).toEqual([]);
    expect(releve.postsMetricoolDuProjet).not.toHaveBeenCalled();
  });
  it("suivi allumé, plage avant J-1 : lecture bornée à J-1, posts déjà en base écartés", async () => {
    vi.stubEnv("METRICOOL_SUIVI_USERS", "u");
    const { fenetreDe } = await import("../metricool/suivi/planificateur");
    const borne = fenetreDe(new Date()).debut;
    const debut = new Date(borne.getTime() - 10 * 86_400_000), fin = new Date(Date.now() + 86_400_000);
    base.refsConnues = ["1:linkedin"];
    releve.postsMetricoolDuProjet.mockReset().mockResolvedValue([
      { ...avant("1"), prevuLe: new Date(borne.getTime() - 86_400_000).toISOString() }, { ...avant("2"), prevuLe: new Date(borne.getTime() - 2 * 86_400_000).toISOString() },
    ]);
    const r = await depsPresence.postsExternes!("u", 9, debut, fin);
    const [, , d, f] = releve.postsMetricoolDuProjet.mock.calls[0];
    expect(d).toEqual(debut);
    expect(f.getTime()).toBe(borne.getTime() - 1);
    expect(r).toHaveLength(1);
    expect(r[0].platform).toBe("linkedin");
    expect(r[0].postStatus).toBe("posted");
  });
  it("suivi éteint : lecture en direct inchangée, fin non bornée", async () => {
    vi.stubEnv("METRICOOL_SUIVI_USERS", "autre");
    const lu = { reseau: "linkedin", prevuLe: new Date("2026-12-03T09:00:00Z").toISOString(), publie: true, texte: "t" };
    releve.postsMetricoolDuProjet.mockReset().mockResolvedValue([lu]);
    const debut = new Date("2026-12-01T00:00:00Z"), fin = new Date("2026-12-08T00:00:00Z");
    expect(await depsPresence.postsExternes!("u", 9, debut, fin)).toEqual([
      { platform: "linkedin", scheduledFor: lu.prevuLe, publishedAt: lu.prevuLe, postStatus: "posted" },
    ]);
    expect(releve.postsMetricoolDuProjet.mock.calls[0][3]).toBe(fin);
  });
});
