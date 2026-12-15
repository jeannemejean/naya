import { describe, it, expect } from "vitest";
import { preparerSequence, bilanPreparation } from "./preparer-sequence";

class BriefIncomplet extends Error {}
const STEPS = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];

describe("preparerSequence", () => {
  it("écrit chaque étape dans l'ordre, chaque texte voit les précédents", async () => {
    const vus: string[][] = [];
    const r = await preparerSequence(STEPS, async (s, avant) => { vus.push([...avant]); return { subject: null, body: `T${s.id}` }; }, BriefIncomplet);
    expect(r.map((x) => x.body)).toEqual(["T1", "T2", "T3", "T4"]);
    expect(vus[2]).toEqual(["T1", "T2"]);
  });
  it("une étape ratée n'arrête pas les suivantes ; brief incomplet distingué d'une erreur", async () => {
    const r = await preparerSequence(STEPS, async (s) => {
      if (s.id === 2) throw new Error("ia");
      if (s.id === 3) throw new BriefIncomplet("brief");
      return { subject: null, body: `T${s.id}`, tropProche: s.id === 4 };
    }, BriefIncomplet);
    expect(r.map((x) => [x.erreur, x.briefIncomplet])).toEqual([[false, false], [true, false], [false, true], [false, false]]);
    expect(r[3].tropProche).toBe(true);
  });
});

describe("bilanPreparation", () => {
  it("compte les écrits, les trop proches et les ratés", () => {
    expect(bilanPreparation([
      { stepId: 1, body: "a", subject: null, erreur: false, briefIncomplet: false, tropProche: false },
      { stepId: 2, body: "b", subject: null, erreur: false, briefIncomplet: false, tropProche: true },
      { stepId: 3, body: null, subject: null, erreur: true, briefIncomplet: false, tropProche: false },
      { stepId: 4, body: null, subject: null, erreur: false, briefIncomplet: true, tropProche: false },
    ])).toEqual({ ecrits: 1, tropProches: 1, rates: 2, briefIncomplet: true });
  });
});
