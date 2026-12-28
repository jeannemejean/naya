import { describe, it, expect } from "vitest";
import { journeeV2, resumeJournee, dureeLisible, type TacheV2, motDe } from "./journee";
import type { LigneNaya } from "@shared/accueil";

const t = (id: number, o: Partial<TacheV2> = {}): TacheV2 => ({
  id, title: `Tâche ${id}`, completed: false, scheduledTime: null, priority: 1, estimatedDuration: 30, projectId: 16, ...o,
});
const ligne = (cle: string, duree: 2 | 5 = 2): LigneNaya => ({ cle, genre: duree === 2 ? "question" : "geste", titre: cle, raison: "r", duree, action: { kind: "profil" } });
const projets = new Map([[16, "Jeanne — Personal branding"]]);

describe("journeeV2", () => {
  it("urgences d'abord, puis lignes de Naya, puis l'heure, puis le sans-heure", () => {
    const e = journeeV2(
      [t(1, { scheduledTime: "09:30" }), t(2, { scheduledTime: "11:00", urgent: true }), t(3), t(4, { scheduledTime: "08:00" })],
      [ligne("profil")], [{ id: 9, titre: "Déclinaison LinkedIn", heure: "12:00", reseau: "linkedin" }], [], projets,
    );
    expect(e.map((x) => x.cle)).toEqual(["tache-2", "ligne-profil", "tache-4", "tache-1", "publication-9", "tache-3"]);
  });
  it("une tâche clé apparaît une seule fois, marquée", () => {
    const e = journeeV2([t(1), t(2)], [], [], [2, 2], projets);
    expect(e.filter((x) => x.tache?.id === 2)).toHaveLength(1);
    expect(e.find((x) => x.tache?.id === 2)?.cleDuJour).toBe(true);
  });
  it("un rendez-vous d'agenda : raison « Google Agenda », pas de bouton", () => {
    const e = journeeV2([t(-1001, { source: "gcal", scheduledTime: "11:00", title: "Appel découverte" })], [], [], [], projets);
    expect(e[0]).toMatchObject({ genre: "agenda", raison: "Google Agenda", action: null });
  });
  it("le bouton dépend de la source", () => {
    const e = journeeV2([
      t(1, { source: "reponse_prospect", leadId: 7 }), t(2, { source: "accueil_urgence" }),
      t(3, { source: "relance_prospect", leadId: 8 }), t(4, { type: "outreach", leadId: 9 }), t(5),
    ], [ligne("profil")], [], [], projets);
    const action = (cle: string) => e.find((x) => x.cle === cle)?.action;
    expect([action("tache-1"), action("tache-2"), action("tache-3"), action("tache-4"), action("tache-5"), action("ligne-profil")])
      .toEqual(["repondre", "valider", "relancer", "relancer", null, "naya"]);
  });
  it("une ligne qui mène ailleurs dit son vrai geste, « Répondre » sinon", () => {
    const vers = (action: any) => journeeV2([], [{ ...ligne("x"), action }], [], [], projets)[0];
    expect(motDe(vers({ kind: "lien", href: "/salons/1", mot: "valider" }))).toBe("valider");
    expect(motDe(vers({ kind: "lien", href: "/atelier#envies" }))).toBe("naya");
    expect(motDe(vers({ kind: "profil" }))).toBe("naya");
  });
  it("la raison : le pourquoi s'il existe, sinon le projet et la durée", () => {
    const e = journeeV2([t(1, { pourquoi: "Avancer le site" }), t(2, { estimatedDuration: 90 })], [], [], [], projets);
    expect(e.find((x) => x.cle === "tache-1")?.raison).toBe("Avancer le site");
    expect(e.find((x) => x.cle === "tache-2")?.raison).toBe("Jeanne — Personal branding · 1 h 30");
  });
  it("les jalons sont écartés", () => {
    expect(journeeV2([t(1, { type: "milestone" })], [], [], [], projets)).toEqual([]);
  });
});

describe("resumeJournee", () => {
  const date = "2026-12-08";
  it("tâches et lignes comptées, agenda et publications exclus", () => {
    const e = journeeV2([
      t(1, { estimatedDuration: 30, urgent: true }), t(2, { estimatedDuration: 60, urgent: true }), t(3, { estimatedDuration: 60 }), t(4, { estimatedDuration: 45 }),
      t(5, { estimatedDuration: 60, completed: true }), t(-1001, { source: "gcal", estimatedDuration: 60 }),
    ], [ligne("profil", 2), ligne("cloture", 5)], [{ id: 9, titre: "x", heure: "12:00", reseau: "linkedin" }], [], projets);
    expect(resumeJournee(e, date)).toBe("Mardi 8 décembre : 6 tâches, 3 h 22. Deux choses urgentes sont placées en premier.");
  });
  it("une seule urgence", () => {
    expect(resumeJournee(journeeV2([t(1, { urgent: true })], [], [], [], projets), date)).toBe("Mardi 8 décembre : 1 tâche, 30 min. Une chose urgente est placée en premier.");
  });
  it("sans urgence : une seule phrase ; rien : rien de prévu", () => {
    expect(resumeJournee(journeeV2([t(1, { estimatedDuration: 60 })], [], [], [], projets), date)).toBe("Mardi 8 décembre : 1 tâche, 1 h.");
    expect(resumeJournee([], date)).toBe("Mardi 8 décembre : rien de prévu.");
  });
  it("tout coché : « tout est fait », pas « rien de prévu » (la journée barrée est juste en dessous)", () => {
    const e = journeeV2([t(1, { completed: true }), t(2, { completed: true })], [], [], [], projets);
    expect(resumeJournee(e, date)).toBe("Mardi 8 décembre : tout est fait.");
    // Un rendez-vous ou une publication ne sont pas des tâches : sans tâche, rien n'était prévu.
    expect(resumeJournee(journeeV2([t(-1001, { source: "gcal" })], [], [], [], projets), date)).toBe("Mardi 8 décembre : rien de prévu.");
  });
  it("durée lisible", () => {
    expect([dureeLisible(45), dureeLisible(60), dureeLisible(202)]).toEqual(["45 min", "1 h", "3 h 22"]);
  });
});

describe("resumeJournee en vacances", () => {
  it("dit jusqu'à quand, à la place des tâches ; le dernier jour, sans date", () => {
    const vacances = { debut: "2026-12-28", fin: "2027-01-03" };
    expect(resumeJournee([], "2026-12-29", "pret", vacances)).toBe("Mardi 29 décembre : tu es en vacances jusqu'au dimanche 3 janvier.");
    expect(resumeJournee([], "2027-01-03", "pret", vacances)).toBe("Dimanche 3 janvier : tu es en vacances.");
    expect(resumeJournee([], "2026-12-29", "pret", { ...vacances, fin: "2027-01-01" })).toContain("jusqu'au vendredi 1er janvier.");
    expect(resumeJournee([], "2026-12-29", "chargement", vacances)).toBe("Mardi 29 décembre");
  });
});

describe("resumeJournee pendant le chargement (retour du 7 déc.)", () => {
  it("ne dit jamais « rien de prévu » tant que la journée n'est pas chargée", () => {
    expect(resumeJournee([], "2026-12-07", "chargement")).toBe("Lundi 7 décembre");
    expect(resumeJournee([], "2026-12-07", "pret")).toBe("Lundi 7 décembre : rien de prévu.");
    expect(resumeJournee([], "2026-12-07")).toBe("Lundi 7 décembre : rien de prévu.");
  });
});
