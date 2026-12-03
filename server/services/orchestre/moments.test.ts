import { describe, it, expect } from "vitest";
import { rangerJournee, type ARanger, type Journee } from "./moments";

const J: Journee = { debut: 540, fin: 1080, dejeunerDebut: 720, dejeunerFin: 780, dejeuner: true, plancher: 540, respiration: 0, occupees: [] };
const P = { prospection: "matin", creation: "apres_midi" } as const;
let n = 0;
const t = (o: Partial<ARanger>): ARanger => ({ id: ++n, duree: 30, nature: null, critique: false, groupe: null, rang: 0, debutActuel: null, ...o });

describe("rangerJournee", () => {
  it("chaque nature va à son moment", () => {
    const c = t({ nature: "creation", duree: 60, debutActuel: 540, rang: 0 });
    const p = t({ nature: "prospection", debutActuel: 900, rang: 1 });
    const r = rangerJournee([c, p], J, P);
    expect(r.get(p.id)).toBe(540);
    expect(r.get(c.id)).toBe(780);
  });

  it("même nature = un bloc contigu ; l'indifférente vient après", () => {
    const a = t({ nature: "prospection", rang: 0 }), b = t({ nature: "prospection", rang: 2 }), c = t({ nature: "prospection", rang: 4 });
    const adm = t({ nature: "admin", rang: 1 });
    const r = rangerJournee([adm, c, b, a], J, P);
    expect([r.get(a.id), r.get(b.id), r.get(c.id)]).toEqual([540, 570, 600]);
    expect(r.get(adm.id)).toBe(630);
  });

  it("la critique est posée la première", () => {
    const crit = t({ critique: true, rang: 5 });
    const p = t({ nature: "prospection", duree: 180, rang: 0 });
    const r = rangerJournee([p, crit], J, P);
    expect(r.get(crit.id)).toBe(540);
    expect(r.get(p.id)).toBe(780);
  });

  it("rien sur un rendez-vous", () => {
    const p = t({ nature: "prospection" });
    expect(rangerJournee([p], { ...J, occupees: [{ start: 540, end: 600 }] }, P).get(p.id)).toBe(600);
  });

  it("jamais avant le plancher : repli après maintenant", () => {
    const p = t({ nature: "prospection" });
    expect(rangerJournee([p], { ...J, plancher: 870 }, P).get(p.id)).toBe(870);
  });

  it("plus longue que sa fenêtre : ailleurs dans la journée si elle tient, sinon ne bouge pas", () => {
    const c = t({ nature: "creation", duree: 400 });
    expect(rangerJournee([c], J, P).has(c.id)).toBe(false);
    expect(rangerJournee([c], { ...J, dejeuner: false }, P).get(c.id)).toBe(540);
  });

  it("respiration après chaque tâche, comme le re-tassage (sinon il réécarte le bloc chaque matin)", () => {
    const a = t({ nature: "prospection", rang: 0 }), b = t({ nature: "prospection", rang: 1 }), adm = t({ nature: "admin", rang: 2 });
    const r = rangerJournee([a, b, adm], { ...J, respiration: 10 }, P);
    expect([r.get(a.id), r.get(b.id), r.get(adm.id)]).toEqual([540, 580, 620]);
  });

  it("une tâche « peu importe » dont le créneau est libre ne bouge pas", () => {
    const r = t({ nature: "reflexion", debutActuel: 900 });
    expect(rangerJournee([r], J, P).has(r.id)).toBe(false);
  });

  it("une tâche « peu importe » qui gêne le moment d'une autre lui cède la place", () => {
    const r = t({ nature: "reflexion", debutActuel: 540, rang: 0 });
    const p = t({ nature: "prospection", debutActuel: 900, rang: 1 });
    const res = rangerJournee([r, p], J, P);
    expect(res.get(p.id)).toBe(540);
    expect(res.get(r.id)).toBe(570);
  });

  it("la respiration avant une tâche flexible est réservée (sinon le re-tassage la décale)", () => {
    const a = t({ nature: "prospection", rang: 0 }), b = t({ nature: "prospection", duree: 20, rang: 1 });
    const r = rangerJournee([a, b], { ...J, respiration: 10, occupees: [{ start: 600, end: 640, souple: true }] }, P);
    expect([r.get(a.id), r.get(b.id)]).toEqual([640, 680]);
  });

  it("pas de respiration réservée avant un rendez-vous", () => {
    const a = t({ nature: "prospection", duree: 60 });
    expect(rangerJournee([a], { ...J, respiration: 10, occupees: [{ start: 600, end: 660 }] }, P).get(a.id)).toBe(540);
  });

  it("idempotent", () => {
    const xs = [t({ nature: "creation", duree: 60, rang: 0 }), t({ nature: "prospection", rang: 1 }), t({ critique: true, rang: 2 }), t({ groupe: "g", rang: 3 })];
    const r = rangerJournee(xs, J, P);
    const apres = xs.map((x) => ({ ...x, debutActuel: r.get(x.id) ?? x.debutActuel }));
    expect(rangerJournee(apres, J, P).size).toBe(0);
  });
});
