// Un geste à la main (déposer, étirer) : c'est la tâche touchée qui garde sa place, les autres s'écartent.
import { describe, it, expect } from "vitest";
import { repackDay, repackDayParRang, type RepackTaskRang } from "./schedule-repack";

const h = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const hh = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const opts = { dayStartMin: h("09:00"), dayEndMin: h("18:00"), lunchStartMin: h("12:00"), lunchEndMin: h("14:00"), lunchEnabled: true, bufferMin: 10 };
const t = (id: number, debut: string, duree: number, x: Partial<RepackTaskRang> = {}): RepackTaskRang => ({ id, startMin: h(debut), durationMin: duree, ...x });
const places = (l: RepackTaskRang[], r: { moves: any[]; overflow: number[] }) => Object.fromEntries(l.map((x) => [x.id,
  r.overflow.includes(x.id) ? "demain" : hh(r.moves.find((m) => m.id === x.id)?.newStartMin ?? x.startMin)]));
const journee = (l: RepackTaskRang[], o = opts) => places(l, repackDayParRang(l, o, "2026-12-16", "2026-12-17"));

describe("tâche posée ou étirée à la main", () => {
  it("étirée sur la suivante : la suivante se décale, elle ne bouge pas", () => {
    expect(journee([t(1, "14:00", 90, { posee: true }), t(2, "15:10", 30)])).toEqual({ 1: "14:00", 2: "15:40" });
  });
  it("journée pleine : une autre part, même mieux classée, jamais celle qu'on vient d'étirer", () => {
    const l = [t(2, "14:00", 30, { rang: 1 }), t(3, "14:40", 70, { rang: 2 }), t(4, "16:00", 90, { posee: true, rang: 0 }), t(5, "17:10", 30, { rang: 3 })];
    expect(journee(l)).toEqual({ 2: "14:00", 3: "14:40", 4: "16:00", 5: "demain" });
  });
  it("déposée sur un créneau occupé par une tâche déplaçable : elle le prend", () => {
    expect(journee([t(1, "14:00", 30), t(2, "14:00", 60, { posee: true })])).toEqual({ 2: "14:00", 1: "15:10" });
    expect(journee([t(1, "14:00", 60), t(2, "14:30", 30, { posee: true })])).toEqual({ 2: "14:30", 1: "15:10" });
  });
  it("étirée au-delà de la fin de journée : elle remonte pour finir à l'heure, le même jour", () => {
    expect(journee([t(1, "17:00", 90, { posee: true }), t(2, "14:00", 60)])).toEqual({ 1: "16:30", 2: "14:00" });
  });
  it("sur un rendez-vous ou la pause : juste après", () => {
    expect(journee([t(1, "15:00", 30, { posee: true })], { ...opts, blockedRanges: [{ start: h("15:00"), end: h("16:00") }] } as any)).toEqual({ 1: "16:00" });
    expect(journee([t(1, "12:30", 30, { posee: true })])).toEqual({ 1: "14:00" });
  });
  it("une étape de post déposée à 16 h y reste, au lieu de repartir au plus tôt", () => {
    expect(journee([t(1, "16:00", 30, { posee: true, auPlusTot: true }), t(2, "09:00", 30, { auPlusTot: true })])).toEqual({ 1: "16:00", 2: "09:00" });
  });
  it("le re-tassage suivant, sans le geste, ne change plus rien", () => {
    const l = [t(1, "14:00", 60), t(2, "14:30", 30, { posee: true }), t(3, "16:00", 60), t(4, "10:00", 30)];
    const r = repackDayParRang(l, opts, "2026-12-16", "2026-12-17");
    const apres = l.map((x) => ({ ...x, posee: undefined, startMin: r.moves.find((m) => m.id === x.id)?.newStartMin ?? x.startMin }));
    expect(repackDay(apres, opts)).toEqual({ moves: [], overflow: [] });
  });
});
