// Après « Valider la sélection », l'écran dit qui n'a pas été validé, pourquoi, et quoi faire (28 déc. 2026).
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { RefusValidation, RaisonsRefus } from "./RefusValidation";

const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ lng: "fr", resources: { fr: { translation: fr } }, fallbackLng: false, interpolation: { escapeValue: false } });
const rendre = (x: JSX.Element) => renderToStaticMarkup(<I18nextProvider i18n={i18n}>{x}</I18nextProvider>);
const rien = () => {};
const objet = { stepId: 1, canal: "email", raisons: ["L'objet est trop long."] };
const panneau = (refus: any[]) => rendre(<RefusValidation refus={refus} enCours={false} onOuvrir={rien} onForcer={rien} onFermer={rien} />);

describe("prospects non validés", () => {
  it("nomme chaque prospect, le message en cause et la raison, avec les deux gestes", () => {
    const h = panneau([{ id: 1, nom: "Hamideh Amiri", touches: [objet] }, { id: 2, nom: "Marine Driol", touches: [{ stepId: 2, canal: "linkedin", raisons: ["Le message est trop long."] }] }]);
    expect(h).toContain("2 prospects n&#x27;ont pas été validés");
    expect(h).toContain("Hamideh Amiri");
    expect(h).toContain("Email");
    expect(h).toContain("L&#x27;objet est trop long.");
    expect(h).toContain("Marine Driol");
    expect(h).toContain("LinkedIn");
    expect(h.match(/Ouvrir la fiche/g)).toHaveLength(2);
    expect(h.match(/Valider quand même/g)).toHaveLength(2);
  });
  it("sans raison connue, dit quand même quoi faire", () => {
    expect(rendre(<RaisonsRefus touches={[{ stepId: 1, canal: "email", raisons: [] }]} />)).toContain("à relire");
  });
  it("rien à montrer quand tout est validé", () => {
    expect(panneau([])).toBe("");
  });
  it("les textes existent dans les deux langues de l'interface", () => {
    expect(Object.keys(en.ecriture.validation).sort()).toEqual(Object.keys(fr.ecriture.validation).sort());
  });
});
