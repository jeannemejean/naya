import { describe, expect, it } from "vitest";
import { cacheNeuf, rendre } from "@/test/rendu";
import { ProjectProvider } from "@/lib/project-context";
import { CLE_TABLEAU } from "@/lib/strategies";
import ProjetsDuMenu from "./ProjetsDuMenu";

const p = (id: number, nom: string, besoin: boolean) => ({ id, nom, principal: false, etat: { code: "a_poser", besoin, geste: "poser" } });
const rendu = (chemin: string) => {
  const cache = cacheNeuf();
  cache.setQueryData(CLE_TABLEAU, { aujourdhui: "2027-01-22", besoins: 1, projets: [p(1, "Agence", true), p(2, "Lumi", false)], enPause: [] });
  return rendre(<ProjectProvider><ProjetsDuMenu /></ProjectProvider>, cache, chemin).replace(/&#x27;/g, "'");
};

describe("les projets du menu", () => {
  it("un lien par projet actif ; la pastille se lit aussi sans la voir", () => {
    const h = rendu("/projects");
    expect(h).toContain('href="/projects/1"');
    expect(h).toContain('href="/projects/2"');
    expect(h.match(/sr-only">Quelque chose t'attend/g)).toHaveLength(1);
    expect(h).not.toContain("aria-current");
  });
  it("la page d'un projet allume le sien", () => {
    expect(rendu("/projects/2")).toMatch(/href="\/projects\/2"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/projects\/2"/);
  });
  it("rien tant que le tableau n'est pas lu", () => {
    expect(rendre(<ProjectProvider><ProjetsDuMenu /></ProjectProvider>)).toBe("");
  });
});
