import { describe, it, expect } from "vitest";
import { decisionDuMotif, lireNote, normaliserDecisionNote, promptNote, supprimerPostAtelier, traiterNote, type DepsNote, type PostNote } from "./note";

const brouillon = (o: Partial<PostNote> = {}): PostNote => ({
  id: 12, title: "Les 3 erreurs de rentrée", body: "Texte", platform: "instagram", scheduledFor: "2026-10-29T09:00:00Z",
  contentStatus: "draft", consigne: "L'idée", campaignId: 3, autoPost: false, postStatus: "pending", ...o,
});

function faire(post: PostNote | undefined = brouillon(), over: Partial<DepsNote> = {}) {
  const j: string[] = [];
  const d: DepsNote & { j: string[]; refus?: any; consigne?: string } = {
    j,
    lirePost: async () => post,
    garde: async () => null,
    decider: async () => null,
    autresSujets: async () => ["Board Automne"],
    devalider: async () => { j.push("devalider"); return { statut: "brouillon" }; },
    refaire: async (_u, _id, c) => { j.push("refaire"); d.consigne = c; return { statut: "redige", body: "Nouveau texte" }; },
    refuser: async (_u, _id, o) => { j.push(o.remplacer ? "remplacer" : "supprimer"); d.refus = o; return { statut: "refuse", remplacement: o.remplacer ? { id: 99, title: "Un autre sujet" } : null }; },
    ...over,
  };
  return d;
}

describe("lireNote", () => {
  it("un motif connu, une note, ou les deux ; jamais rien", () => {
    expect(lireNote({ motif: "deja_programme" })).toEqual({ motif: "deja_programme", note: "" });
    expect(lireNote({ note: "  trop   long " })).toEqual({ motif: null, note: "trop long" });
    expect(lireNote({})).toBeNull();
    expect(lireNote({ motif: "autre" })).toBeNull();
    expect(lireNote({ note: 3 })).toBeNull();
    expect(lireNote({ note: "x".repeat(2000) })!.note).toHaveLength(1000);
  });
});

describe("décision", () => {
  it("« déjà programmé » : remplacé, rien n'est mémorisé", () => {
    const d = decisionDuMotif("deja_programme", "sur Later");
    expect(d.action).toBe("remplacer");
    expect(d.souvenir).toBe(false);
    expect(d.consigne).toContain("déjà été programmé");
    expect(d.consigne).toContain("sur Later");
  });
  it("sans avis du modèle : réécrit selon la note", () => {
    expect(normaliserDecisionNote(null, "plus court")).toEqual({ action: "reecrire", consigne: "plus court", souvenir: false });
  });
  it("une réécriture ne va jamais dans la mémoire ; une consigne vide reprend la note", () => {
    expect(normaliserDecisionNote({ action: "reecrire", consigne: "", apprendre: true }, "moins vendeur"))
      .toEqual({ action: "reecrire", consigne: "moins vendeur", souvenir: false, apprendre: true });
    expect(normaliserDecisionNote({ action: "remplacer", consigne: "Pas de promo", apprendre: true }, "n").souvenir).toBe(true);
  });
  it("le prompt donne le post, son texte et la note", () => {
    const p = promptNote(brouillon(), "déjà posté en story");
    expect(p).toContain("« Les 3 erreurs de rentrée » — instagram, prévu le 2026-10-29");
    expect(p).toContain("La note de l'utilisatrice : déjà posté en story");
  });
});

describe("traiterNote", () => {
  it("« déjà programmé » : remplacé sans appel au modèle, les sujets voisins sont évités", async () => {
    const d = faire(brouillon(), { decider: async () => { throw new Error("pas d'IA ici"); } });
    const r = await traiterNote(d, "u1", 12, { motif: "deja_programme", note: "" });
    expect(r).toEqual({ statut: "remplace", remplacement: { id: 99, title: "Un autre sujet" } });
    expect(d.refus).toMatchObject({ remplacer: true, souvenir: false });
    expect(d.refus.explication).toContain("« Board Automne »");
  });

  it("une note libre suit l'avis du modèle", async () => {
    const d = faire(brouillon(), { decider: async () => ({ action: "supprimer", consigne: "", apprendre: false }) });
    expect(await traiterNote(d, "u1", 12, { motif: null, note: "On a trop de posts cette semaine" })).toEqual({ statut: "supprime", remplacementEchoue: false });
    expect(d.j).toEqual(["supprimer"]);
  });

  it("le modèle en panne : la note sert de consigne de réécriture", async () => {
    const d = faire(brouillon(), { decider: async () => { throw new Error("529"); } });
    expect(await traiterNote(d, "u1", 12, { motif: null, note: "Plus court" })).toEqual({ statut: "reecrit", body: "Nouveau texte" });
    expect(d.consigne).toBe("Plus court");
  });

  it("un post validé redevient brouillon avant d'être réécrit", async () => {
    const d = faire(brouillon({ contentStatus: "ready", autoPost: true }), { decider: async () => ({ action: "reecrire", consigne: "Sans emoji", apprendre: false }) });
    await traiterNote(d, "u1", 12, { motif: null, note: "enlève les emojis" });
    expect(d.j).toEqual(["devalider", "refaire"]);
  });

  it("le remplaçant n'a pas pu être écrit : le post est retiré, et on le dit", async () => {
    const d = faire(brouillon(), { refuser: async () => ({ statut: "refuse", remplacement: null, raison: "generation_failed" }) });
    expect(await traiterNote(d, "u1", 12, { motif: "plus_actuel", note: "" })).toEqual({ statut: "supprime", remplacementEchoue: true });
  });

  it("publié, en cours de publication ou introuvable : rien n'est touché", async () => {
    for (const p of [brouillon({ publishedAt: new Date() }), brouillon({ postStatus: "posting" })]) {
      const d = faire(p);
      expect(await traiterNote(d, "u1", 12, { motif: "deja_programme", note: "" })).toEqual({ statut: "deja_publie" });
      expect(d.j).toEqual([]);
    }
    expect(await traiterNote(faire(brouillon(), { lirePost: async () => undefined }), "u1", 12, { motif: "deja_programme", note: "" })).toEqual({ statut: "introuvable" });
  });

  it("budget IA atteint : une note libre n'est pas lue", async () => {
    const d = faire(brouillon(), { garde: async () => ({ raison: "budget" }) });
    expect(await traiterNote(d, "u1", 12, { motif: null, note: "plus court" })).toEqual({ statut: "refus" });
    expect(d.j).toEqual([]);
  });
});

