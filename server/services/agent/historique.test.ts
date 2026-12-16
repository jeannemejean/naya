// Annotation de l'historique : sources injectées, aucun accès base.
import { describe, it, expect, vi } from "vitest";
import { annoterHistorique, historiqueSauvegarde } from "./historique";

const sauv = [
  { role: "user", content: "Rappelle Camille" },
  { role: "assistant", content: "C'est noté.", actions: { faites: [{ actionId: 7, resume: "Tâche « Rappeler Camille Fictive »" }, { actionId: 8, resume: "x" }] } },
  { role: "assistant", content: "Autre", actions: { faites: [] } },
];
const hist = [
  { role: "user" as const, content: "Rappelle Camille" },
  { role: "assistant" as const, content: "C'est noté." },
  { role: "user" as const, content: "Décale tout" },
];

describe("annoterHistorique", () => {
  it("ajoute une note pour les actions annulées, en une seule requête bornée à l'utilisatrice", async () => {
    const annulees = vi.fn(async () => [{ id: 7, resume: "Tâche « Rappeler Camille Fictive »" }]);
    const r = await annoterHistorique("u1", hist, { sauvegardes: async () => sauv, annulees });
    expect(annulees).toHaveBeenCalledTimes(1);
    expect(annulees).toHaveBeenCalledWith("u1", [7, 8]);
    expect(r[1].content).toBe("C'est noté.\n(Annulé ensuite par l'utilisatrice : Tâche « Rappeler Camille Fictive »)");
    expect(r[0]).toEqual(hist[0]);
    expect(r[2]).toEqual(hist[2]);
  });
  it("rien d'annulé : historique inchangé", async () => {
    const r = await annoterHistorique("u1", hist, { sauvegardes: async () => sauv, annulees: async () => [] });
    expect(r).toEqual(hist);
  });
  it("pas de message sauvegardé correspondant : aucune requête d'annulation", async () => {
    const annulees = vi.fn(async () => []);
    const r = await annoterHistorique("u1", [{ role: "assistant", content: "Inconnu" }], { sauvegardes: async () => sauv, annulees });
    expect(annulees).not.toHaveBeenCalled();
    expect(r[0].content).toBe("Inconnu");
  });
});

describe("historiqueSauvegarde", () => {
  it("construit l'historique depuis les messages sauvegardés, annoté, en une requête", async () => {
    const annulees = vi.fn(async () => [{ id: 8, resume: "x" }]);
    const r = await historiqueSauvegarde("u1", sauv as any, annulees);
    expect(annulees).toHaveBeenCalledTimes(1);
    expect(r).toHaveLength(3);
    expect(r[1].content).toBe("C'est noté.\n(Annulé ensuite par l'utilisatrice : x)");
    expect(r[2].content).toBe("Autre");
  });
});

// Valider, écarter ou laisser passer une proposition se fait par un bouton : le modèle n'en
// savait rien et la refaisait, ou parlait comme si elle attendait encore.
describe("historiqueSauvegarde : ce que sont devenues les propositions", () => {
  const maintenant = new Date("2026-12-16T10:00:00Z");
  const tour = (id: number, expireA: string) => ({ role: "assistant", content: `P${id}`, actions: { faites: [], propositions: [{ id, resume: `R${id}`, expireA }] } });
  const tours = [
    tour(1, "2026-12-16T09:30:00Z"), tour(2, "2026-12-16T09:30:00Z"), tour(3, "2026-12-16T09:30:00Z"),
    tour(4, "2026-12-16T09:30:00Z"), tour(5, "2026-12-16T10:30:00Z"),
  ];
  const etats = vi.fn(async () => [
    { id: 1, statut: "validee", expireA: new Date("2026-12-16T09:30:00Z"), echecs: 0 },
    { id: 2, statut: "validee", expireA: new Date("2026-12-16T09:30:00Z"), echecs: 2 },
    { id: 3, statut: "annulee", expireA: new Date("2026-12-16T09:30:00Z"), echecs: 0 },
    { id: 4, statut: "en_attente", expireA: new Date("2026-12-16T09:30:00Z"), echecs: 0 },
    { id: 5, statut: "en_attente", expireA: new Date("2026-12-16T10:30:00Z"), echecs: 0 },
  ]);

  it("une note par proposition, en une seule requête", async () => {
    const r = await historiqueSauvegarde("u1", tours as any, async () => [], { etats, maintenant });
    expect(etats).toHaveBeenCalledTimes(1);
    expect(etats).toHaveBeenCalledWith("u1", [1, 2, 3, 4, 5]);
    expect(r.map((t) => t.content)).toEqual([
      "P1\n(Validée ensuite par l'utilisatrice, c'est appliqué : R1)",
      "P2\n(Validée ensuite par l'utilisatrice, appliquée en partie seulement, 2 échec(s) : R2)",
      "P3\n(Écartée ensuite par l'utilisatrice, rien n'est appliqué : R3)",
      "P4\n(Expirée sans validation, rien n'est appliqué : R4)",
      "P5\n(Attend toujours sa validation, rien n'est appliqué : R5)",
    ]);
  });

  it("lecture en panne : l'historique reste, sans note", async () => {
    const r = await historiqueSauvegarde("u1", tours as any, async () => [], { etats: async () => { throw new Error("base"); }, maintenant });
    expect(r[0].content).toBe("P1");
  });
});
