import { describe, expect, it } from "vitest";
import { regleFormat } from "@shared/formats-reseaux";
import { aUneCouverture, couvertureVerticale, depotDe, genreTexte, ideeAMontrer, lignesOptions, partiraSeul, trierDepot } from "./regles";

const V = { type: "video/mp4" }, I = { type: "image/jpeg" }, P = { type: "application/pdf" };
const lignes = (o: any) => lignesOptions({ reseau: "instagram", format: "reel", formatPublie: o.format ?? "reel", medias: ["video"], parMetricool: true, publie: false, ...o });

describe("la carte : les options du format, et rien d'autre", () => {
  it("un Reel d'essai : couverture, musique, script, premier commentaire ; jamais de collaborateurs", () => {
    expect(lignes({ format: "trial_reel" })).toEqual(["couverture", "musique", "script", "commentaire", "reseau", "plus"]);
    expect(lignes({ format: "reel" })).toContain("collaborateurs");
  });
  it("une story ne garde que « Plus d'options » ; sans vidéo, pas de couverture", () => {
    expect(lignes({ format: "story" })).toEqual(["plus"]);
    expect(lignes({ medias: [] })).not.toContain("couverture");
  });
  it("un sondage LinkedIn a ses choix ; un post texte n'a ni script ni couverture", () => {
    expect(lignes({ reseau: "linkedin", format: "poll", medias: [] })).toEqual(["commentaire", "reseau", "plus"]);
    expect(lignes({ reseau: "linkedin", format: "text", medias: [] })).toEqual(["commentaire", "plus"]);
  });
  it("couverture TikTok : par Metricool seulement", () => {
    const a = { reseau: "tiktok", formatPublie: "short", medias: ["video" as const] };
    expect(aUneCouverture({ ...a, parMetricool: true })).toBe(true);
    expect(aUneCouverture({ ...a, parMetricool: false })).toBe(false);
  });
  it("la couverture est verticale sur Instagram, TikTok, et pour un Reel ou un Short ; pas pour une vidéo YouTube ou LinkedIn", () => {
    expect([["instagram", "feed_video"], ["tiktok", "short"], ["facebook", "reel"], ["youtube", "short"]].every(([r, f]) => couvertureVerticale(r, f))).toBe(true);
    expect([["youtube", "feed_video"], ["linkedin", "feed_video"]].some(([r, f]) => couvertureVerticale(r, f))).toBe(false);
  });
});

describe("la zone de dépôt suit le format", () => {
  it("Reel d'essai : une vidéo seule ; carrousel Instagram : 10 images ou vidéos ; texte : pas de zone", () => {
    expect(depotDe(regleFormat("instagram", "trial_reel"))).toEqual({ accept: "video/*", plusieurs: false, max: 1 });
    expect(depotDe(regleFormat("instagram", "carousel"))).toEqual({ accept: "image/*,video/*", plusieurs: true, max: 10 });
    expect(depotDe(regleFormat("linkedin", "text"))).toBeNull();
  });
  it("une photo déposée sur un Reel est refusée avant l'envoi, avec la raison", () => {
    expect(trierDepot([I], regleFormat("instagram", "reel"), 0)).toEqual({ gardes: [], refus: "video_seule", remplace: false });
    expect(trierDepot([V, I], regleFormat("instagram", "reel"), 0)).toEqual({ gardes: [V], refus: "video_seule", remplace: false });
  });
  it("une nouvelle vidéo remplace l'ancienne ; rien de bon déposé : l'ancienne reste", () => {
    expect(trierDepot([V], regleFormat("instagram", "reel"), 1)).toEqual({ gardes: [V], refus: null, remplace: true });
    expect(trierDepot([P], regleFormat("instagram", "reel"), 1).remplace).toBe(false);
  });
  it("un PDF n'est jamais envoyé, et la carte le dit", () => {
    expect(trierDepot([P], regleFormat("instagram", "story"), 0)).toEqual({ gardes: [], refus: "type", remplace: false });
  });
  it("un carrousel ajoute à la suite, jusqu'à sa limite", () => {
    expect(trierDepot([I, I, I], regleFormat("instagram", "carousel"), 8)).toEqual({ gardes: [I, I], refus: "trop", remplace: false });
  });
});

describe("le texte, le bouton, l'idée", () => {
  it("une story porte un texte à poser, un post texte son texte, le reste une légende", () => {
    expect(["story", "poll", "trial_reel", "carousel"].map(genreTexte)).toEqual(["story", "texte", "legende", "legende"]);
  });
  it("« Programmer » seulement si le post partira seul", () => {
    const p = { reseau: "instagram", format: "reel", parMetricool: false, compteConnecte: true, finirSurTelephone: false };
    expect(partiraSeul(p)).toBe(true);
    expect(partiraSeul({ ...p, compteConnecte: false })).toBe(false);
    expect(partiraSeul({ ...p, format: "trial_reel" })).toBe(false);
    expect(partiraSeul({ ...p, format: "trial_reel", parMetricool: true })).toBe(true);
    expect(partiraSeul({ ...p, parMetricool: true, finirSurTelephone: true })).toBe(false);
  });
  it("jamais une « idée » vide, ni celle qui répète le titre ou le texte", () => {
    const p = { consigne: null, body: "", title: "Le humanwashing", etat: "a_rediger" };
    expect(ideeAMontrer(p)).toBeNull();
    expect(ideeAMontrer({ ...p, consigne: "Le humanwashing", body: "la légende", etat: "brouillon" })).toBeNull();
    expect(ideeAMontrer({ ...p, consigne: "Raconter le retour d'un client", body: "x" })).toBe("Raconter le retour d'un client");
  });
});
