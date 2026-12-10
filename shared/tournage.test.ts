import { describe, expect, it } from "vitest";
import { estTacheDeTournage, reelsATourner, type ReelLu } from "./tournage";

const reel = (id: number, o: Partial<ReelLu> = {}): ReelLu => ({ id, titre: `Reel ${id}`, projectId: 16, scheduledFor: `2026-12-${10 + id}T09:00:00.000Z`, script: "Texte", ...o });

describe("reelsATourner", () => {
  it("3 au plus, la sortie la plus proche d'abord ; sans script ou déjà tourné : exclu", () => {
    const r = reelsATourner(
      [reel(5), reel(1), reel(3), reel(2, { script: "  " }), reel(4)],
      [{ id: 90, contentId: 3, completed: true }, { id: 91, contentId: 4, completed: false }],
      16,
    );
    expect(r.map((x) => [x.id, x.tacheTournerId])).toEqual([[1, null], [4, 91], [5, null]]);
  });
  it("le projet de la tâche passe d'abord, puis les autres ; sans date en dernier", () => {
    const r = reelsATourner([reel(1, { projectId: 15 }), reel(2), reel(3, { scheduledFor: null })], [], 16);
    expect(r.map((x) => x.id)).toEqual([2, 3, 1]);
  });
});

describe("estTacheDeTournage", () => {
  it("un créneau régulier dont le titre parle de tournage", () => {
    expect(estTacheDeTournage({ title: "Tournage Reels — Jeanne", ritualId: 3 })).toBe(true);
    expect(estTacheDeTournage({ title: "Tournage Reels — Jeanne", ritualId: null })).toBe(false);
    expect(estTacheDeTournage({ title: "Séances photo — Jeanne", ritualId: 7 })).toBe(false);
  });
});
