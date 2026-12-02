import { it, expect, vi } from "vitest";

vi.mock("../usage", () => ({ isAiBlocked: vi.fn() }));
vi.mock("../claude", () => ({ callClaudeWithContext: vi.fn(), CLAUDE_MODELS: { fast: "fast" } }));

import { choisirMethode, lireFamille } from "./choisir";

it("lit une famille connue, même entourée de texte", () => {
  expect(lireFamille("premier_client")).toBe("premier_client");
  expect(lireFamille("Famille : lancer_newsletter.")).toBe("lancer_newsletter");
});

it("famille inconnue ou texte : null", () => {
  expect(lireFamille("premier_contrat")).toBeNull();
  expect(lireFamille("je ne sais pas")).toBeNull();
  expect(lireFamille("aucune")).toBeNull();
  expect(lireFamille(null)).toBeNull();
});

const deps = (rep: string, bloquee = false) => ({ iaBloquee: vi.fn(async () => bloquee), demanderIA: vi.fn(async () => rep) });
const objectif = { userId: "u", projectId: 15, titre: "Décrocher un premier client dans la mode" };

it("objectif premier client : méthode trouvée", async () => {
  const r = await choisirMethode(objectif, deps("premier_client"));
  expect(r).toMatchObject({ famille: "premier_client", methode: { id: "premier-client-agence-creative" } });
});

it("la consigne contient le titre de l'objectif et la liste des familles", async () => {
  const d = deps("premier_client");
  await choisirMethode({ ...objectif, description: "Pour l'agence" }, d);
  const { consigne } = d.demanderIA.mock.calls[0][0] as any;
  expect(consigne).toMatch(/premier client dans la mode/);
  expect(consigne).toMatch(/Pour l'agence/);
  expect(consigne).toMatch(/lancer_newsletter/);
});

it("famille connue sans méthode : methode null (le lot b fera une méthode provisoire)", async () =>
  expect(await choisirMethode(objectif, deps("lancer_newsletter"))).toEqual({ famille: "lancer_newsletter", methode: null }));

it("réponse illisible : null", async () => expect(await choisirMethode(objectif, deps("???"))).toBeNull());

it("budget IA épuisé : aucun appel, null", async () => {
  const d = deps("premier_client", true);
  expect(await choisirMethode(objectif, d)).toBeNull();
  expect(d.demanderIA).not.toHaveBeenCalled();
});

it("erreur de l'IA : null, sans lever", async () => {
  const d = { iaBloquee: async () => false, demanderIA: async () => { throw new Error("down"); } };
  expect(await choisirMethode(objectif, d)).toBeNull();
});
