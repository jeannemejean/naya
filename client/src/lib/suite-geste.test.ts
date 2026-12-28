import { describe, expect, it } from "vitest";
import i18next from "i18next";
import fr from "@/locales/fr";
import { suiteGeste, type ReponseGeste } from "./suite-geste";

const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr } }, interpolation: { escapeValue: false } });
const dit = (voulu: { jour?: string; heure?: string }, recu: ReponseGeste | null) => suiteGeste(i18n.getFixedT("fr"), "fr", voulu, recu);
const voulu = { jour: "2026-12-16", heure: "16:00" };
const la = { title: "Écrire le script", scheduledDate: "2026-12-16", scheduledTime: "16:00" };

describe("suite d'un geste sur le planning", () => {
  it("tout est là où elle l'a mis : rien à dire", () => {
    expect(dit(voulu, la)).toBeNull();
    expect(dit(voulu, null)).toBeNull();
  });
  it("une autre tâche a changé de jour : on la nomme", () => {
    expect(dit(voulu, { ...la, reportees: [{ titre: "Relancer trois prospects", jour: "2026-12-17" }] }))
      .toBe("Pour faire de la place, « Relancer trois prospects » passe au jeudi 17 décembre.");
    expect(dit(voulu, { ...la, reportees: ["A", "B", "C"].map((titre) => ({ titre, jour: "2026-12-17" })) }))
      .toBe("Pour faire de la place, 3 tâches changent de jour : « A », « B »…");
  });
  it("déposée dans la moitié fermée d'une demi-journée : on dit pourquoi", () => {
    expect(dit(voulu, { ...la, scheduledTime: "11:15", demiJournee: "half-am" })).toBe("Ce jour-là, tu ne travailles que le matin : « Écrire le script » est à 11:15.");
    expect(dit(voulu, { ...la, scheduledTime: "14:00", demiJournee: "half-pm" })).toBe("Ce jour-là, tu ne travailles que l'après-midi : « Écrire le script » est à 14:00.");
    expect(dit(voulu, { ...la, scheduledDate: "2026-12-17", scheduledTime: "10:00", demiJournee: "half-am" })).toBe("Ce jour-là, tu ne travailles que le matin : « Écrire le script » passe au jeudi 17 décembre.");
  });
  it("posée ailleurs que demandé : on dit où", () => {
    expect(dit(voulu, { ...la, scheduledTime: "15:40" })).toBe("Ce créneau n'est pas libre : « Écrire le script » est à 15:40.");
    expect(dit(voulu, { ...la, scheduledDate: "2026-12-17", scheduledTime: "09:00" })).toBe("Plus de place ce jour-là : « Écrire le script » passe au jeudi 17 décembre.");
    expect(dit(voulu, { ...la, scheduledTime: null })).toBe("« Écrire le script » ne tient pas d'un seul tenant dans la journée : elle reste à planifier, en haut du jour.");
  });
});
