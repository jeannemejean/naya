import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import en from "@/locales/en";
import fr from "@/locales/fr";
import { CHOIX_DU_JOUR, ReglageDuJour, TYPES_DE_JOUR } from "./ReglageDuJour";

const rendre = async (reglage: any, plus: any = {}, lng: "fr" | "en" = "fr") => {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng, resources: { fr: { translation: fr }, en: { translation: en } }, fallbackLng: false, interpolation: { escapeValue: false } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n },
    createElement(ReglageDuJour, { date: "2026-12-29", reglage, passe: false, onChoisir: () => {}, ...plus }, "29")));
};

describe("le réglage d'une journée, dans l'en-tête du Planning", () => {
  it("un jour ordinaire se règle aussi : le bouton est là, avec son nom complet", async () => {
    const html = await rendre(null);
    expect(html).toContain("<button");
    expect(html).toContain('aria-label="mardi 29 décembre : journée complète. Changer"');
    expect(html).not.toContain("data-reglage");
  });

  it("une demi-journée se lit sans ouvrir le menu", async () => {
    expect(await rendre({ dayType: "half-am" })).toMatch(/data-reglage="half-am".*Matin/);
    expect(await rendre({ dayType: "half-pm" })).toMatch(/data-reglage="half-pm".*Après-midi/);
  });

  it("un jour de vacances dit « Vacances » et reste réglable", async () => {
    const html = await rendre({ dayType: "off", notes: "vacances" });
    expect(html).toContain('aria-label="mardi 29 décembre : vacances. Changer"');
    expect(html).toContain("Vacances");
  });

  it("un jour de salon porte son nom, jamais « Vacances »", async () => {
    const html = await rendre({ dayType: "off", notes: "vacances||salon:1" }, { salon: { id: 1, nom: "Who's Next" } });
    expect(html).toMatch(/data-reglage="salon".*Who&#x27;s Next/);
    expect(html).not.toContain("acances");
  });

  it("un jour passé se lit, sans bouton", async () => {
    const html = await rendre({ dayType: "half-am" }, { passe: true });
    expect(html).not.toContain("<button");
    expect(html).toContain("Matin");
  });

  it("un jour qui n'est pas travaillé (samedi) n'a rien à régler, sauf s'il l'est déjà", async () => {
    expect(await rendre(null, { ouvre: false })).not.toContain("<button");
    expect(await rendre({ dayType: "off" }, { ouvre: false })).toContain("<button");
  });

  it("le menu ne propose que ce qui change vraiment la journée ; le jour libre, ce sont des vacances", () => {
    expect(CHOIX_DU_JOUR).toEqual(["full", "half-am", "half-pm", "vacances"]);
  });

  it("chaque type a son nom, long et court, dans les deux langues", async () => {
    for (const l of [fr, en] as any[]) for (const type of TYPES_DE_JOUR) {
      expect(l.planning.jour.types[type], type).toBeTruthy();
      expect(l.planning.jour.courts[type], type).toBeTruthy();
    }
    expect(await rendre({ dayType: "half-am" }, {}, "en")).toContain('aria-label="Tuesday 29 December: morning only. Change"');
  });
});
