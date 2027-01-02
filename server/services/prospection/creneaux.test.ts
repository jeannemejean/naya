import { describe, expect, it } from "vitest";
import { creneauxLibres, premiereTouche, RYTHME_DEFAUT, rythmeDe } from "./creneaux";

// Samedi 2 janvier 2027, 12 h à Paris (11 h UTC).
const SAMEDI = { maintenant: new Date("2027-01-02T11:00:00Z"), nowMin: 12 * 60, jour: "sat" };
const base = { ...SAMEDI, parJour: 5, debutMin: 9 * 60, finMin: 18 * 60, joursOuvres: new Set(["mon", "tue", "wed", "thu", "fri"]), occupes: [] as Date[] };
const dire = (d: Date) => d.toISOString().slice(0, 16);

describe("creneauxLibres", () => {
  it("commence au prochain jour travaillé, réparti dans la journée", () => {
    expect(creneauxLibres({ ...base, nombre: 6 }).map(dire)).toEqual([
      "2027-01-04T08:00", "2027-01-04T09:48", "2027-01-04T11:36", "2027-01-04T13:24", "2027-01-04T15:12", "2027-01-05T08:00",
    ]);
  });
  it("compte les départs déjà prévus : jamais plus que le rythme dans la même journée", () => {
    const occupes = ["2027-01-04T08:00", "2027-01-04T09:48", "2027-01-04T11:36", "2027-01-04T13:24", "2027-01-05T08:10"].map((d) => new Date(`${d}:00Z`));
    expect(creneauxLibres({ ...base, nombre: 3, occupes }).map(dire)).toEqual(["2027-01-04T15:12", "2027-01-05T09:48", "2027-01-05T11:36"]);
  });
  it("une journée déjà au-dessus du rythme ne reçoit personne", () => {
    const occupes = Array.from({ length: 7 }, (_, i) => new Date(`2027-01-04T${String(8 + i).padStart(2, "0")}:00:00Z`));
    expect(creneauxLibres({ ...base, nombre: 1, occupes }).map(dire)).toEqual(["2027-01-05T08:00"]);
  });
  it("programmer une à une donne les mêmes dates que toutes ensemble", () => {
    const occupes: Date[] = [];
    for (let i = 0; i < 7; i++) occupes.push(...creneauxLibres({ ...base, nombre: 1, occupes }));
    expect(occupes.map(dire)).toEqual(creneauxLibres({ ...base, nombre: 7 }).map(dire));
  });
  it("en pleine journée, ne prend que les créneaux encore devant soi, avec le temps de se raviser", () => {
    // Lundi 4 janvier, 14 h 20 à Paris : le créneau de 14 h 24 est trop proche.
    const lundi = { maintenant: new Date("2027-01-04T13:20:00Z"), nowMin: 14 * 60 + 20, jour: "mon" };
    expect(creneauxLibres({ ...base, ...lundi, nombre: 2 }).map(dire)).toEqual(["2027-01-04T15:12", "2027-01-05T08:00"]);
  });
  it("aucun jour travaillé, ou des horaires vides : rien, sans boucler", () => {
    expect(creneauxLibres({ ...base, nombre: 2, joursOuvres: new Set() })).toEqual([]);
    expect(creneauxLibres({ ...base, nombre: 2, finMin: base.debutMin })).toEqual([]);
  });
});

describe("rythmeDe", () => {
  it("le dernier rythme choisi, 5 personnes par jour à défaut", () => {
    expect(rythmeDe([])).toBe(RYTHME_DEFAUT);
    expect(RYTHME_DEFAUT).toBe(5);
    expect(rythmeDe([{ id: 3, parJour: 5 }, { id: 9, parJour: 8 }, { id: 4, parJour: 2 }])).toBe(8);
  });
});

describe("premiereTouche : ce qui partira vraiment en premier", () => {
  const etape = (stepOrder: number, channel: string, delayDays = 0, condition = "always") => ({ stepOrder, channel, delayDays, condition });
  const emailDabord = [etape(1, "email"), etape(2, "linkedin", 1), etape(3, "linkedin", 3, "if_invite_accepted"), etape(4, "email", 4)];
  it("l'e-mail quand l'adresse est connue, sinon l'invitation", () => {
    expect(premiereTouche(emailDabord, { email: true, linkedin: true })?.stepOrder).toBe(1);
    expect(premiereTouche(emailDabord, { email: false, linkedin: true })?.stepOrder).toBe(2);
  });
  it("rien quand aucun canal de la séquence n'atteint la personne", () => {
    expect(premiereTouche([etape(1, "email"), etape(2, "email", 4)], { email: false, linkedin: true })).toBeNull();
    expect(premiereTouche(emailDabord, { email: false, linkedin: false })).toBeNull();
  });
  it("passe ce qui est déjà parti", () => {
    expect(premiereTouche(emailDabord, { email: true, linkedin: true }, new Set([1, 2]))?.stepOrder).toBe(3);
  });
});
