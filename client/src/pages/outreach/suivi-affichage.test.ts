import { describe, it, expect } from "vitest";
import fr from "@/locales/fr";
import en from "@/locales/en";
import { grouperFil, libelleElement, messagesManquants, type ElementFil } from "./suivi-affichage";

const base: ElementFil = {
  type: "a_venir", canal: "linkedin", date: null, dateEstimee: false, stepId: 11, stepOrder: 1, role: "invitation",
  texte: "", sujet: null, sansNote: false, accepteeLe: null, conditionAVenir: null, edite: false, qualite: null, defauts: [], action: null,
};

describe("libelleElement", () => {
  it("envoyé, invitation acceptée", () => {
    expect(libelleElement({ ...base, type: "envoye", date: "2026-12-10T09:00:00.000Z", accepteeLe: "2026-12-11T09:00:00.000Z" }))
      .toEqual({ cle: "outreach.suivi.libelles.envoyeAcceptee", params: { role: "invitation", date: "10 déc.", acceptee: "11 déc." } });
  });
  it("envoyé", () => {
    expect(libelleElement({ ...base, type: "envoye", role: "premier_message", date: "2026-12-12T09:00:00.000Z" }))
      .toEqual({ cle: "outreach.suivi.libelles.envoye", params: { role: "premier_message", date: "12 déc." } });
  });
  it("à venir, date estimée", () => {
    expect(libelleElement({ ...base, role: "relance", date: "2026-12-17T09:00:00.000Z", dateEstimee: true }))
      .toEqual({ cle: "outreach.suivi.libelles.aVenirDate", params: { role: "relance", date: "17 déc." } });
  });
  it("à venir, sans date", () => {
    expect(libelleElement({ ...base, role: "relance" })).toEqual({ cle: "outreach.suivi.libelles.aVenir", params: { role: "relance" } });
  });
  it("branche « si elle accepte »", () => {
    const l = libelleElement({ ...base, role: "premier_message", conditionAVenir: "si_acceptee" });
    expect(l.condition).toBe("outreach.suivi.libelles.siAcceptee");
  });
  it("reçu et envoyé hors séquence", () => {
    expect(libelleElement({ ...base, type: "recu", role: null, stepId: null, date: "2026-12-13T09:00:00.000Z" }))
      .toEqual({ cle: "outreach.suivi.libelles.recu", params: { date: "13 déc." } });
    expect(libelleElement({ ...base, type: "sortant", role: null, stepId: null, date: "2026-12-13T10:00:00.000Z" }).cle)
      .toBe("outreach.suivi.libelles.sortant");
  });
  it("envoi en cours", () => {
    expect(libelleElement({ ...base, type: "envoi_en_cours" }).cle).toBe("outreach.suivi.libelles.enCours");
  });
  it("réaction à un post : qui a fait quoi, sur quel compte, à sa date", () => {
    expect(libelleElement({ ...base, type: "reaction", role: null, stepId: null, date: "2026-12-12T09:00:00.000Z", reaction: { genre: "commentaire", compte: "perso" } }))
      .toEqual({ cle: "outreach.suivi.libelles.reaction.commentaire.perso", params: { date: "12 déc." } });
  });
  it("chaque réaction a son texte en français et en anglais", () => {
    for (const loc of [fr, en] as any[]) for (const genre of ["like", "commentaire", "abonne"]) for (const compte of ["perso", "page", "instagram"]) {
      expect(loc.outreach.suivi.libelles.reaction[genre][compte], `${genre}.${compte}`).toContain("{{date}}");
    }
  });
  it("toutes les clés existent en français et en anglais", () => {
    for (const loc of [fr, en] as any[]) {
      for (const k of ["envoye", "envoyeAcceptee", "enCours", "recu", "sortant", "aVenirDate", "aVenir", "siAcceptee", "siNonAcceptee", "sansNote", "pasRedige"]) {
        expect(typeof loc.outreach.suivi.libelles[k]).toBe("string");
      }
    }
  });
});

describe("grouperFil", () => {
  it("la branche « non acceptée » à part, le reste dans l'ordre", () => {
    const a = { ...base, stepId: 11 };
    const b = { ...base, stepId: 14, conditionAVenir: "si_non_acceptee" as const };
    const c = { ...base, stepId: 12, conditionAVenir: "si_acceptee" as const };
    expect(grouperFil([a, b, c])).toEqual({ principal: [a, c], nonAcceptee: [b] });
  });
});

describe("messagesManquants", () => {
  const suivi = (code: any, fil: ElementFil[]) => ({ etat: { code, phrase: "" }, fil, action: null });
  const manque = { ...base, stepId: 12, role: "premier_message", texte: "" };
  const ecrit = { ...base, stepId: 13, role: "relance", texte: "Hello" };
  const sansNote = { ...base, stepId: 11, texte: "", sansNote: true };
  it("compte les messages à venir pas encore écrits, l'invitation sans note n'en est pas un", () => {
    expect(messagesManquants(suivi("a_valider", [sansNote, manque, ecrit]))).toBe(1);
  });
  it("seulement avant le départ (à valider, retenu, prêt) : en séquence, ils s'écrivent au fil de l'eau", () => {
    expect(messagesManquants(suivi("en_cours", [manque]))).toBe(0);
    expect(messagesManquants(suivi("retenu", [manque]))).toBe(1);
    expect(messagesManquants(suivi("pret", [manque]))).toBe(1);
  });
});
