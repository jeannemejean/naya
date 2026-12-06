import { describe, expect, it, vi } from "vitest";
import { passerBilansEssais, type DepsBilans } from "./bilans";
import type { Mesure } from "../atelier/ce-qui-marche";

const essai = { id: 3, projectId: 15, lundiDebut: "2026-12-14", semaines: 3, statut: "en_cours" };
const pub = (j: string) => ({ publishedAt: `${j}T10:00:00.000Z`, scheduledFor: `${j}T10:00:00.000Z` });
const m = (essaiId: number | null, engagement: number): Mesure => ({ reseau: "instagram", format: "carrousel", pilier: null, essaiId, engagement, publieLe: "2026-12-20" });

const deps = (o: Partial<DepsBilans> = {}): DepsBilans => ({
  enCours: vi.fn(async () => [essai]),
  postsDe: vi.fn(async () => [pub("2026-12-15"), pub("2026-12-22"), pub("2026-12-29")]),
  mesuresProjet: vi.fn(async () => [m(3, 0.05), m(null, 0.03), m(null, 0.03)]),
  passerEnBilan: vi.fn(async () => true),
  ...o,
});

describe("passerBilansEssais", () => {
  it("3 posts publiés depuis 8 jours → bilan « mieux » enregistré", async () => {
    const d = deps();
    expect(await passerBilansEssais("u", "2027-01-06", d)).toBe(1);
    expect(d.passerEnBilan).toHaveBeenCalledWith("u", 3, { publies: 3, prevus: 3, engagement: 0.05, moyenne: 0.03, verdict: "mieux" });
  });
  it("pas encore dû → rien", async () => {
    const d = deps();
    expect(await passerBilansEssais("u", "2027-01-04", d)).toBe(0);
    expect(d.passerEnBilan).not.toHaveBeenCalled();
  });
  it("Metricool illisible le jour du bilan → on réessaie le lendemain, rien n'est figé", async () => {
    const d = deps({ mesuresProjet: vi.fn(async () => { throw new Error("metricool"); }) });
    expect(await passerBilansEssais("u", "2027-01-06", d)).toBe(0);
    expect(d.passerEnBilan).not.toHaveBeenCalled();
  });
  it("toujours illisible 3 semaines après la fin prévue → bilan sans chiffres, jamais d'erreur", async () => {
    const d = deps({ mesuresProjet: vi.fn(async () => { throw new Error("metricool"); }) });
    expect(await passerBilansEssais("u", "2027-01-25", d)).toBe(1);
    expect(d.passerEnBilan).toHaveBeenCalledWith("u", 3, expect.objectContaining({ verdict: "sans_chiffres", engagement: null }));
  });
});
