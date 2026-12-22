import { describe, expect, it } from "vitest";
import { doitRedigerAutomatiquement, etatPost, genreDuPost } from "@shared/atelier";
import { ligneCarteReel, REELS_MAX, trouverProjet, verifierReels } from "./ajout";

const AUJ = "2026-12-18";

describe("ajout de Reels — vérification", () => {
  it("garde titre, jour et script, nettoyés ; un script vide devient null", () => {
    const r = verifierReels([
      { titre: "  Le luxe silencieux ", jour: "2026-12-22", script: "  Mon script " },
      { titre: "La fin du logo", jour: AUJ, script: "   " },
      { titre: "Sans script", jour: "2026-12-30" },
    ], AUJ);
    expect(r).toEqual({ reels: [
      { titre: "Le luxe silencieux", jour: "2026-12-22", script: "Mon script" },
      { titre: "La fin du logo", jour: AUJ, script: null },
      { titre: "Sans script", jour: "2026-12-30", script: null },
    ] });
  });

  it("refuse tout si un seul Reel ne va pas, en disant lequel", () => {
    const cas: [unknown, RegExp][] = [
      [[], /Aucun Reel/],
      ["pas une liste", /Aucun Reel/],
      [Array.from({ length: REELS_MAX + 1 }, () => ({ titre: "x", jour: AUJ })), new RegExp(`${REELS_MAX} Reels au plus`)],
      [[{ titre: "Bon", jour: AUJ }, { titre: " ", jour: AUJ }], /Reel 2 : le titre est vide/],
      [[{ titre: "x".repeat(201), jour: AUJ }], /Reel 1 : le titre dépasse 200 caractères/],
      [[{ titre: "x", jour: "22/12/2026" }], /Reel 1 : le jour doit être au format AAAA-MM-JJ/],
      [[{ titre: "x", jour: "2026-02-31" }], /Reel 1 : le jour doit être au format AAAA-MM-JJ/],
      [[{ titre: "x", jour: "2026-12-17" }], /Reel 1 : le 2026-12-17 est passé/],
      [[{ titre: "x", jour: AUJ, script: "s".repeat(20001) }], /Reel 1 : le script dépasse 20000 caractères/],
    ];
    for (const [reels, attendu] of cas) {
      const r = verifierReels(reels, AUJ);
      expect("erreur" in r && r.erreur).toMatch(attendu);
    }
  });
});

describe("ajout de Reels — le projet", () => {
  const projets = [{ id: 1, nom: "Jeanne perso" }, { id: 2, nom: "Agence JMD" }, { id: 3, nom: "Café Été" }, { id: 4, nom: "Agence Mouture" }];

  it("trouve le projet par son nom, sans tenir compte des accents ni des majuscules", () => {
    expect(trouverProjet(projets, "agence jmd")).toEqual({ projet: { id: 2, nom: "Agence JMD" } });
    expect(trouverProjet(projets, "cafe ete")).toEqual({ projet: { id: 3, nom: "Café Été" } });
    expect(trouverProjet(projets, "Mouture")).toEqual({ projet: { id: 4, nom: "Agence Mouture" } });
  });

  it("demande lequel quand le nom en désigne plusieurs, et liste ses projets quand il n'en désigne aucun", () => {
    const plusieurs = trouverProjet(projets, "Agence");
    expect("erreur" in plusieurs && plusieurs.erreur).toMatch(/plusieurs projets : Agence JMD, Agence Mouture/);
    const aucun = trouverProjet(projets, "Boulangerie");
    expect("erreur" in aucun && aucun.erreur).toMatch(/« Boulangerie » introuvable\. Ses projets : Jeanne perso, Agence JMD, Café Été, Agence Mouture/);
    const vide = trouverProjet(projets, "  ");
    expect("erreur" in vide && vide.erreur).toMatch(/Dis dans quel projet/);
  });
});

describe("ajout de Reels — la carte", () => {
  const ligne = ligneCarteReel("u1", 2, { titre: "Le luxe silencieux", jour: "2026-12-22", script: "Mon script" }, "connecteur");

  it("est une carte Reel de l'atelier du projet, au jour donné à 10 h (Paris)", () => {
    expect(ligne).toMatchObject({
      userId: "u1", projectId: 2, origine: "connecteur", title: "Le luxe silencieux", body: "", script: "Mon script",
      platform: "instagram", postFormat: "reel", contentType: "post", pillar: "reel", goal: "visibility",
    });
    expect((ligne.scheduledFor as Date).toISOString()).toBe("2026-12-22T09:00:00.000Z");
    expect(genreDuPost(ligne)).toBe("video");
  });

  it("n'est ni programmée ni publiée : Naya écrit sa légende d'après le script, jamais sans script", () => {
    expect(ligne.autoPost).toBe(false);
    expect(ligne.contentStatus).toBe("idea");
    expect(etatPost(ligne)).toBe("a_rediger");
    expect(doitRedigerAutomatiquement(ligne)).toBe(true);
    expect(doitRedigerAutomatiquement({ ...ligne, script: null })).toBe(false);
  });
});
