// Réponses : un prospect se supprime depuis sa conversation (même confirmation que la fiche).
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import fr from "@/locales/fr";
import { BoutonSupprimerProspect } from "./ConversationView";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });
const html = (x: React.ReactElement) => renderToStaticMarkup(<I18nextProvider i18n={i18n}>{x}</I18nextProvider>);

describe("Réponses : « Supprimer ce prospect »", () => {
  it("un vrai bouton, discret et rouge, au libellé de la fiche", () => {
    const h = html(<BoutonSupprimerProspect onClick={() => {}} />);
    expect(h).toContain("Supprimer ce prospect");
    expect(h).toContain('type="button"');
    expect(h).toContain("text-destructive");
  });
});
