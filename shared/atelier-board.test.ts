import { describe, expect, it } from "vitest";
import { boardDeLaSemaine, chiffresDuBoard, colonneDuPost, ordreDuBoard, type PostBoard } from "./atelier-board";

const post = (o: Partial<PostBoard> & { id: number }): PostBoard => ({
  titre: `Post ${o.id}`, platform: "instagram", postFormat: "carousel", scheduledFor: "2026-12-15T09:00:00.000Z",
  projectId: 16, etat: "brouillon", manques: [], sourceId: null, essaiId: null, tourner: null, monter: null, regle: null, ...o,
});

describe("colonneDuPost", () => {
  it("reel validé avec Tourner ouverte → à tourner", () => {
    expect(colonneDuPost(post({ id: 1, postFormat: "reel", etat: "valide", tourner: { id: 9, completed: false }, monter: { id: 10, completed: false } }))).toBe("a_tourner");
  });
  it("Tourner faite, Monter ouverte → au montage", () => {
    expect(colonneDuPost(post({ id: 1, postFormat: "reel", tourner: { id: 9, completed: true }, monter: { id: 10, completed: false } }))).toBe("au_montage");
  });
  it("validé sans tâche vidéo ouverte → prêt ; publié → publie ; brouillon → à écrire", () => {
    expect(colonneDuPost(post({ id: 1, etat: "valide" }))).toBe("pret");
    expect(colonneDuPost(post({ id: 1, etat: "publie", tourner: { id: 9, completed: false } }))).toBe("publie");
    expect(colonneDuPost(post({ id: 1, etat: "a_rediger" }))).toBe("a_ecrire");
  });
});

describe("boardDeLaSemaine", () => {
  it("pastille texte validé pour un reel validé pas encore tourné", () => {
    const b = boardDeLaSemaine([post({ id: 1, postFormat: "reel", etat: "valide", tourner: { id: 9, completed: false } })], "tout");
    expect(b.colonnes.a_tourner[0].pastille).toBe("texte_valide");
  });
  it("carrousel brouillon sans manque → à écrire, prêt à valider ; avec manque → à relire ; en rédaction → Naya rédige", () => {
    const b = boardDeLaSemaine([
      post({ id: 1 }), post({ id: 2, manques: ["visuel"] }), post({ id: 3, etat: "a_rediger", enRedaction: true }),
    ], "tout");
    expect(b.colonnes.a_ecrire.map((c) => [c.post.id, c.pastille])).toEqual([[1, "pret_a_valider"], [2, "a_relire"], [3, "naya_redige"]]);
  });
  it("un post de salon sans notes : « attend tes notes », jusqu'à ce qu'un texte existe", () => {
    const attend = { attendNotes: { id: 1, nom: "Who's Next" } };
    const b = boardDeLaSemaine([post({ id: 1, etat: "a_rediger", ...attend }), post({ id: 2, etat: "brouillon", ...attend })], "tout");
    expect(b.colonnes.a_ecrire.map((c) => c.pastille)).toEqual(["attend_notes", "pret_a_valider"]);
  });
  it("déclinaison imbriquée sous sa source, même si elle est validée", () => {
    const b = boardDeLaSemaine([
      post({ id: 1 }),
      post({ id: 2, platform: "linkedin", sourceId: 1, etat: "valide", scheduledFor: "2026-12-16T09:00:00.000Z" }),
    ], "tout");
    expect(b.colonnes.a_ecrire).toHaveLength(1);
    expect(b.colonnes.a_ecrire[0].declinaisons.map((d) => d.id)).toEqual([2]);
    expect(b.colonnes.pret).toHaveLength(0);
  });
  it("déclinaison d'une source déjà publiée → carte à part, visible et dans l'ordre j/k", () => {
    const b = boardDeLaSemaine([
      post({ id: 1, etat: "publie" }),
      post({ id: 2, platform: "linkedin", sourceId: 1, scheduledFor: "2026-12-16T09:00:00.000Z" }),
    ], "tout");
    expect(b.colonnes.a_ecrire.map((c) => c.post.id)).toEqual([2]);
    expect(b.publies[0].declinaisons).toEqual([]);
    expect(ordreDuBoard(b)).toEqual([2]);
  });
  it("déclinaison dont la source est hors semaine → carte à part", () => {
    const b = boardDeLaSemaine([post({ id: 2, platform: "linkedin", sourceId: 77, etat: "valide" })], "tout");
    expect(b.colonnes.pret.map((c) => c.post.id)).toEqual([2]);
  });
  it("publié → publiés, pas dans les colonnes", () => {
    const b = boardDeLaSemaine([post({ id: 1, etat: "publie" })], "tout");
    expect(b.publies.map((c) => c.post.id)).toEqual([1]);
    expect(Object.values(b.colonnes).flat()).toHaveLength(0);
  });
  it("filtre projet 15 → seuls les posts du projet 15", () => {
    const b = boardDeLaSemaine([post({ id: 1, projectId: 15 }), post({ id: 2, projectId: 16 })], 15);
    expect(Object.values(b.colonnes).flat().map((c) => c.post.id)).toEqual([1]);
  });
  it("tri par date dans chaque colonne", () => {
    const b = boardDeLaSemaine([post({ id: 1, scheduledFor: "2026-12-17T09:00:00.000Z" }), post({ id: 2, scheduledFor: "2026-12-15T09:00:00.000Z" })], "tout");
    expect(b.colonnes.a_ecrire.map((c) => c.post.id)).toEqual([2, 1]);
  });
});

