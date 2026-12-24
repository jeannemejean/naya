import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import en from "@/locales/en";
import fr from "@/locales/fr";
import type { Vacances } from "@shared/vacances";
import { EncartVacances } from "./Vacances";

const langue = async (lng: "fr" | "en") => {
  const i18n = i18next.createInstance();
  await i18n.use(initReactI18next).init({ lng, resources: { fr: { translation: fr }, en: { translation: en } }, fallbackLng: false, interpolation: { escapeValue: false } });
  return i18n;
};
const rendre = async (periodes: Vacances[], ouvert: boolean, lng: "fr" | "en" = "fr") => {
  const client = new QueryClient();
  client.setQueryData(["/api/vacances"], { periodes });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n: await langue(lng) },
    createElement(QueryClientProvider, { client }, createElement(EncartVacances, { ouvert, onFermer: () => {}, workDays: "mon,tue,wed,thu,fri" }))));
};
const NOEL = { debut: "2098-12-29", fin: "2099-01-02" }; // du lundi au vendredi

describe("encart « Vacances »", () => {
  it("rien de prévu, encart fermé : rien à l'écran", async () => expect(await rendre([], false)).toBe(""));
  it("vacances prévues : l'encart reste, avec les dates, le jour du retour et « Retirer »", async () => {
    const html = await rendre([NOEL], false);
    expect(html).toContain("Vacances du 29 décembre 2098 au 2 janvier 2099.");
    expect(html).toContain("Naya reprend le lundi 5 janvier.");
    expect(html).toContain("Retirer");
    expect(html).not.toContain('type="date"');
  });
  it("ouvert : deux dates et ce que Naya va faire", async () => {
    const html = await rendre([], true);
    expect(html.match(/type="date"/g)).toHaveLength(2);
    expect(html).toContain("tes tâches passent à ton retour");
  });
  it("en vacances aujourd'hui : il le dit", async () => {
    expect(await rendre([{ debut: "2020-01-01", fin: "2099-01-02" }], false)).toContain("Tu es en vacances du");
  });
  it("en anglais aussi", async () => expect(await rendre([NOEL], true, "en")).toContain("Naya picks up again on Monday"));
});
