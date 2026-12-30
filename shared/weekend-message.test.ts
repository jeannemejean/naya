import { describe, expect, it } from "vitest";
import type { Detail, Weekend } from "./weekend";
import { messageDuMoment, messageType, momentEcrit, nomDuJour } from "./weekend-message";

const VEN = "2027-01-08", SAM = "2027-01-09", DIM = "2027-01-10";

describe("message type", () => {
  it("en français et en anglais, toujours sous 300 caractères", () => {
    expect(messageType({ quoi: null, jour: "samedi", heure: "11:00", langue: "fr" })).toBe("Coucou, tu fais quoi samedi vers 11 h ? J'ai très envie de te voir.");
    expect(messageType({ quoi: "un café", jour: "samedi", heure: "15:30", langue: "fr" })).toBe("Coucou, tu fais quoi samedi vers 15 h 30 ? J'ai très envie de te voir. Mon idée : un café.");
    expect(messageType({ quoi: "a coffee", jour: "Saturday", heure: "15:30", langue: "en" })).toBe("Hey, what are you up to on Saturday around 3:30 pm? I'd love to see you. My idea: a coffee.");
    expect(messageType({ quoi: null, jour: "today", heure: "12:00", langue: "en" })).toContain("up to today around 12 pm?");
    for (const x of ["x", "🍜"]) {
      const m = messageType({ nom: "A".repeat(60), quoi: `a${x.repeat(900)}`, jour: "aujourd'hui", heure: "11:30", langue: "fr" });
      expect(m.length).toBeLessThan(400);
      expect(m.isWellFormed()).toBe(true);
    }
  });
  it("le jour, dit simplement", () => {
    expect(nomDuJour(SAM, VEN, "fr")).toBe("samedi");
    expect(nomDuJour(DIM, VEN, "en")).toBe("Sunday");
    expect([nomDuJour(SAM, SAM, "fr"), nomDuJour(SAM, SAM, "en")]).toEqual(["aujourd'hui", "today"]);
  });
});

describe("messageDuMoment : le message dit l'heure du créneau, où qu'il soit", () => {
  const ECRIT = "Coucou Milan, un café samedi vers 15 h ?";
  const w = (x: Partial<Weekend> = {}, detail: Detail = {}): Weekend => ({
    samedi: SAM, statut: "decide", choix: "monde", jour: SAM, heure: "15:00", dureeMin: 120, reponse: null, raison: null, ...x,
    detail: { qui: "Milan", quoi: "un café", message: ECRIT, messagePour: momentEcrit(SAM, "15:00"), ...detail },
  });
  it("créneau inchangé : le message écrit", () => {
    expect(messageDuMoment(w(), VEN, "fr")).toBe(ECRIT);
    // Le jour venu aussi : « samedi » reste vrai.
    expect(messageDuMoment(w(), SAM, "fr")).toBe(ECRIT);
  });
  it("heure ou jour changé : le créneau d'aujourd'hui, avec le prénom et l'activité", () => {
    expect(messageDuMoment(w({ heure: "17:30" }), VEN, "fr")).toBe("Coucou Milan, tu fais quoi samedi vers 17 h 30 ? J'ai très envie de te voir. Mon idée : un café.");
    expect(messageDuMoment(w({ jour: DIM }), VEN, "fr")).toContain("dimanche vers 15 h ?");
    expect(messageDuMoment(w({ heure: "17:30" }), VEN, "en")).toBe("Hey Milan, what are you up to on Saturday around 5:30 pm? I'd love to see you. My idea: un café.");
  });
  it("juste après un déplacement : aujourd'hui, samedi ou dimanche", () => {
    expect(messageDuMoment(w({ heure: "18:00" }), SAM, "fr")).toContain("tu fais quoi aujourd'hui vers 18 h ?");
    expect(messageDuMoment(w({ jour: DIM }), SAM, "fr")).toContain("tu fais quoi dimanche vers 15 h ?");
    expect(messageDuMoment(w({ jour: DIM }), DIM, "fr")).toContain("tu fais quoi aujourd'hui vers 15 h ?");
    expect(messageDuMoment(w({ jour: SAM, heure: "10:00" }), VEN, "fr")).toContain("tu fais quoi samedi vers 10 h ?");
  });
  it("remis à sa place : le message écrit revient", () => {
    expect(messageDuMoment(w({ jour: DIM }), VEN, "fr")).not.toBe(ECRIT);
    expect(messageDuMoment(w({ jour: SAM }), VEN, "fr")).toBe(ECRIT);
  });
  it("ni prénom ni activité connus : rien d'inventé ; « mes parents » n'est pas un prénom", () => {
    for (const qui of [undefined, "mes parents", "Mes parents", "milan"])
      expect(messageDuMoment(w({ heure: "17:00" }, { qui, quoi: undefined }), VEN, "fr")).toBe("Coucou, tu fais quoi samedi vers 17 h ? J'ai très envie de te voir.");
    expect(messageDuMoment(w({ heure: "17:00" }, { qui: "Milan et Léa", quoi: undefined }), VEN, "fr")).toMatch(/^Coucou Milan et Léa, /);
  });
  it("message sans son moment, ou vide : jamais montré", () => {
    expect(messageDuMoment(w({}, { messagePour: undefined }), VEN, "fr")).not.toBe(ECRIT);
    expect(messageDuMoment(w({}, { message: " " }), VEN, "fr")).toMatch(/^Coucou Milan, tu fais quoi samedi vers 15 h/);
  });
});
