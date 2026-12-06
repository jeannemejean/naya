import { describe, it, expect, vi } from "vitest";
import { proposerRepriseSiPremiere, type DepsReprise } from "./reprise";

const prop = { id: 3, resume: "r", changements: [], expireA: "2026-12-20T00:00:00Z" };
const deps = (over: Partial<DepsReprise> = {}) => ({
  dejaProposee: vi.fn(async () => false),
  marquerTentee: vi.fn(async () => {}),
  souvenirs: vi.fn(async () => ["1 ou 2 reels par semaine", "L'agence publie déjà 3 actus par jour hors Naya"]),
  projets: vi.fn(async () => [{ id: 16, nom: "Jeanne — Personal branding" }, { id: 15, nom: "Agence JMD" }]),
  generer: vi.fn(async () => ({ regles: [
    { projetId: 16, texte: "1 à 2 reels par semaine", sens: "suivre" as const },
    { projetId: 15, texte: "Pas de post : les actus tournent déjà hors Naya", sens: "suivre" as const },
  ] })),
  proposer: vi.fn(async () => prop),
  ...over,
});

describe("proposerRepriseSiPremiere", () => {
  it("déjà proposée une fois : rien, sans appel au modèle", async () => {
    const d = deps({ dejaProposee: vi.fn(async () => true) });
    expect(await proposerRepriseSiPremiere("u", d)).toBe(false);
    expect(d.generer).not.toHaveBeenCalled();
  });
  it("aucun souvenir : rien, sans appel au modèle", async () => {
    const d = deps({ souvenirs: vi.fn(async () => []) });
    expect(await proposerRepriseSiPremiere("u", d)).toBe(false);
    expect(d.generer).not.toHaveBeenCalled();
  });
  it("le modèle ne trouve rien : aucune proposition", async () => {
    const d = deps({ generer: vi.fn(async () => ({ regles: [] })) });
    expect(await proposerRepriseSiPremiere("u", d)).toBe(false);
    expect(d.proposer).not.toHaveBeenCalled();
  });
  it("deux règles : une proposition avec les deux ; les projets inconnus sont écartés, 15 au plus", async () => {
    const d = deps({ generer: vi.fn(async () => ({ regles: [
      { projetId: 16, texte: "1 à 2 reels par semaine", sens: "suivre" as const },
      { projetId: 999, texte: "Inventé", sens: "suivre" as const },
      { projetId: null, texte: "Prioriser l'édito", sens: "suivre" as const },
    ] })) });
    expect(await proposerRepriseSiPremiere("u", d)).toBe(true);
    expect(d.proposer).toHaveBeenCalledWith("u", { regles: [
      { projetId: 16, texte: "1 à 2 reels par semaine", sens: "suivre" },
      { projetId: null, texte: "Prioriser l'édito", sens: "suivre" },
    ] });
  });
  it("le prompt donne les projets avec leur identifiant et les souvenirs", async () => {
    const d = deps();
    await proposerRepriseSiPremiere("u", d);
    const [system, prompt] = d.generer.mock.calls[0] as unknown as [string, string];
    expect(system + prompt).toContain("16 : Jeanne — Personal branding");
    expect(prompt).toContain("1 ou 2 reels par semaine");
  });
});

describe("une seule tentative, jamais en double (revue finale I3)", () => {
  it("la tentative est marquée avant l'appel au modèle", async () => {
    const ordre: string[] = [];
    const d = deps({ marquerTentee: vi.fn(async () => { ordre.push("marquer"); }), generer: vi.fn(async () => { ordre.push("generer"); return { regles: [] }; }) } as any);
    await proposerRepriseSiPremiere("u", d);
    expect(ordre).toEqual(["marquer", "generer"]);
  });
  it("deux appels en même temps : un seul appel au modèle", async () => {
    let marquee = false;
    const d = deps({
      dejaProposee: vi.fn(async () => marquee),
      marquerTentee: vi.fn(async () => { marquee = true; }),
      generer: vi.fn(async () => { await new Promise((r) => setTimeout(r, 20)); return { regles: [] }; }),
    } as any);
    await Promise.all([proposerRepriseSiPremiere("u2", d), proposerRepriseSiPremiere("u2", d)]);
    expect(d.generer).toHaveBeenCalledTimes(1);
  });
});
