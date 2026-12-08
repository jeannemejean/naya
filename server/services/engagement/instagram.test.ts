import { describe, expect, it, vi } from "vitest";
import { identifierInstagram, type DepsIg } from "./instagram";

const deps = (x: Partial<DepsIg> = {}): DepsIg & { [k: string]: any } => ({
  profilIg: vi.fn(async () => ({ biography: "Maison de prêt-à-porter fondée par Lucie Durand", raw: { external_url: "https://maisonlu.fr" } })),
  page: vi.fn(async () => "À propos : Lucie Durand, fondatrice"),
  ia: vi.fn(async () => `{"marque":"Maison Lu","personne":"Lucie Durand","role":"fondatrice"}`),
  chercher: vi.fn(async () => [
    { link: "https://www.linkedin.com/in/lucie-durand-42?trk=x", title: "Lucie Durand - Fondatrice - Maison Lu | LinkedIn" },
  ]),
  usage: vi.fn(async () => {}),
  ...x,
});

describe("identifierInstagram", () => {
  it("compte de marque : fondatrice trouvée sur LinkedIn", async () => {
    const d = deps();
    const r = await identifierInstagram("maisonlu", d);
    expect(r).toEqual({ nom: "Lucie Durand", titre: "fondatrice", marque: "Maison Lu", linkedinUrl: "https://www.linkedin.com/in/lucie-durand-42", providerId: null });
    expect(d.chercher).toHaveBeenCalledWith(`site:linkedin.com/in "Lucie Durand" "Maison Lu"`);
  });
  it("personne introuvable : null, pas de recherche", async () => {
    const d = deps({ ia: vi.fn(async () => `{"marque":"Maison Lu","personne":null,"role":null}`) });
    expect(await identifierInstagram("maisonlu", d)).toBeNull();
    expect(d.chercher).not.toHaveBeenCalled();
  });
  it("résultat LinkedIn d'un homonyme d'une autre marque : ignoré", async () => {
    const d = deps({ chercher: vi.fn(async () => [{ link: "https://linkedin.com/in/autre", title: "Lucie Dupont - CEO - Autre | LinkedIn" }]) });
    expect(await identifierInstagram("maisonlu", d)).toBeNull();
  });
  it("profil Instagram illisible : null", async () => {
    expect(await identifierInstagram("x", deps({ profilIg: vi.fn(async () => null) }))).toBeNull();
  });
  it("chaque appel payant est compté", async () => {
    const d = deps();
    await identifierInstagram("maisonlu", d);
    expect(d.usage.mock.calls.map((c: any[]) => c[0])).toEqual(["bright_data_instagram", "bright_data_web_scrape", "claude_audit"]);
  });
});
