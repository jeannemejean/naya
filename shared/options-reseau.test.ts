import { describe, expect, it } from "vitest";
import { lireOptionsReseau, problemesOptions, titreEffectif } from "./options-reseau";

describe("lireOptionsReseau", () => {
  it("garde ce qui est valable, nettoyé", () => {
    expect(lireOptionsReseau({
      titre: "  Trois outils  ", tableau: " Idées ", lien: "https://agencejmd.com/a", pourEnfants: false, visibilite: "unlisted",
      sondage: { question: " Votre outil ? ", choix: [" Notion ", "Naya", ""], jours: 7 }, partenariat: { marques: ["@marque.un", "marque_deux"] },
    })).toEqual({
      titre: "Trois outils", tableau: "Idées", lien: "https://agencejmd.com/a", pourEnfants: false, visibilite: "unlisted",
      sondage: { question: "Votre outil ?", choix: ["Notion", "Naya"], jours: 7 }, partenariat: { marques: ["marque.un", "marque_deux"] },
    });
  });

  it("efface les options avec null", () => {
    expect(lireOptionsReseau(null)).toBeNull();
    expect(lireOptionsReseau({})).toBeNull();
  });

  it("refuse ce qui n'est pas valable", () => {
    expect(lireOptionsReseau({ lien: "javascript:alert(1)" })).toBeUndefined();
    expect(lireOptionsReseau({ visibilite: "secret" })).toBeUndefined();
    expect(lireOptionsReseau({ sondage: { choix: ["a", "b", "c", "d", "e"], jours: 7 } })).toBeUndefined();
    expect(lireOptionsReseau({ sondage: { choix: ["a", "b"], jours: 2 } })).toBeUndefined();
    expect(lireOptionsReseau({ partenariat: { marques: ["a", "b", "c"] } })).toBeUndefined();
    expect(lireOptionsReseau({ titre: "x".repeat(201) })).toBeUndefined();
    expect(lireOptionsReseau("titre")).toBeUndefined();
  });
});

describe("titreEffectif", () => {
  it("prend le titre choisi, sinon celui de la carte", () => {
    expect(titreEffectif({ titre: "Mon Short" }, "Carte")).toBe("Mon Short");
    expect(titreEffectif(null, " Carte ")).toBe("Carte");
  });
});

describe("problemesOptions", () => {
  it("YouTube demande un titre de 100 signes au plus", () => {
    expect(problemesOptions({ reseau: "youtube", format: "short", options: null, titreCarte: "" })).toEqual(["titre_requis"]);
    expect(problemesOptions({ reseau: "youtube", format: "short", options: null, titreCarte: "x".repeat(101) })).toEqual(["titre_trop_long"]);
    expect(problemesOptions({ reseau: "youtube", format: "feed_video", options: null, titreCarte: "Carte" })).toEqual([]);
  });

  it("une épingle demande un tableau", () => {
    expect(problemesOptions({ reseau: "pinterest", format: "feed_image", options: null, titreCarte: "Carte" })).toEqual(["tableau_requis"]);
    expect(problemesOptions({ reseau: "pinterest", format: "feed_image", options: { tableau: "Idées" }, titreCarte: "Carte" })).toEqual([]);
  });

  it("un sondage LinkedIn demande une question et deux choix", () => {
    expect(problemesOptions({ reseau: "linkedin", format: "poll", options: null, titreCarte: "" })).toEqual(["question_requise", "choix_requis"]);
    expect(problemesOptions({ reseau: "linkedin", format: "poll", options: { sondage: { question: "Q ?", choix: ["a", "b"], jours: 14 } }, titreCarte: "" })).toEqual([]);
  });

  it("un sondage X : deux choix de 25 signes au plus, 7 jours au plus, sans question à part", () => {
    expect(problemesOptions({ reseau: "twitter", format: "poll", options: { sondage: { choix: ["a", "b"], jours: 1 } }, titreCarte: "" })).toEqual([]);
    expect(problemesOptions({ reseau: "twitter", format: "poll", options: { sondage: { choix: ["a".repeat(26), "b"], jours: 14 } }, titreCarte: "" }))
      .toEqual(["choix_trop_longs", "duree_sondage"]);
  });

  it("rien à dire sur un format sans option requise", () => {
    expect(problemesOptions({ reseau: "instagram", format: "reel", options: null, titreCarte: "" })).toEqual([]);
  });
});

describe("insertContentSchema : les options du réseau passent par la même lecture", () => {
  it("lues et nettoyées ; invalides : refusées ; absentes : rien", async () => {
    const { insertContentSchema } = await import("./schema");
    const base = { userId: "u1", title: "T", body: "B", platform: "youtube", contentType: "post", pillar: "general", goal: "visibility" };
    const ok = insertContentSchema.safeParse({ ...base, optionsReseau: { titre: "  Mon tuto  ", inconnu: 1 } });
    expect(ok.success && ok.data.optionsReseau).toEqual({ titre: "Mon tuto" });
    expect(insertContentSchema.safeParse({ ...base, optionsReseau: { lien: "javascript:alert(1)" } }).success).toBe(false);
    const sans = insertContentSchema.safeParse(base);
    expect(sans.success && sans.data.optionsReseau).toBeUndefined();
  });
});

describe("ce que la carte montre (spec § 8)", () => {
  it("le format montré : un carrousel LinkedIn en PDF est un document", async () => {
    const { formatMontre } = await import("./options-reseau");
    expect(formatMontre("linkedin", "carousel", true)).toBe("document");
    expect(formatMontre("linkedin", "carousel", false)).toBe("carousel");
    expect(formatMontre("instagram", "carousel", true)).toBe("carousel");
    expect(formatMontre("instagram", null, null)).toBeNull();
  });

  it("les champs d'options selon le réseau et le format", async () => {
    const { champsOptions } = await import("./options-reseau");
    expect(champsOptions("youtube", "short")).toEqual({ titre: true, sondage: null, pinterest: false, youtube: true, partenariat: false });
    expect(champsOptions("linkedin", "document")).toMatchObject({ titre: true, sondage: null });
    expect(champsOptions("linkedin", "poll")).toMatchObject({ titre: false, sondage: "question" });
    expect(champsOptions("x", "poll")).toMatchObject({ sondage: "choix" });
    expect(champsOptions("pinterest", "feed_image")).toMatchObject({ titre: true, pinterest: true });
    expect(champsOptions("facebook", "feed_video")).toMatchObject({ titre: true });
    expect(champsOptions("facebook", "feed_image")).toMatchObject({ titre: false });
    expect(champsOptions("instagram", "reel")).toMatchObject({ partenariat: true });
    expect(champsOptions("instagram", "story")).toMatchObject({ partenariat: false });
  });

  it("le format à poser quand celui de la carte n'existe pas sur son réseau ; sinon rien", async () => {
    const { formatAPoser } = await import("./options-reseau");
    expect(formatAPoser("tiktok", "feed_image", ["image", "image"])).toBe("carousel");
    expect(formatAPoser("youtube", "feed_image", ["video"])).toBe("short");
    expect(formatAPoser("instagram", "reel", ["video"])).toBeNull();
    // Un ancien format gardé (un Reel TikTok) n'est jamais changé seul.
    expect(formatAPoser("tiktok", "reel", ["video"])).toBeNull();
    expect(formatAPoser("snapchat", "feed_image", [])).toBeNull();
  });
});
