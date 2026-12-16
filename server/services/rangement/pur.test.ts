// Ranger au lieu de supprimer : ce qui part, ce qui reste, et à quelle date tout revient.
import { describe, it, expect } from "vitest";
import { calendrierAuRetour, decalageAuRetour, memeHeurePlusSemaines, rangeEnRedemarrant, semainesDemandees } from "./pur";

const tache = (p: Record<string, unknown> = {}) => ({ source: "generated", ...p });

describe("redémarrer la planification : ce qui est rangé", () => {
  it("le plan proposé par Naya et ce qu'elle a noté elle-même", () => {
    for (const source of ["generated", "auto", "replan", "manual", "campaign", "companion", "goal", null]) {
      expect(rangeEnRedemarrant(tache({ source })), String(source)).toBe(true);
    }
  });

  it("reste en place : ce que Naya croirait déjà traité une fois rangé, et ne reposerait jamais", () => {
    for (const source of [
      "vie_perso", "plan_rebours", "relance_envoi", "relance_prospect", "reponse_prospect", "proposition_prospect", "prospection",
      "accueil_urgence", "publication_echec", "reconnexion_compte", "fil_mail", "fil_cloture", "appel_offres", "engagement",
      "premier_commentaire", "communaute", "relais", "accueil_client", "veille_ao", "milestone_trigger",
    ]) expect(rangeEnRedemarrant(tache({ source })), source).toBe(false);
  });

  it("reste en place : un créneau régulier, une étape d'un post, un prospect, un jalon, une heure fixe, l'atelier", () => {
    for (const p of [
      { ritualId: 4 }, { contentId: 12 }, { leadId: 8 }, { type: "milestone" }, { schedulingMode: "fixed" },
      { taskType: "atelier_contenu" }, { taskType: "atelier_validation" },
    ]) expect(rangeEnRedemarrant(tache(p)), JSON.stringify(p)).toBe(false);
  });

  it("jamais une tâche faite ou déjà archivée", () => {
    expect(rangeEnRedemarrant(tache({ completed: true }))).toBe(false);
    expect(rangeEnRedemarrant(tache({ archivedAt: new Date() }))).toBe(false);
  });
});

describe("reprendre une campagne : de combien décaler", () => {
  const le = new Date("2026-12-16T10:00:00Z"); // mercredi
  it("reprise avant le premier post : rien ne bouge", () => {
    expect(decalageAuRetour({ posts: [new Date("2026-12-18T08:00:00Z"), new Date("2026-12-22T08:00:00Z")], le, maintenant: new Date("2026-12-17T10:00:00Z") })).toBe(0);
  });
  it("un post a vu sa date passer : le plus petit nombre de semaines entières qui remet le premier à venir", () => {
    const posts = [new Date("2026-12-22T08:00:00Z"), new Date("2026-12-18T08:00:00Z")];
    expect(decalageAuRetour({ posts, le, maintenant: new Date("2026-12-18T08:00:00Z") })).toBe(1);
    expect(decalageAuRetour({ posts, le, maintenant: new Date("2027-01-07T10:00:00Z") })).toBe(3);
  });
  it("aucun post rangé : le plan reprend là où il s'était arrêté, de lundi à lundi", () => {
    expect(decalageAuRetour({ posts: [], le, maintenant: new Date("2026-12-20T10:00:00Z") })).toBe(0);
    expect(decalageAuRetour({ posts: [], le, maintenant: new Date("2027-01-04T10:00:00Z") })).toBe(3);
  });
  it("le décalage qu'elle demande l'emporte, sauf s'il laisse encore le premier post dans le passé", () => {
    const posts = [new Date("2026-12-18T08:00:00Z")];
    expect(decalageAuRetour({ posts, le, maintenant: new Date("2026-12-17T10:00:00Z"), auMoins: 2 })).toBe(2);
    expect(decalageAuRetour({ posts, le, maintenant: new Date("2027-01-07T10:00:00Z"), auMoins: 1 })).toBe(3);
  });
  it("« décaler de 2 semaines » est compris quand c'est toute la consigne, jamais deviné dans une phrase plus large", () => {
    for (const [note, n] of [
      ["Décaler de 2 semaines", 2], ["décale tout d’une semaine.", 1], ["Décaler les tâches de 2 semaines", 2], ["Repousse la campagne de trois semaines", 3],
      ["Décale LinkedIn de 2 semaines, garde le reste", 0], ["Ne décale pas de 2 semaines", 0], ["Réduire la fréquence LinkedIn", 0], ["Décaler de plusieurs semaines", 0], ["Décaler de 90 semaines", 0], [null, 0],
    ] as const) expect(semainesDemandees(note), String(note)).toBe(n);
  });
  it("même jour, même heure à Paris, même à travers le changement d'heure", () => {
    expect(memeHeurePlusSemaines(new Date("2026-10-20T07:30:00Z"), 1).toISOString()).toBe("2026-10-27T08:30:00.000Z");
    expect(memeHeurePlusSemaines(new Date("2026-12-18T08:00:00Z"), 0).toISOString()).toBe("2026-12-18T08:00:00.000Z");
  });
});

describe("reprendre une campagne : les tâches", () => {
  it("décalées d'autant, jamais dans le passé ; l'heure ne suit que si le jour est le sien", () => {
    const c = calendrierAuRetour([
      { id: 1, scheduledDate: "2026-12-21" }, { id: 2, scheduledDate: "2026-12-16" }, { id: 3, scheduledDate: null },
    ], 1, "2026-12-24");
    expect(c).toEqual([
      { id: 1, jour: "2026-12-28", garderHeure: true },
      { id: 2, jour: "2026-12-24", garderHeure: false },
      { id: 3, jour: null, garderHeure: true },
    ]);
  });
});
