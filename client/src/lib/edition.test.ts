import { describe, expect, it } from "vitest";
import { cleEdition, erreurMagazine, insecables, nomSujet, rythme, sujetsAffiches } from "./edition";

describe("lib/edition", () => {
  it("l'adresse du jour et celle d'un jour passé", () => {
    expect(cleEdition()).toEqual(["/api/edition"]);
    expect(cleEdition("2026-12-22")).toEqual(["/api/edition?jour=2026-12-22"]);
    expect(cleEdition("a&b=c")).toEqual(["/api/edition?jour=a%26b%3Dc"]);
  });
  it("une page laissée ouverte retrouve l'édition du matin ; un jour passé ne se relit pas", () => {
    expect(rythme({ statut: "en_preparation" } as any)).toBe(30_000);
    for (const s of ["absente", "prete", "arretee", undefined] as const) expect(rythme(s && ({ statut: s } as any))).toBe(300_000);
    expect(rythme({ statut: "prete" } as any, "2026-12-22")).toBe(false);
  });
  it("ne répète pas la marque", () => {
    expect(nomSujet({ marque: "Mixa", campagne: "Crème Niacinamide" })).toBe("Mixa, Crème Niacinamide");
    expect(nomSujet({ marque: "COS", campagne: "Cos × Cai Xukun" })).toBe("Cos × Cai Xukun");
    expect(nomSujet({ marque: "", campagne: "Re/Icons" })).toBe("Re/Icons");
  });
  it("la ponctuation française ne passe pas seule à la ligne", () => {
    expect(insecables("Sa série : « une idée » ; vraiment ? Oui.")).toBe("Sa série\u00a0: «\u00a0une idée\u00a0»\u00a0; vraiment\u00a0? Oui.");
    expect(insecables("The Crocodile: a story?")).toBe("The Crocodile: a story?");
  });
  it("un sujet écarté reste à sa place, le remplaçant arrive en dernier", () => {
    const s = (id: number, rang: number) => ({ id, rang }) as any;
    expect(sujetsAffiches({ sujets: [s(1, 1), s(3, 3), s(4, 4)], ecartes: [s(2, 2)] }).map((x) => x.id)).toEqual([1, 2, 3, 4]);
  });
  it("lit le code d'erreur du serveur, et seulement ceux qu'elle sait expliquer", () => {
    expect(erreurMagazine(new Error('422: {"ok":false,"erreur":"illisible"}'))).toBe("illisible");
    expect(erreurMagazine(new Error('409: {"ok":false,"erreur":"deja"}'))).toBe("deja");
    expect(erreurMagazine(new Error('409: {"ok":false,"erreur":"pleine"}'))).toBe("pleine");
    expect(erreurMagazine(new Error('500: {"message":"edition_failed"}'))).toBeNull();
    expect(erreurMagazine(new Error("Failed to fetch"))).toBeNull();
  });
});
