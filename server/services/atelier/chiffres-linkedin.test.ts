import { describe, expect, it } from "vitest";
import type { StatLinkedinMc } from "../metricool/client";
import type { PostNaya } from "./ce-qui-marche";
import { compteLinkedin, lecture, moyenneDuCompte } from "./chiffres-linkedin";

const T = new Date("2026-12-28T10:00:00Z");
const ilYa = (jours: number) => new Date(T.getTime() - jours * 86_400_000).toISOString();
const stat = (jours: number, vues: number | null, o: Partial<StatLinkedinMc> = {}): StatLinkedinMc => ({
  id: `p${jours}`, publieLe: ilYa(jours), texte: `Un texte assez long du jour ${jours}`, url: null,
  vues, personnes: null, reactions: null, commentaires: null, partages: null, ...o,
});
const naya = (id: number, jours: number, o: Partial<PostNaya> = {}): PostNaya => ({
  id, platform: "linkedin", postFormat: "text", pillar: null, essaiId: null, scheduledFor: ilYa(jours), body: `Un texte assez long du jour ${jours}`, ...o,
});
const projet = { projectId: 16, nom: "Jeanne", cle: "16:a" };

describe("moyenneDuCompte", () => {
  it("au moins 5 posts mesurés sur 30 jours : ceux-là seulement", () => {
    expect(moyenneDuCompte([stat(3, 10), stat(4, 20), stat(5, 30), stat(6, 40), stat(7, 50), stat(90, 5000)], T)).toBe(30);
  });
  it("moins de 5 : tous les posts lus (le profil : 5 posts depuis août, 153 vues)", () => {
    expect(moyenneDuCompte([stat(19, 268), stat(40, 225), stat(60, 97), stat(80, 114), stat(120, 61)], T)).toBe(153);
  });
  it("moins de 3 posts mesurés : pas de moyenne", () => {
    expect(moyenneDuCompte([stat(3, 268), stat(40, 100), stat(50, null)], T)).toBeNull();
    expect(moyenneDuCompte([], T)).toBeNull();
  });
  it("un post de moins de 48 h ne compte pas", () => {
    expect(moyenneDuCompte([stat(1, 0), stat(10, 100), stat(20, 100), stat(25, 100)], T)).toBe(100);
  });
});

describe("lecture", () => {
  it("à partir de 1,5 fois la moyenne : au-dessus ; jusqu'à la moitié : en dessous ; entre les deux : proche", () => {
    expect(lecture(stat(10, 150), 100, T)).toBe("au_dessus");
    expect(lecture(stat(10, 149), 100, T)).toBe("proche");
    expect(lecture(stat(10, 51), 100, T)).toBe("proche");
    expect(lecture(stat(10, 61), 153, T)).toBe("en_dessous");
  });
  it("sous 50 vues : jamais de verdict, même au double de la moyenne", () => {
    expect(lecture(stat(10, 4), 2, T)).toBe("trop_peu_vu");
    expect(lecture(stat(10, 49), 20, T)).toBe("trop_peu_vu");
    expect(lecture(stat(10, 50), 20, T)).toBe("au_dessus");
  });
  it("moins de 48 h : trop tôt", () => {
    expect(lecture(stat(1, 500), 100, T)).toBe("trop_tot");
  });
  it("sans vues ou sans moyenne : rien", () => {
    expect(lecture(stat(10, null), 100, T)).toBeNull();
    expect(lecture(stat(10, 300), null, T)).toBeNull();
  });
});

describe("compteLinkedin", () => {
  it("les posts des 30 derniers jours, le plus récent d'abord, titrés par leur première ligne", () => {
    const { compte } = compteLinkedin(projet, [stat(40, 100), stat(20, 80, { texte: "\n  Première ligne. \nDeuxième" }), stat(5, 90)], [], T);
    expect(compte).toMatchObject({ ...projet, statut: "ok", moyenne: 90 });
    expect(compte.posts.map((p) => p.vues)).toEqual([90, 80]);
    expect(compte.posts[1].titre).toBe("Première ligne.");
  });
  it("un chiffre que LinkedIn ne donne pour aucun post est dit une fois pour le compte", () => {
    const { compte } = compteLinkedin(projet, [stat(5, 4, { commentaires: 1 }), stat(6, 2, { commentaires: null, reactions: 0 })], [], T);
    expect(compte.nonDonnes).toEqual(["personnes", "partages"]);
    expect(compteLinkedin(projet, [], [], T).compte.nonDonnes).toEqual([]);
  });
  it("chaque post de Naya retrouve ses chiffres, même au-delà de 30 jours", () => {
    const { compte, parPost } = compteLinkedin(projet, [stat(5, 90), stat(60, 200, { personnes: 150 }), stat(70, 10)], [naya(258, 5), naya(200, 60)], T);
    expect(compte.posts[0].contentId).toBe(258);
    expect(parPost).toEqual({
      258: { vues: 90, personnes: null, moyenne: 100 },
      200: { vues: 200, personnes: 150, moyenne: 100 },
    });
  });
  it("deux posts au même début de texte, à des jours différents : chacun les siens", () => {
    const texte = "La newsletter de la semaine est sortie";
    const { parPost } = compteLinkedin(projet, [stat(5, 90, { texte }), stat(12, 40, { texte })], [naya(1, 12, { body: texte }), naya(2, 5, { body: texte })], T);
    expect(parPost[2].vues).toBe(90);
    expect(parPost[1].vues).toBe(40);
  });
  it("un post Instagram du même texte et du même jour ne prend pas les chiffres LinkedIn", () => {
    expect(compteLinkedin(projet, [stat(5, 90)], [naya(1, 5, { platform: "instagram" })], T).parPost).toEqual({});
  });
});
