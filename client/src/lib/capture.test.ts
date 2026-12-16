import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { cacheNeuf, rendre } from "@/test/rendu";
import QuickCapture from "@/components/quick-capture";
import { nombreDeTachesCreees, rythmeCapture } from "./capture";

const maintenant = new Date("2026-12-16T10:00:00Z");
const note = (o: object = {}) => ({ id: 1, content: "x", classifiedType: null, createdAt: "2026-12-16T09:59:30Z", routingStatus: "inbox", routedTo: null, ...o }) as any;

describe("relecture des notes", () => {
  it("rapide juste après une note, le temps que Naya la range", () => {
    expect(rythmeCapture([note()], true, maintenant)).toBe(4000);
  });
  it("une note jamais rangée (Naya n'a pas répondu) ne fait plus relire toutes les 4 s pour toujours", () => {
    expect(rythmeCapture([note({ createdAt: "2026-12-15T09:00:00Z" })], true, maintenant)).toBe(60000);
    expect(rythmeCapture([note({ createdAt: null })], true, maintenant)).toBe(60000);
  });
  it("rien en cours : lent ; onglet caché : rien", () => {
    expect(rythmeCapture([note({ classifiedType: "idea" })], true, maintenant)).toBe(60000);
    expect(rythmeCapture(undefined, true, maintenant)).toBe(60000);
    expect(rythmeCapture([note()], false, maintenant)).toBe(false);
  });
  it("compte les notes devenues des tâches : c'est le signal pour relire la journée", () => {
    expect(nombreDeTachesCreees([note({ routedTo: "task:42" }), note({ routedTo: "idea_board" }), note()])).toBe(1);
  });
});

describe("les étiquettes des notes sont en français", () => {
  it("ni « Task », ni « Idea », ni « Reminder »", () => {
    const cache = cacheNeuf();
    cache.setQueryData(["/api/capture"], ["task", "idea", "reminder", "unknown", "emotional_signal", "behavioral_insight", "milestone_trigger"]
      .map((classifiedType, id) => note({ id, content: `n${id}`, classifiedType })));
    const html = rendre(createElement(QuickCapture, { variante: "carte" }), cache);
    for (const anglais of ["Task", "Idea", "Reminder", "Unknown", "Heard", "Noted", "Trigger"]) expect(html).not.toContain(`>${anglais}<`);
    for (const mot of ["Tâche", "Idée", "Rappel"]) expect(html).toContain(`>${mot}<`);
  });
});
