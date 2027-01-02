// La page publique présente Naya et recueille des adresses : elle ne mène à aucun compte.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cacheNeuf, rendre } from "@/test/rendu";
import Landing from "./landing";
import Entrer from "./entrer";
import { paysageDuJour, APPARENCE_DEFAUT } from "@shared/saisons";

const landing = () => rendre(<Landing />, cacheNeuf()).replace(/&#x27;/g, "'");

describe("la page publique", () => {
  it("ni connexion, ni création de compte, ni lien vers l'entrée", () => {
    const h = landing();
    for (const x of ["Connexion", "Se connecter", "Créer un compte", 'type="password"', "/entrer", "/api/auth"]) expect(h).not.toContain(x);
  });
  it("demande l'adresse dès le haut, puis en bas avec ce que la personne construit", () => {
    const h = landing();
    expect(h.match(/type="email"/g)).toHaveLength(2);
    expect(h.indexOf('type="email"')).toBeLessThan(h.indexOf("Le constat"));
    expect(h).toContain("(facultatif)");
    expect(new Set([...h.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])).size).toBe([...h.matchAll(/ id="([^"]+)"/g)].length);
  });
  it("montre le paysage du jour, un seul fichier", () => {
    const src = `/saisons/aquarelle/${paysageDuJour(APPARENCE_DEFAUT, new Date(), "Europe/Paris")}.webp`;
    expect(new Set(landing().match(/\/saisons\/aquarelle\/\w+\.webp/g))).toEqual(new Set([src]));
  });
  it("un mot accentué par titre, sans balise affichée telle quelle", () => {
    expect(landing()).toContain("<em>la to-do list.</em>");
    expect(landing()).not.toContain("&lt;em&gt;");
  });
  it("ne promet plus une date passée", () => expect(landing()).not.toContain("juin 2026"));
  it("les moteurs de recherche peuvent charger ce qu'elle affiche", () => {
    const robots = readFileSync("client/public/robots.txt", "utf8");
    for (const [, f] of landing().matchAll(/src="(\/[^"]+)"/g)) expect(robots).toContain(`Allow: ${f}`);
  });
  it("garde la confidentialité et les mentions légales", () => {
    for (const x of ['href="/privacy"', 'href="/mentions-legales"']) expect(landing()).toContain(x);
  });
});

describe("l'entrée à part", () => {
  it("se connecter, sans rien pour créer un compte", () => {
    const h = rendre(<Entrer />, cacheNeuf());
    expect(h).toContain('autoComplete="current-password"');
    expect(h).toContain("Se connecter");
    expect(h).not.toMatch(/Créer un compte|new-password/);
  });
  it("a son adresse, connectée ou non, et se déconnecter y ramène", () => {
    expect(readFileSync("client/src/App.tsx", "utf8").match(/path="\/entrer"/g)).toHaveLength(2);
    for (const f of ["components/todays-tasks.tsx", "pages/analytics.tsx"]) expect(readFileSync(`client/src/${f}`, "utf8"), f).not.toContain('window.location.href = "/";');
    expect(readFileSync("client/src/hooks/useAuth.ts", "utf8")).toContain('window.location.href = "/entrer"');
  });
});
