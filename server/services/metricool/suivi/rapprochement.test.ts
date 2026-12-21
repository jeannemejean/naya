import { describe, it, expect, vi } from "vitest";
import { candidats, juger, appliquer, titreDuPost, type PostNaya, type DepsRemplacement } from "./rapprochement";

function naya(p: Partial<PostNaya> & { id: number }): PostNaya {
  return {
    projectId: 16, platform: "linkedin", scheduledFor: "2026-12-15T09:00:00.000Z", postStatus: "pending",
    publishedAt: null, supprimeLe: null, origine: null, texte: "Un post de Naya.", compteType: null, ...p,
  };
}

// Mercredi 16 déc. 2026, 10 h Paris.
const EXTERNE = { projectId: 16, reseau: "linkedin", prevuLe: "2026-12-16T09:00:00.000Z", typeLinkedin: null } as const;
const ids = (ps: PostNaya[]) => ps.map(p => p.id);

describe("candidats", () => {
  it("jamais un post déjà envoyé par Naya à Metricool : il y est, un post écrit à côté ne le remplace pas", () => {
    expect(ids(candidats(EXTERNE, [naya({ id: 1 }), naya({ id: 2, envoyeParNaya: true } as any)]))).toEqual([1]);
  });

  it("garde le même projet, le même réseau, à 48 h au plus", () => {
    const posts = [
      naya({ id: 1 }),                                              // 24 h avant
      naya({ id: 2, scheduledFor: "2026-12-18T09:00:00.000Z" }),    // 48 h après : gardé
      naya({ id: 3, scheduledFor: "2026-12-18T09:00:01.000Z" }),    // un peu plus de 48 h
      naya({ id: 4, scheduledFor: "2026-12-14T08:59:59.000Z" }),    // un peu plus de 48 h avant
      naya({ id: 5, projectId: 15 }),                               // autre projet
      naya({ id: 6, projectId: null }),                             // sans projet
      naya({ id: 7, platform: "instagram" }),                       // autre réseau
    ];
    expect(ids(candidats(EXTERNE, posts))).toEqual([1, 2]);
  });

  it("exclut les posts publiés, en cours de publication, à la corbeille et les posts Metricool", () => {
    const posts = [
      naya({ id: 1 }),
      naya({ id: 2, postStatus: "posted" }),
      naya({ id: 3, publishedAt: "2026-12-15T09:00:00.000Z" }),
      naya({ id: 4, postStatus: "posting" }),
      naya({ id: 5, postStatus: "processing" }),
      naya({ id: 6, postStatus: "uploading" }),
      naya({ id: 7, supprimeLe: "2026-12-10T08:00:00.000Z" }),
      naya({ id: 8, origine: "metricool" }),
      naya({ id: 9, postStatus: null }),
    ];
    expect(ids(candidats(EXTERNE, posts))).toEqual([1, 9]);
  });

  it("LinkedIn : une page d'entreprise ne remplace pas un post de profil perso (et inversement)", () => {
    const posts = [
      naya({ id: 1, compteType: "organisation" }),
      naya({ id: 2, compteType: "personne" }),
      naya({ id: 3, compteType: null }),
    ];
    expect(ids(candidats({ ...EXTERNE, typeLinkedin: "organisation" }, posts))).toEqual([1, 3]);
    expect(ids(candidats({ ...EXTERNE, typeLinkedin: "personne" }, posts))).toEqual([2, 3]);
    // Type du post externe inconnu : on n'exclut pas sur le compte.
    expect(ids(candidats(EXTERNE, posts))).toEqual([1, 2, 3]);
  });

  it("le réseau se compare sans tenir compte de la casse", () => {
    expect(ids(candidats(EXTERNE, [naya({ id: 1, platform: "LinkedIn" })]))).toEqual([1]);
  });
});

