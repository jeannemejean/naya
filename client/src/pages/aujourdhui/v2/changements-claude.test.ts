import { describe, it, expect } from "vitest";
import { etatChangement, quandChangement } from "./changements-claude";

const c = (x: Partial<{ annulee: boolean; annulableJusqua: string }> = {}) => ({
  actionId: 1, resume: "Claude a modifié le projet « A »", le: "2026-12-21T09:00:00.000Z",
  annulableJusqua: "2026-12-22T09:00:00.000Z", annulee: false, par: "claude" as const, ...x,
});

describe("« Claude a changé »", () => {
  it("annulable jusqu'à 24 h pile, figé ensuite ; annulé prime", () => {
    expect(etatChangement(c(), new Date("2026-12-22T09:00:00.000Z"))).toBe("annulable");
    expect(etatChangement(c(), new Date("2026-12-22T09:00:01.000Z"))).toBe("fige");
    expect(etatChangement(c({ annulee: true }), new Date("2026-12-21T10:00:00.000Z"))).toBe("annulee");
    expect(etatChangement(c({ annulableJusqua: "n'importe quoi" }), new Date("2026-12-21T10:00:00.000Z"))).toBe("fige");
  });

  it("dit quand, à l'heure de Paris", () => {
    expect(quandChangement("2026-12-21T09:05:00.000Z", "fr")).toBe("lun. 21/12 à 10:05");
    expect(quandChangement("2026-07-01T09:05:00.000Z", "fr")).toBe("mer. 01/07 à 11:05");
  });
});
