import { describe, it, expect } from "vitest";
import { depotVers, deplacerCarte, boardDeLaSemaine, type PostBoard } from "./atelier-board";

const post = (o: Partial<PostBoard> = {}): PostBoard => ({
  id: 1, titre: "x", platform: "instagram", postFormat: "reel", scheduledFor: "2026-12-15T09:00:00Z", projectId: 1,
  etat: "brouillon", manques: [], sourceId: null, essaiId: null, tourner: null, monter: null, regle: null, ...o,
});
const T = (id: number, completed: boolean) => ({ id, completed });

describe("depotVers", () => {
  it("À écrire → Prêt : valide le post", () => {
    expect(depotVers(post(), "pret")).toEqual({ ok: true, actions: [{ type: "valider" }] });
  });
  it("refuse Prêt s'il manque quelque chose ou si le texte n'est pas rédigé", () => {
    expect(depotVers(post({ manques: ["visuel"] as any }), "pret")).toEqual({ ok: false, raison: "manques" });
    expect(depotVers(post({ etat: "a_rediger" }), "pret")).toEqual({ ok: false, raison: "pas_redige" });
    expect(depotVers(post({ enRedaction: true }), "pret")).toEqual({ ok: false, raison: "pas_redige" });
  });
  it("À tourner → Au montage : coche Tourné", () => {
    expect(depotVers(post({ tourner: T(10, false), monter: T(11, false) }), "au_montage")).toEqual({ ok: true, actions: [{ type: "cocher", tacheId: 10 }] });
  });
  it("Au montage → Prêt : coche Monté et valide le texte d'abord", () => {
    expect(depotVers(post({ tourner: T(10, true), monter: T(11, false) }), "pret"))
      .toEqual({ ok: true, actions: [{ type: "valider" }, { type: "cocher", tacheId: 11 }] });
    expect(depotVers(post({ etat: "valide", tourner: T(10, true), monter: T(11, false) }), "pret"))
      .toEqual({ ok: true, actions: [{ type: "cocher", tacheId: 11 }] });
  });
  it("Au montage → À tourner : décoche Tourné", () => {
    expect(depotVers(post({ tourner: T(10, true), monter: T(11, false) }), "a_tourner")).toEqual({ ok: true, actions: [{ type: "decocher", tacheId: 10 }] });
  });
  it("Prêt → À écrire : repasse en brouillon", () => {
    expect(depotVers(post({ etat: "valide" }), "a_ecrire")).toEqual({ ok: true, actions: [{ type: "devalider" }] });
  });
  it("Prêt → Au montage : décoche Monté", () => {
    expect(depotVers(post({ etat: "valide", tourner: T(10, true), monter: T(11, true) }), "au_montage")).toEqual({ ok: true, actions: [{ type: "decocher", tacheId: 11 }] });
  });
  it("refus : post texte vers la vidéo, vidéo en cours vers À écrire, externe, publié, même colonne", () => {
    expect(depotVers(post({ postFormat: "text" }), "a_tourner")).toEqual({ ok: false, raison: "pas_de_video" });
    expect(depotVers(post({ postFormat: "text" }), "au_montage")).toEqual({ ok: false, raison: "pas_de_video" });
    expect(depotVers(post({ tourner: T(10, false) }), "a_ecrire")).toEqual({ ok: false, raison: "video_en_cours" });
    expect(depotVers(post({ externe: true }), "pret")).toEqual({ ok: false, raison: "lecture_seule" });
    expect(depotVers(post({ etat: "publie" }), "pret")).toEqual({ ok: false, raison: "lecture_seule" });
    expect(depotVers(post(), "a_ecrire")).toEqual({ ok: false, raison: "meme_colonne" });
  });
});

describe("deplacerCarte", () => {
  it("déplace la carte avec ses déclinaisons, triée par date", () => {
    const b = boardDeLaSemaine([
      post({ id: 1, scheduledFor: "2026-12-16T09:00:00Z" }),
      post({ id: 2, platform: "linkedin", sourceId: 1 }),
      post({ id: 3, etat: "valide", scheduledFor: "2026-12-17T09:00:00Z" }),
    ], "tout");
    const n = deplacerCarte(b, 1, "pret");
    expect(n.colonnes.a_ecrire).toHaveLength(0);
    expect(n.colonnes.pret.map((c) => c.post.id)).toEqual([1, 3]);
    expect(n.colonnes.pret[0].declinaisons.map((d) => d.id)).toEqual([2]);
    expect(deplacerCarte(b, 99, "pret")).toBe(b);
  });
});