describe("juger", () => {
  const cands = [naya({ id: 12, texte: "Pourquoi les marques parlent toutes pareil." }), naya({ id: 13, texte: "Trois erreurs de brief." })];

  it("0 candidat → aucun, sans appel IA", async () => {
    const ia = vi.fn();
    expect(await juger({ texte: "x" }, [], ia)).toEqual({ aucun: true });
    expect(ia).not.toHaveBeenCalled();
  });

  it("un candidat clair et sûr → remplace", async () => {
    const ia = vi.fn().mockResolvedValue('{"remplace": 12, "confiance": 0.9}');
    expect(await juger({ texte: "Les marques parlent toutes pareil." }, cands, ia)).toEqual({ remplace: 12 });
    expect(ia).toHaveBeenCalledTimes(1);
  });

  it("le JSON entouré de texte est lu quand même", async () => {
    const ia = vi.fn().mockResolvedValue('Voici :\n```json\n{"remplace": 13, "confiance": 0.8}\n```');
    expect(await juger({ texte: "x" }, cands, ia)).toEqual({ remplace: 13 });
  });

  it("confiance sous 0,7 → à confirmer avec ce candidat", async () => {
    const ia = vi.fn().mockResolvedValue('{"remplace": 12, "confiance": 0.5}');
    expect(await juger({ texte: "x" }, cands, ia)).toEqual({ aConfirmer: [12] });
  });

  it("plusieurs ids → à confirmer avec ces candidats", async () => {
    const ia = vi.fn().mockResolvedValue('{"remplace": [12, 13], "confiance": 0.9}');
    expect(await juger({ texte: "x" }, cands, ia)).toEqual({ aConfirmer: [12, 13] });
  });

  it("aucun remplacé, avec assurance → aucun ; dans le doute → à confirmer", async () => {
    expect(await juger({ texte: "x" }, cands, vi.fn().mockResolvedValue('{"remplace": null, "confiance": 0.95}'))).toEqual({ aucun: true });
    expect(await juger({ texte: "x" }, cands, vi.fn().mockResolvedValue('{"remplace": null, "confiance": 0.4}'))).toEqual({ aConfirmer: [12, 13] });
  });

  it("réponse illisible, id inconnu ou IA en panne → à confirmer avec tous les candidats, jamais de remplacement", async () => {
    for (const reponse of ["je ne sais pas", '{"remplace": 12, "confiance": ', '{"remplace": 99, "confiance": 0.99}', '{"remplace": "12", "confiance": "haute"}', "[12]", ""]) {
      expect(await juger({ texte: "x" }, cands, vi.fn().mockResolvedValue(reponse))).toEqual({ aConfirmer: [12, 13] });
    }
    expect(await juger({ texte: "x" }, cands, vi.fn().mockRejectedValue(new Error("529")))).toEqual({ aConfirmer: [12, 13] });
  });

  it("le prompt porte les deux textes, les ids et demande seulement le JSON sur le sujet", async () => {
    const ia = vi.fn().mockResolvedValue('{"remplace": null, "confiance": 1}');
    await juger({ texte: "Mon post à moi." }, cands, ia);
    const prompt: string = ia.mock.calls[0][0];
    expect(prompt).toContain("Mon post à moi.");
    expect(prompt).toContain("Pourquoi les marques parlent toutes pareil.");
    expect(prompt).toContain("12");
    expect(prompt).toContain("13");
    expect(prompt).toMatch(/sujet/i);
    expect(prompt).toContain('{"remplace"');
  });
});

describe("titreDuPost", () => {
  it("première ligne ou phrase, coupée vers 60 caractères", () => {
    expect(titreDuPost("Les marques parlent toutes pareil. Et c'est grave.")).toBe("Les marques parlent toutes pareil.");
    expect(titreDuPost("  Titre court\nSuite du post")).toBe("Titre court");
    const long = "Un très long début de post qui ne s'arrête jamais et continue encore et encore sans point";
    const t = titreDuPost(long);
    expect(t.length).toBeLessThanOrEqual(61);
    expect(t.endsWith("…")).toBe(true);
    expect(titreDuPost("   ")).toBe("sans titre");
  });
});

