// Une remarque facultative ne doit pas ressembler à une erreur (28 déc. 2026).
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import fr from "@/locales/fr";
import { MessageCarte } from "./MessagesProspect";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });
const html = (p: object) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><I18nextProvider i18n={i18n}>
    <MessageCarte leadId={1} sansEntete m={{ stepId: 1, stepOrder: 1, channel: "linkedin", role: "invitation", subject: null, body: "Bonjour", edited: false, qualite: "ok", defauts: [], ...p } as any} />
  </I18nextProvider></QueryClientProvider>,
);
const remarque = (raison: string) => ({ code: "relecture", raison });

describe("ce que la carte d'un message dit de sa qualité", () => {
  it("des remarques de relecture seules : une ligne à déplier, sans signe d'alerte", () => {
    const h = html({ defauts: [remarque("Ton vague."), remarque("Demande floue.")] });
    expect(h).toMatch(/<details(?![^>]*open)/);
    expect(h).toContain("2 remarques de relecture, facultatives");
    expect(h).not.toContain("lucide-triangle-alert");
  });
  it("une vraie faute reste une alerte, sous les yeux", () => {
    const h = html({ qualite: "a_revoir", defauts: [{ code: "objet", raison: "Objet trop long." }, remarque("Ton vague.")] });
    expect(h).toContain("lucide-triangle-alert");
    expect(h).toContain("Objet trop long.");
    expect(h).toContain("Envoyer tel quel");
    expect(h).not.toContain("<details");
  });
  it("texte modifié à la main : les points à vérifier restent visibles", () => {
    const h = html({ edited: true, defauts: [{ code: "trop_long", raison: "Trop long." }] });
    expect(h).toContain("Trop long.");
    expect(h).not.toContain("<details");
  });
});
