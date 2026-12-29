import { describe, expect, it } from "vitest";
import i18next from "i18next";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { bilanValidation, liste, postCharge, phrasesReprise, quandVersion, type VersionReprise } from "./versions-post";

const t = (await i18next.createInstance().init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, interpolation: { escapeValue: false } }));
const base: VersionReprise = { id: 284, reseau: "instagram", nom: "Instagram", format: "carousel", texte: true, visuels: 9, commentaire: false, changements: [{ avant: "dans le document", apres: "dans le carrousel" }], aRevoir: [] };
const dire = (o: Partial<VersionReprise> = {}) => phrasesReprise(t, { ...base, ...o }).join(" ");

describe("ce que Naya dit après une reprise", () => {
  it("le texte, les visuels, et ce qui a changé", () => {
    expect(dire()).toBe("Texte et 9 visuels repris. « dans le document » est devenu « dans le carrousel ».");
    expect(dire({ visuels: 1, changements: [] })).toBe("Texte et 1 visuel repris.");
    expect(dire({ visuels: 0, changements: [] })).toBe("Texte repris.");
    expect(dire({ texte: false, visuels: 1, changements: [] })).toBe("1 visuel repris.");
    expect(dire({ visuels: 0, changements: [], commentaire: true })).toBe("Texte repris. Le premier commentaire aussi.");
  });
  it("ce qui reste à revoir, avec la limite du réseau", () => {
    expect(dire({ changements: [], visuels: 12, aRevoir: ["trop_de_medias", "texte_trop_long"] }))
      .toBe("Texte et 12 visuels repris. Instagram prend 10 visuels au plus : retires-en. Le texte est trop long pour Instagram : 2200 signes au plus.");
    expect(dire({ changements: [], visuels: 0, aRevoir: ["pas_assez_de_medias"] })).toBe("Texte repris. Instagram a besoin d'un visuel : ajoutes-en un.");
  });
  it("version vide créée d'avance : rien n'a été repris", () => {
    expect(dire({ texte: false, visuels: 0, changements: [] })).toBe("");
  });
});

describe("la date d'une version", () => {
  it("en toutes lettres, à l'heure de Paris", () => {
    expect(quandVersion("2026-12-31T18:00:00.000Z", "fr")).toBe("Jeudi 31 décembre, 19 h");
    expect(quandVersion("2026-12-31T07:30:00.000Z", "fr")).toBe("Jeudi 31 décembre, 8 h 30");
    expect(quandVersion("2026-12-31T18:00:00.000Z", "en")).toBe("Thursday 31 December, 19:00");
  });
});

describe("le bilan de « Valider les 2 posts »", () => {
  it("dit où en est chaque réseau", () => {
    expect(bilanValidation(t, [
      { nom: "LinkedIn", resultat: { statut: "metricool", envoi: "programme" } },
      { nom: "Instagram", resultat: { statut: "metricool", envoi: "brouillon" } },
    ])).toEqual({ titre: "2 posts validés", texte: "LinkedIn : programmé. Instagram : en brouillon dans Metricool, à programmer là-bas.", ok: true });
  });
  it("un post refusé : la raison, et rien n'est caché", () => {
    expect(bilanValidation(t, [
      { nom: "LinkedIn", resultat: { statut: "programme" } },
      { nom: "Instagram", resultat: { statut: "refus_metricool", message: "Instagram n'est pas connecté." } },
      { nom: "Facebook", resultat: { statut: "manques", manques: ["date"] } },
      { nom: "TikTok", resultat: null },
    ])).toEqual({
      titre: "1 post validé sur 4", ok: false,
      texte: `LinkedIn : programmé. Instagram : Instagram n'est pas connecté. Facebook : ${(fr as any).atelier.manques.date} TikTok : ${(fr as any).atelier.erreurs.inconnue}`,
    });
  });
});

it("liste : « LinkedIn, Instagram et Facebook »", () => {
  expect(liste(["LinkedIn", "Instagram", "Facebook"], "fr")).toBe("LinkedIn, Instagram et Facebook");
  expect(liste(["LinkedIn", "Instagram"], "en")).toBe("LinkedIn and Instagram");
});

describe("postCharge : le post tel que l'écran vient de le relire", () => {
  it("jamais la copie d'une liste qui n'est plus affichée", () => {
    const client = new QueryClient();
    client.setQueryData(["/api/content", "ancien filtre"], [{ id: 284, platform: "instagram", body: "" }]);
    client.setQueryData(["/api/content", 284, "versions"], { post: null, versions: [], possibles: [] });
    expect(postCharge(client, 284)).toBeUndefined();
    client.setQueryData(["/api/content", "à l'écran"], [{ id: 284, platform: "instagram", body: "repris" }]);
    const fin = new QueryObserver(client, { queryKey: ["/api/content", "à l'écran"], queryFn: () => [], staleTime: Infinity }).subscribe(() => {});
    expect(postCharge(client, 284)).toMatchObject({ body: "repris" });
    fin();
  });
});