describe("supprimerPostAtelier", () => {
  it("supprime sans remplaçant et sans rien mémoriser", async () => {
    const d = faire();
    expect(await supprimerPostAtelier(d, "u1", 12)).toEqual({ statut: "supprime", remplacementEchoue: false });
    expect(d.refus).toEqual({ explication: null, remplacer: false, souvenir: false });
  });
  it("un post écrit hors de Naya (Metricool) : post_externe, rien supprimé", async () => {
    const d = faire(brouillon({ origine: "metricool", contentStatus: "ready" }));
    expect(await supprimerPostAtelier(d, "u1", 12)).toEqual({ statut: "post_externe" });
    expect(d.j).toEqual([]);
  });
  it("une note qui mène à supprimer ou remplacer un post externe : le refus remonte tel quel", async () => {
    const d = faire(brouillon({ origine: "metricool" }), { refuser: async () => ({ statut: "post_externe" }) });
    expect(await traiterNote(d, "u1", 12, { motif: "deja_programme", note: "" })).toEqual({ statut: "post_externe" });
  });
});

describe("Naya t'écoute : « Je retiens ça pour la suite ? »", () => {
  const prop = { id: 7, resume: "Retenir pour Jeanne : « Plus direct »", changements: [], expireA: "2026-12-20T00:00:00Z" };
  it("interrupteur actif, note libre durable, réécriture : la proposition revient avec le texte", async () => {
    const vus: string[] = [];
    const d = faire(brouillon(), {
      decider: async () => ({ action: "reecrire", consigne: "Plus direct", apprendre: true }),
      reglesActives: () => true,
      proposerRegle: async (_u, _p, note) => { vus.push(note); return prop; },
    });
    expect(await traiterNote(d, "u", 12, { motif: null, note: "trop scolaire, je parle plus directement" }))
      .toEqual({ statut: "reecrit", body: "Nouveau texte", propositionRegle: prop });
    expect(vus).toEqual(["trop scolaire, je parle plus directement"]);
  });
  it("interrupteur actif : un remplacement n'écrit jamais de souvenir", async () => {
    const d = faire(brouillon(), {
      decider: async () => ({ action: "remplacer", consigne: "Pas de promo", apprendre: true }),
      reglesActives: () => true,
      proposerRegle: async () => prop,
    });
    const r = await traiterNote(d, "u", 12, { motif: null, note: "jamais de promo" });
    expect(d.refus.souvenir).toBe(false);
    expect(r).toMatchObject({ statut: "remplace", propositionRegle: prop });
  });
  it("un motif prêt à cliquer ne propose rien", async () => {
    let appels = 0;
    const d = faire(brouillon(), { reglesActives: () => true, proposerRegle: async () => { appels++; return prop; } });
    const r = await traiterNote(d, "u", 12, { motif: "deja_programme", note: "" });
    expect(appels).toBe(0);
    expect(r).not.toHaveProperty("propositionRegle");
  });
  it("note ponctuelle (apprendre faux) : rien n'est proposé", async () => {
    let appels = 0;
    const d = faire(brouillon(), {
      decider: async () => ({ action: "reecrire", consigne: "Changer la date", apprendre: false }),
      reglesActives: () => true, proposerRegle: async () => { appels++; return prop; },
    });
    await traiterNote(d, "u", 12, { motif: null, note: "change la date" });
    expect(appels).toBe(0);
  });
  it("la proposition qui échoue n'empêche pas la réécriture", async () => {
    const d = faire(brouillon(), {
      decider: async () => ({ action: "reecrire", consigne: "Plus direct", apprendre: true }),
      reglesActives: () => true, proposerRegle: async () => { throw new Error("boom"); },
    });
    expect(await traiterNote(d, "u", 12, { motif: null, note: "plus direct" })).toEqual({ statut: "reecrit", body: "Nouveau texte" });
  });
  it("interrupteur coupé : comportement d'avant (souvenir du remplacement, aucune proposition)", async () => {
    let appels = 0;
    const d = faire(brouillon(), {
      decider: async () => ({ action: "remplacer", consigne: "Pas de promo", apprendre: true }),
      reglesActives: () => false, proposerRegle: async () => { appels++; return prop; },
    });
    const r = await traiterNote(d, "u", 12, { motif: null, note: "jamais de promo" });
    expect(d.refus.souvenir).toBe(true);
    expect(appels).toBe(0);
    expect(r).not.toHaveProperty("propositionRegle");
  });
});
