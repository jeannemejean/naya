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
vi.mock("../regles/contexte", () => ({ sectionReglesPour: vi.fn(async (_u: string, p: number | null) => `REGLES ${p}`) }));

const { depsPresence } = await import("./presence-deps");

describe("présence : les règles de la marque", () => {
  it("la section des règles du projet entre dans l'écriture, à côté des tendances", async () => {
    await (depsPresence as any).ia("u", 16, "consigne", ["instagram"]);
    expect(appel.opts.additionalSystemContext).toContain("TENDANCES");
    expect(appel.opts.additionalSystemContext).toContain("REGLES 16");
  });
});
