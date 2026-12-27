import { afterEach, describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { cacheNeuf, premiereLectureRatee, rendre } from "@/test/rendu";
import { entreesBarre, lireAccueil, lireActif, useAccueilV2Actif } from "./accueil";
import { ESPACES } from "./espaces";

describe("entreesBarre", () => {
  it("v2 : « Bilan » en deuxième position, après l'accueil", () => {
    const e = entreesBarre(ESPACES, true);
    expect(e.map((x) => x.id)).toEqual(["aujourdhui", "bilan", "projets", "creer", "veille", "chiffres"]);
    expect(e[1]).toMatchObject({ id: "bilan", cle: "navigation.bilan", href: "/bilan" });
  });
  it("avec les stratégies : le Bilan sort du menu", () => {
    expect(entreesBarre(ESPACES, true, true).map((x) => x.id)).toEqual(["aujourdhui", "projets", "creer", "veille", "chiffres"]);
    expect(entreesBarre(ESPACES, true, false).map((x) => x.id)).toContain("bilan");
  });
  it("hors v2 : les espaces tels quels", () => {
    expect(entreesBarre(ESPACES, false).map((x) => x.id)).toEqual(["aujourdhui", "projets", "creer", "veille", "chiffres"]);
  });
});

describe("lireAccueil (revue finale M1)", () => {
  it("une réponse en erreur lève : React Query garde les dernières données au lieu de rebasculer", async () => {
    const f = globalThis.fetch;
    globalThis.fetch = (async () => ({ ok: false, status: 502, json: async () => ({}) })) as any;
    await expect(lireAccueil()).rejects.toThrow();
    globalThis.fetch = f;
  });
});

describe("quel accueil afficher quand le serveur tarde ou tousse", () => {
  // Sans réponse, l'accueil d'AVANT s'affichait (avec toutes ses lectures) puis sautait vers le
  // nouveau ; et une seule réponse 502 y bloquait jusqu'au rechargement de la page.
  afterEach(() => vi.unstubAllGlobals());
  const stockage = (v: Record<string, string>) => ({ getItem: (k: string) => v[k] ?? null, setItem: (k: string, x: string) => { v[k] = x; } });
  const Sonde = () => createElement("p", null, useAccueilV2Actif() ? "nouveau" : "ancien");

  it("une réponse en erreur lève : elle n'est jamais retenue comme « désactivé »", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 502, json: async () => ({}) }));
    await expect(lireActif()).rejects.toThrow();
  });

  it("le dernier état connu est retenu, et sert tant que le serveur n'a pas répondu", async () => {
    const memoire: Record<string, string> = {};
    vi.stubGlobal("localStorage", stockage(memoire));
    vi.stubGlobal("fetch", async () => ({ ok: true, status: 200, json: async () => ({ actif: true }) }));
    expect(rendre(createElement(Sonde))).toContain("ancien");
    await lireActif();
    expect(rendre(createElement(Sonde))).toContain("nouveau");
    const cache = cacheNeuf();
    premiereLectureRatee(cache, ["/api/accueil/actif"]);
    expect(rendre(createElement(Sonde), cache)).toContain("nouveau");
  });

  it("la réponse du serveur l'emporte sur la mémoire", () => {
    vi.stubGlobal("localStorage", stockage({ naya_accueil_v2: "1" }));
    const cache = cacheNeuf();
    cache.setQueryData(["/api/accueil/actif"], { actif: false });
    expect(rendre(createElement(Sonde), cache)).toContain("ancien");
  });
});
