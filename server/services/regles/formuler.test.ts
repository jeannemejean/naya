import { describe, it, expect, vi } from "vitest";
import { proposerRegleDepuis, type DepsFormuler } from "./formuler";

const prop = { id: 7, resume: "r", changements: [], expireA: "2026-12-20T00:00:00Z" };
const deps = (over: Partial<DepsFormuler> = {}): DepsFormuler & { proposer: any } => ({
  actif: () => true,
  regles: async () => [{ id: 4, projectId: 16, texte: "Ton direct", sens: "suivre", source: "note" }],
  generer: async () => ({ retenir: true, texte: "Pas de jargon", sens: "eviter", remplace: null }),
  proposer: vi.fn(async () => prop),
  ...over,
} as any);

describe("proposerRegleDepuis", () => {
  it("retenir faux : rien, sans proposition", async () => {
    const d = deps({ generer: async () => ({ retenir: false, texte: "", sens: "suivre", remplace: null }) });
    expect(await proposerRegleDepuis(d, "u", 16, "déjà programmé ailleurs", "note", "12")).toBeNull();
    expect(d.proposer).not.toHaveBeenCalled();
  });
  it("retenir vrai : la proposition avec sa source", async () => {
    const d = deps({ generer: async () => ({ retenir: true, texte: "Pas de jargon", sens: "eviter", remplace: 4 }) });
    expect(await proposerRegleDepuis(d, "u", 16, "trop de jargon", "note", "12")).toBe(prop);
    expect(d.proposer).toHaveBeenCalledWith("u", { projetId: 16, texte: "Pas de jargon", sens: "eviter", remplace: 4, source: "note", sourceRef: "12" });
  });
  it("le prompt donne les règles actives avec leur identifiant", async () => {
    let vu = "";
    const d = deps({ generer: async (system: string) => { vu = system; return null; } });
    await proposerRegleDepuis(d, "u", 16, "x", "refus", "12");
    expect(vu).toContain("[R4] Ton direct");
  });
  it("génération en erreur ou interrupteur coupé : null", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await proposerRegleDepuis(deps({ generer: async () => { throw new Error("x"); } }), "u", 16, "x", "note", "1")).toBeNull();
    err.mockRestore();
    const off = deps({ actif: () => false });
    expect(await proposerRegleDepuis(off, "u", 16, "x", "note", "1")).toBeNull();
    expect(off.proposer).not.toHaveBeenCalled();
  });
  it("remarque vide ou proposition refusée : null", async () => {
    expect(await proposerRegleDepuis(deps(), "u", 16, "   ", "note", "1")).toBeNull();
    expect(await proposerRegleDepuis(deps({ proposer: vi.fn(async () => ({ erreur: "deja_retenue" })) }), "u", 16, "x", "note", "1")).toBeNull();
  });
});
