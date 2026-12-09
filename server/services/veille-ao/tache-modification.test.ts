import { describe, expect, it } from "vitest";
import { tacheModification } from "./tache-modification";

const base = { id: 12, statut: "en_redaction", objet: "Campagne de communication de la ville de Lyon pour 2027 et au-delà", projectId: 15 };
const modif = (o = {}) => ({ avisId: "26-115148", type: "rectificatif" as const, publieLe: "2026-12-08", ancienneDateLimite: "2026-12-04T11:00:00.000Z", nouvelleDateLimite: null, resume: "Critères modifiés.", lien: "https://www.boamp.fr/x", ...o });

describe("tacheModification", () => {
  it("rectificatif : titre court, lien vers l'avis dans Naya, résumé dans le pourquoi", () => {
    const t = tacheModification({ ...base, modif: modif() }, "2026-12-09");
    expect(t.title).toBe("L'acheteur a modifié l'appel d'offres « Campagne de communication de la ville de Lyon pour… »");
    expect(t.actionData).toEqual({ lien: "/appels-offres?ao=12", appelOffresId: 12 });
    expect(t.pourquoi).toBe("Rectificatif publié au BOAMP (26-115148) : Critères modifiés.");
    expect(t).toMatchObject({ projectId: 15, scheduledDate: "2026-12-09", source: "veille_ao", priority: 2 });
  });
  it("nouvelle date limite : dite dans le titre, priorité haute", () => {
    const t = tacheModification({ ...base, modif: modif({ nouvelleDateLimite: "2026-12-18T11:00:00.000Z" }) }, "2026-12-09");
    expect(t.title).toMatch(/: date limite le 18 déc\.$/);
    expect(t.priority).toBe(1);
  });
  it("annulation et attribution", () => {
    expect(tacheModification({ ...base, modif: modif({ type: "annulation", resume: null }) }, "2026-12-09").title).toMatch(/^L'appel d'offres « .* » est annulé$/);
    expect(tacheModification({ ...base, modif: modif({ type: "attribution" }) }, "2026-12-09").title).toMatch(/est attribué$/);
    expect(tacheModification({ ...base, modif: modif({ type: "annulation", resume: null }) }, "2026-12-09").pourquoi).toBe("Annulation publiée au BOAMP (26-115148).");
  });
});
