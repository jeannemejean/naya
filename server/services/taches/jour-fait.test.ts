import { describe, it, expect } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { placeDuFait, champsJourFait, cochee, decochee, memoireDeCoche } from "./jour-fait";

// Lundi 14 déc. 2026, 9 h 30 à Paris.
const MAINTENANT = new Date("2026-12-14T08:30:00Z");

describe("placeDuFait", () => {
  it("une tâche cochée avant sa date revient au jour où elle a été faite, finissant maintenant", () => {
    expect(placeDuFait({ scheduledDate: "2026-12-16", estimatedDuration: 60 }, MAINTENANT))
      .toEqual({ scheduledDate: "2026-12-14", scheduledTime: "08:30", scheduledEndTime: "09:30" });
  });
  it("durée absente : 30 min ; jamais avant minuit", () => {
    expect(placeDuFait({ scheduledDate: "2026-12-18", estimatedDuration: null }, MAINTENANT)?.scheduledTime).toBe("09:00");
    expect(placeDuFait({ scheduledDate: "2026-12-18", estimatedDuration: 60 }, new Date("2026-12-13T23:10:00Z")))
      .toEqual({ scheduledDate: "2026-12-14", scheduledTime: "00:00", scheduledEndTime: "00:10" });
  });
  it("une tâche du jour, du passé ou sans date garde sa place", () => {
    expect(placeDuFait({ scheduledDate: "2026-12-14", estimatedDuration: 60 }, MAINTENANT)).toBeNull();
    expect(placeDuFait({ scheduledDate: "2026-11-27", estimatedDuration: 60 }, MAINTENANT)).toBeNull();
    expect(placeDuFait({ scheduledDate: null, estimatedDuration: 60 }, MAINTENANT)).toBeNull();
  });
});

describe("champsJourFait", () => {
  it("ne touche la date que si elle est après aujourd'hui (heure de Paris)", () => {
    const c = champsJourFait(MAINTENANT);
    const q = new PgDialect().sqlToQuery(sql`${c.scheduledDate}|${c.scheduledEndTime}`);
    expect(q.sql).toContain(`case when ("tasks"."scheduled_date" >`);
    expect(q.sql).toContain(`else "tasks"."scheduled_date" end`);
    expect(q.params).toContain("2026-12-14");
    expect(q.params).toContain("09:30");
  });
  it("un créneau régulier garde sa date : celui d'aujourd'hui existe déjà, et le matin recréerait le sien", () => {
    const q = new PgDialect().sqlToQuery(sql`${champsJourFait(MAINTENANT).scheduledDate}`);
    expect(q.sql).toContain(`and "tasks"."ritual_id" is null`);
    expect(placeDuFait({ scheduledDate: "2026-12-16", estimatedDuration: 60, ritualId: 5 }, MAINTENANT)).toBeNull();
  });
  it("cochee() coche et date la complétion", () => {
    const c = cochee(MAINTENANT);
    expect(c.completed).toBe(true);
    expect(c.completedAt).toBe(MAINTENANT);
    expect(c).toHaveProperty("scheduledDate");
  });
});

describe("cocher en avance puis décocher", () => {
  const jeudi = { scheduledDate: "2026-12-17", scheduledTime: "09:00", scheduledEndTime: "09:20", estimatedDuration: 20, actionData: { jourChoisi: "2026-12-17" } as any };
  const apresCoche = { ...jeudi, ...placeDuFait(jeudi, MAINTENANT)!, ...memoireDeCoche(jeudi, MAINTENANT) };

  it("une coche par erreur s'annule : la tâche retourne à son jour et à son heure", () => {
    expect(apresCoche.scheduledDate).toBe("2026-12-14");
    expect(decochee(apresCoche, MAINTENANT)).toEqual({ completed: false, completedAt: null, scheduledDate: "2026-12-17", scheduledTime: "09:00", scheduledEndTime: "09:20", actionData: { jourChoisi: "2026-12-17" } });
  });
  it("déplacée depuis, ou jour prévu passé : elle reste où elle est", () => {
    expect(decochee({ ...apresCoche, scheduledDate: "2026-12-15" }, MAINTENANT)).not.toHaveProperty("scheduledDate");
    expect(decochee(apresCoche, new Date("2026-12-20T08:00:00Z"))).not.toHaveProperty("scheduledDate");
  });
  it("cochée à son jour : rien à retenir, rien à rendre", () => {
    const duJour = { ...jeudi, scheduledDate: "2026-12-14" };
    expect(memoireDeCoche(duJour, MAINTENANT)).toEqual({});
    expect(decochee(duJour, MAINTENANT)).toEqual({ completed: false, completedAt: null });
  });
});
