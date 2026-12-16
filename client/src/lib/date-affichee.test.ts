import { describe, it, expect } from "vitest";
import { ilYA, jourAffiche } from "./date-affichee";

const propre = (s: string) => s.replace(/[  ]/g, " ");

describe("jourAffiche", () => {
  it("un jour « AAAA-MM-JJ » s'écrit en clair, dans la langue de l'app", () => {
    expect(propre(jourAffiche("2026-12-07", "fr"))).toBe("lun. 7 déc.");
    expect(propre(jourAffiche("2026-12-07", "en"))).toMatch(/Mon,? 7 Dec/);
  });
  it("le jour écrit ne glisse jamais d'un fuseau à l'autre", () =>
    expect(propre(jourAffiche("2026-01-01", "fr", { day: "numeric", month: "long" }))).toBe("1 janvier"));
  it("sans date lisible : rien, plutôt que « Invalid Date »", () => {
    expect(jourAffiche(null, "fr")).toBe("");
    expect(jourAffiche("bientôt", "fr")).toBe("");
  });
});

describe("ilYA", () => {
  const m = new Date("2026-12-16T12:00:00Z");
  const il = (iso: string, l = "fr") => propre(ilYA(iso, l, m));
  it("à l'instant, en minutes, en heures, hier", () => {
    expect(il("2026-12-16T11:59:40Z")).toBe("à l'instant");
    expect(il("2026-12-16T11:45:00Z")).toBe("il y a 15 minutes");
    expect(il("2026-12-16T09:00:00Z")).toBe("il y a 3 heures");
    expect(il("2026-12-15T10:00:00Z")).toBe("hier");
  });
  it("au-delà, la date", () => expect(il("2026-12-01T10:00:00Z")).toBe("1 déc."));
  it("en anglais aussi", () => expect(il("2026-12-16T09:00:00Z", "en")).toBe("3 hours ago"));
});