describe("chiffresDuBoard", () => {
  it("compte les brouillons sans manque et le jour du plus proche ; les cartes à tourner", () => {
    const posts = [
      post({ id: 1, scheduledFor: "2026-12-17T09:00:00.000Z" }),
      post({ id: 2, scheduledFor: "2026-12-15T09:00:00.000Z" }),
      post({ id: 3, manques: ["visuel"], scheduledFor: "2026-12-14T09:00:00.000Z" }),
      post({ id: 4, postFormat: "reel", tourner: { id: 9, completed: false }, manques: ["video"] }),
    ];
    expect(chiffresDuBoard(posts, "tout")).toEqual({ aTourner: 1, aValider: 2, aValiderAvant: "2026-12-15" });
  });
  it("rien à valider → null", () => {
    expect(chiffresDuBoard([], "tout")).toEqual({ aTourner: 0, aValider: 0, aValiderAvant: null });
  });
});

describe("ordreDuBoard", () => {
  it("colonnes dans l'ordre, déclinaisons juste après leur source", () => {
    const b = boardDeLaSemaine([
      post({ id: 5, etat: "valide" }),
      post({ id: 1 }),
      post({ id: 2, sourceId: 1, platform: "linkedin" }),
      post({ id: 3, postFormat: "reel", tourner: { id: 9, completed: false } }),
    ], "tout");
    expect(ordreDuBoard(b)).toEqual([1, 2, 3, 5]);
  });
});

describe("posts écrits hors de Naya (Metricool)", () => {
  it("une carte externe garde ses marques et reste dans « prêt » sans pastille", () => {
    const b = boardDeLaSemaine([post({ id: 1, etat: "valide", externe: true, aConfirmer: [{ id: 4, titre: "Le mien", jour: "mardi" }] })], "tout");
    expect(b.colonnes.pret[0].post).toMatchObject({ externe: true, aConfirmer: [{ id: 4, titre: "Le mien", jour: "mardi" }] });
    expect(b.colonnes.pret[0].pastille).toBeNull();
  });
  it("j/k ne s'arrête jamais sur un post externe (il ne s'ouvre pas dans l'éditeur)", () => {
    const b = boardDeLaSemaine([
      post({ id: 1 }),
      post({ id: 2, etat: "valide", externe: true }),
      post({ id: 3, etat: "valide", externe: true, scheduledFor: "2026-12-16T09:00:00.000Z" }),
      post({ id: 4, etat: "valide", externe: true, sourceId: 3, platform: "linkedin", scheduledFor: "2026-12-16T09:00:00.000Z" }),
      post({ id: 5, etat: "valide" }),
    ], "tout");
    expect(ordreDuBoard(b)).toEqual([1, 5]);
  });
});
