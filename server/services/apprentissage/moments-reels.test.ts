import { describe, it, expect } from "vitest";
import { observerMoments, propositionsDeProfil, type Cochee } from "./moments-reels";

const J = { debut: 540, fin: 1080, dejeunerDebut: 720, dejeunerFin: 780, dejeuner: true };
// Hiver : Paris = UTC+1. « 15:00 » Paris = 14:00Z.
const cochee = (heureParis: string, o: Partial<Cochee> = {}, jour = "2026-11-17"): Cochee => {
  const [h, m] = heureParis.split(":").map(Number);
  const utc = new Date(Date.UTC(2026, 10, Number(jour.slice(8, 10)), h - 1, m));
  return { scheduledDate: "2026-11-17", completedAt: utc, contentId: null, type: "planning", taskEnergyType: "creative", source: "generated", ...o };
};
const serie = (n: number, heure: string, o: Partial<Cochee> = {}) => Array.from({ length: n }, () => cochee(heure, o));

describe("observerMoments + propositionsDeProfil", () => {
  const dix = [...serie(9, "15:00"), cochee("10:00")];

  it("9 créations sur 10 cochées l'après-midi, profil matin : proposition", () => {
    expect(propositionsDeProfil(observerMoments(dix, J), { creation: "matin" }))
      .toEqual([{ nature: "creation", moment: "apres_midi", n: 9, total: 10 }]);
  });
  it("profil déjà l'après-midi : rien ; « peu importe » : proposition", () => {
    expect(propositionsDeProfil(observerMoments(dix, J), { creation: "apres_midi" })).toEqual([]);
    expect(propositionsDeProfil(observerMoments(dix, J), {})).toHaveLength(1);
  });
  it("seuils : 7 cochages ; ou 60 % seulement : rien", () => {
    expect(propositionsDeProfil(observerMoments(serie(7, "15:00"), J), {})).toEqual([]);
    expect(propositionsDeProfil(observerMoments([...serie(6, "15:00"), ...serie(4, "10:00")], J), {})).toEqual([]);
  });
  it("non comptées : rattrapage du lendemain, déjeuner, hors journée, étape de post, sans nature", () => {
    const obs = observerMoments([
      cochee("10:00", {}, "2026-11-18"), cochee("12:30"), cochee("19:00"),
      cochee("10:00", { contentId: 4 }), cochee("10:00", { taskEnergyType: null }),
    ], J);
    expect(obs.reduce((s, o) => s + o.matin + o.apresMidi, 0)).toBe(0);
  });
  it("une tâche ramenée sur ce jour par le rattrapage (coche « faite hier ») n'est pas comptée", () => {
    expect(observerMoments([cochee("09:10", { rattrapee: true })], J)).toEqual([]);
  });
  it("sans déjeuner, 12:30 compte l'après-midi", () => {
    expect(observerMoments([cochee("12:30")], { ...J, dejeuner: false })).toEqual([{ nature: "creation", matin: 0, apresMidi: 1 }]);
  });
});
