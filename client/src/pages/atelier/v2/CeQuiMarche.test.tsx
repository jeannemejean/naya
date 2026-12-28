import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { cacheNeuf, premiereLectureRatee, rafraichissementRate, rendre } from "@/test/rendu";
import { cleCeQuiMarche, cleChiffresLinkedin } from "@/lib/atelier-v2";
import { CeQuiMarche } from "./CeQuiMarche";

const texte = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/[\s\u00a0\u202f]+/g, " ").replace(/&#x27;/g, "'");
const cache = () => {
  const c = cacheNeuf();
  c.setDefaultOptions({ queries: { ...c.getDefaultOptions().queries, retryOnMount: false } });
  c.setQueryData(cleChiffresLinkedin("tout"), { depuis: "2026-07-01T10:00:00.000Z", parPost: {}, comptes: [{ cle: "16:a", projectId: 16, nom: "Jeanne", statut: "ok", moyenne: 153, nonDonnes: [], posts: [] }] });
  return c;
};
const ecran = (c: ReturnType<typeof cache>) => texte(rendre(createElement(CeQuiMarche, { projet: "tout" }), c));

describe("CeQuiMarche en panne", () => {
  it("première lecture ratée : elle le dit dans son bloc, et le reste du bloc tient", () => {
    const c = cache();
    premiereLectureRatee(c, cleCeQuiMarche("tout"));
    const t = ecran(c);
    expect(t).toContain("Impossible de lire les chiffres pour l'instant.");
    expect(t).toContain("Tes posts LinkedIn");
    expect(t).toContain("Comprendre tes chiffres");
  });
  it("rafraîchissement raté : les constats déjà lus restent, sans phrase de panne", () => {
    const c = cache();
    rafraichissementRate(c, cleCeQuiMarche("tout"), { blocs: [{ projectId: 15, nom: "Agence JMD", linkedin: true, etat: { statut: "rien_de_net", mesures: 14 } }] });
    const t = ecran(c);
    expect(t).toContain("14 posts mesurés sur 30 jours");
    expect(t).not.toContain("Impossible de lire les chiffres pour l'instant.");
  });
});