describe("appliquer", () => {
  function deps(corbeilleOk: boolean): DepsRemplacement & { corbeille: ReturnType<typeof vi.fn>; poser: ReturnType<typeof vi.fn>; message: ReturnType<typeof vi.fn> } {
    return { corbeille: vi.fn().mockResolvedValue(corbeilleOk), poser: vi.fn().mockResolvedValue(undefined), message: vi.fn().mockResolvedValue(undefined) };
  }
  // Mardi 15 déc. 2026, 10 h Paris.
  const post = naya({ id: 12, texte: "Pourquoi les marques parlent toutes pareil. La suite." });

  it("corbeille acceptée → remplacement posé et Jeanne prévenue", async () => {
    const d = deps(true);
    expect(await appliquer("u1", { id: 500, jourLibelle: "mercredi" }, post, d)).toBe(true);
    expect(d.corbeille).toHaveBeenCalledWith(12, "u1");
    // La ligne est marquée à confirmer AVANT la corbeille, puis « fait ».
    expect(d.poser.mock.calls).toEqual([[500, { rapprochement: "a_confirmer" }], [500, { remplaceContentId: 12, rapprochement: "fait" }]]);
    expect(d.poser.mock.invocationCallOrder[0]).toBeLessThan(d.corbeille.mock.invocationCallOrder[0]);
    expect(d.message).toHaveBeenCalledTimes(1);
    const [userId, texte, lien] = d.message.mock.calls[0];
    expect(userId).toBe("u1");
    expect(texte).toBe("J'ai remplacé “Pourquoi les marques parlent toutes pareil.” (mardi) par ton post de mercredi.");
    expect(lien).toBe("/atelier?semaine=2026-12-14&post=500");
  });

  it("corbeille refusée → à confirmer, pas de message de remplacement", async () => {
    const d = deps(false);
    expect(await appliquer("u1", { id: 500, jourLibelle: "mercredi" }, post, d)).toBe(false);
    expect(d.poser.mock.calls).toEqual([[500, { rapprochement: "a_confirmer" }]]);
    expect(d.message).not.toHaveBeenCalled();
  });

  it("corbeille en panne → traitée comme refusée", async () => {
    const d = deps(true);
    d.corbeille.mockRejectedValue(new Error("db"));
    expect(await appliquer("u1", { id: 500, jourLibelle: "mercredi" }, post, d)).toBe(false);
    expect(d.poser.mock.calls).toEqual([[500, { rapprochement: "a_confirmer" }]]);
    expect(d.message).not.toHaveBeenCalled();
  });

  it("marque impossible avant la corbeille → rien n'est mis à la corbeille", async () => {
    const d = deps(true);
    d.poser.mockRejectedValueOnce(new Error("db"));
    expect(await appliquer("u1", { id: 500, jourLibelle: "mercredi" }, post, d)).toBe(false);
    expect(d.corbeille).not.toHaveBeenCalled();
    expect(d.message).not.toHaveBeenCalled();
  });

  it("corbeille faite mais « fait » non noté → remplacé, la ligne reste à confirmer, pas de message", async () => {
    const d = deps(true);
    d.poser.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("db"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await appliquer("u1", { id: 500, jourLibelle: "mercredi" }, post, d)).toBe(true);
    expect(d.poser.mock.calls[0]).toEqual([500, { rapprochement: "a_confirmer" }]);
    expect(d.corbeille).toHaveBeenCalledWith(12, "u1");
    expect(d.message).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  describe("ligne déjà réservée (dejaReclame)", () => {
    const opts = { dejaReclame: true };
    it("pas de marque préalable : corbeille puis « fait », message", async () => {
      const d = deps(true);
      expect(await appliquer("u1", { id: 500, jourLibelle: "mercredi" }, post, d, opts)).toBe(true);
      expect(d.poser.mock.calls).toEqual([[500, { remplaceContentId: 12, rapprochement: "fait" }]]);
      expect(d.message).toHaveBeenCalledTimes(1);
    });
    it("corbeille refusée ou en panne → la ligne repasse à confirmer, sans message", async () => {
      const d = deps(false);
      expect(await appliquer("u1", { id: 500, jourLibelle: "mercredi" }, post, d, opts)).toBe(false);
      expect(d.poser.mock.calls).toEqual([[500, { rapprochement: "a_confirmer" }]]);
      const d2 = deps(true);
      d2.corbeille.mockRejectedValue(new Error("db"));
      expect(await appliquer("u1", { id: 500, jourLibelle: "mercredi" }, post, d2, opts)).toBe(false);
      expect(d2.poser.mock.calls).toEqual([[500, { rapprochement: "a_confirmer" }]]);
      expect(d.message).not.toHaveBeenCalled();
      expect(d2.message).not.toHaveBeenCalled();
    });
    it("corbeille faite mais « fait » non noté → la ligne garde sa réservation (jamais remise à confirmer), journalisé", async () => {
      const d = deps(true);
      d.poser.mockRejectedValueOnce(new Error("db"));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(await appliquer("u1", { id: 500, jourLibelle: "mercredi" }, post, d, opts)).toBe(true);
      expect(d.poser.mock.calls).toEqual([[500, { remplaceContentId: 12, rapprochement: "fait" }]]);
      expect(d.corbeille).toHaveBeenCalledTimes(1);
      expect(d.message).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });
  });
});
