import { describe, expect, it } from "vitest";
import { CONTENUS_MAX, etiquette, ligneCarteContenu, verifierContenus } from "./ajout";
import { FORMATS_POST } from "../atelier/validation";
import { etatPost, genreDuPost, doitRedigerAutomatiquement } from "@shared/atelier";

// 21 déc. 2026, 9 h à Paris.
const MAINTENANT = new Date("2026-12-21T08:00:00Z");
const ok = (contenus: unknown) => {
  const v = verifierContenus(contenus, MAINTENANT);
  if ("erreur" in v) throw new Error(v.erreur);
  return v.contenus;
};
const erreur = (contenus: unknown) => {
  const v = verifierContenus(contenus, MAINTENANT);
  return "erreur" in v ? v.erreur : null;
};

describe("verifierContenus", () => {
  it("accepte tous les formats de l'atelier, chacun sur un réseau qui le publie", () => {
    const tous = ok([
      { reseau: "instagram", format: "feed_image", jour: "2026-12-22", titre: "Photo" },
      { reseau: "linkedin", format: "text", jour: "2026-12-22", titre: "Texte" },
      { reseau: "instagram", format: "carousel", jour: "2026-12-22", titre: "Carrousel" },
      { reseau: "facebook", format: "feed_video", jour: "2026-12-22", titre: "Vidéo" },
      { reseau: "instagram", format: "reel", jour: "2026-12-22", titre: "Reel" },
      { reseau: "tiktok", format: "short", jour: "2026-12-22", titre: "Short" },
      { reseau: "instagram", format: "story", jour: "2026-12-22", titre: "Story" },
      { reseau: "instagram", format: "trial_reel", jour: "2026-12-22", titre: "Reel d'essai" },
      { reseau: "linkedin", format: "document", jour: "2026-12-22", titre: "Document" },
      { reseau: "linkedin", format: "poll", jour: "2026-12-22", titre: "Sondage", options: { sondage: { question: "Ton outil ?", choix: ["Notion", "Naya"], jours: 7 } } },
      { reseau: "substack", format: "article", jour: "2026-12-22", titre: "Article" },
    ]);
    expect(tous.map((c) => c.format).sort()).toEqual([...FORMATS_POST].sort());
  });

  it("tous les réseaux de Metricool, avec leurs formats ; « x » est X", () => {
    const tous = ok([
      { reseau: "youtube", format: "feed_video", jour: "2026-12-22", titre: "Tuto", options: { titre: "Mon tuto", visibilite: "unlisted" } },
      { reseau: "tiktok", format: "carousel", jour: "2026-12-22", titre: "Photos" },
      { reseau: "bluesky", format: "text", jour: "2026-12-22", titre: "B" },
      { reseau: "threads", format: "text", jour: "2026-12-22", titre: "T" },
      { reseau: "x", format: "poll", jour: "2026-12-22", titre: "X", options: { sondage: { choix: ["Oui", "Non"], jours: 1 } } },
      { reseau: "pinterest", format: "feed_image", jour: "2026-12-22", titre: "P", options: { tableau: "Idées déco" } },
      { reseau: "gmb", format: "text", jour: "2026-12-22", titre: "G" },
    ]);
    expect(tous.map((c) => c.reseau)).toEqual(["youtube", "tiktok", "bluesky", "threads", "twitter", "pinterest", "gmb"]);
    expect(tous[0].options).toEqual({ titre: "Mon tuto", visibilite: "unlisted" });
    expect(tous[2].options).toBeNull();
  });

  it("les options du réseau : lues comme à l'atelier ; une valeur que le réseau refuse est dite tout de suite", () => {
    const yt = { reseau: "youtube", format: "short", jour: "2026-12-22", titre: "S" };
    expect(erreur([{ ...yt, options: { lien: "pas un lien" } }])).toBe("Contenu 1 : options du réseau invalides.");
    expect(erreur([{ ...yt, options: { titre: "x".repeat(101) } }])).toBe("Contenu 1 : Le titre dépasse 100 signes.");
    expect(erreur([{ reseau: "twitter", format: "poll", jour: "2026-12-22", titre: "X", options: { sondage: { choix: ["x".repeat(26), "b"], jours: 1 } } }]))
      .toBe("Contenu 1 : Sur X, un choix de sondage fait 25 signes au plus.");
    // Ce qui manque encore (le tableau Pinterest) se complète sur la carte, avant « Valider ».
    expect(erreur([{ reseau: "pinterest", format: "feed_image", jour: "2026-12-22", titre: "P" }])).toBeNull();
  });

  it("nettoie : réseau en minuscules, 10 h par défaut, heure complétée, texte et script vides à null", () => {
    expect(ok([
      { reseau: " LinkedIn ", format: "text", jour: "2026-12-22", titre: "  Bilan  ", texte: "  Mon texte  " },
      { reseau: "instagram", format: "reel", jour: "2026-12-23", heure: "9:30", titre: "Reel", texte: " ", script: "" },
    ])).toEqual([
      { reseau: "linkedin", format: "text", jour: "2026-12-22", heure: "10:00", titre: "Bilan", texte: "Mon texte", script: null, options: null },
      { reseau: "instagram", format: "reel", jour: "2026-12-23", heure: "09:30", titre: "Reel", texte: null, script: null, options: null },
    ]);
  });

  it("un article va sur Substack, même sans réseau donné", () => {
    expect(ok([{ format: "article", jour: "2026-12-22", titre: "Essai" }])[0].reseau).toBe("substack");
    expect(erreur([{ reseau: "linkedin", format: "article", jour: "2026-12-22", titre: "Essai" }]))
      .toBe("Contenu 1 : un article va sur substack.");
  });

  it("refuse un couple réseau × format que l'atelier ne sait pas publier, en donnant les formats possibles", () => {
    expect(erreur([{ reseau: "linkedin", format: "story", jour: "2026-12-22", titre: "S" }]))
      .toBe("Contenu 1 : pas de story sur linkedin. Formats possibles : text, feed_image, carousel, document, feed_video, poll.");
    expect(erreur([{ reseau: "instagram", format: "text", jour: "2026-12-22", titre: "T" }]))
      .toMatch(/^Contenu 1 : pas de text sur instagram\./);
    expect(erreur([{ reseau: "tiktok", format: "reel", jour: "2026-12-22", titre: "R" }]))
      .toBe("Contenu 1 : pas de reel sur tiktok. Formats possibles : short, carousel.");
    expect(erreur([{ reseau: "substack", format: "text", jour: "2026-12-22", titre: "T" }]))
      .toBe("Contenu 1 : pas de text sur substack. Formats possibles : article.");
  });

  it("tout ou rien : le premier contenu qui ne va pas est nommé, avec la raison", () => {
    const bon = { reseau: "instagram", format: "feed_image", jour: "2026-12-22", titre: "Bon" };
    expect(erreur([])).toBe("Aucun contenu à ajouter.");
    expect(erreur(Array(CONTENUS_MAX + 1).fill(bon))).toBe("50 contenus au plus par demande.");
    expect(erreur([bon, { ...bon, titre: " " }])).toBe("Contenu 2 : le titre est vide.");
    expect(erreur([{ ...bon, titre: "x".repeat(201) }])).toBe("Contenu 1 : le titre dépasse 200 caractères.");
    const tous = "instagram, facebook, linkedin, tiktok, youtube, bluesky, threads, twitter, pinterest, gmb ou substack";
    expect(erreur([{ ...bon, reseau: "" }])).toBe(`Contenu 1 : le réseau manque (${tous}).`);
    expect(erreur([{ ...bon, reseau: "myspace" }])).toBe(`Contenu 1 : réseau « myspace » inconnu (${tous}).`);
    expect(erreur([{ ...bon, format: "newsletter" }]))
      .toBe("Contenu 1 : format « newsletter » inconnu (feed_image, text, carousel, feed_video, reel, trial_reel, short, story, document, poll, article).");
    expect(erreur([{ ...bon, jour: "22/12/2026" }])).toBe("Contenu 1 : le jour doit être au format AAAA-MM-JJ.");
    expect(erreur([{ ...bon, heure: "10h" }])).toBe("Contenu 1 : l'heure doit être au format HH:MM.");
    expect(erreur([{ ...bon, heure: "24:00" }])).toBe("Contenu 1 : l'heure doit être au format HH:MM.");
    expect(erreur([{ ...bon, jour: "2026-12-20" }])).toBe("Contenu 1 : le 2026-12-20 à 10:00 est passé.");
    // Aujourd'hui : une heure passée est refusée, une heure à venir acceptée.
    expect(erreur([{ ...bon, jour: "2026-12-21", heure: "08:30" }])).toBe("Contenu 1 : le 2026-12-21 à 08:30 est passé.");
    expect(erreur([{ ...bon, jour: "2026-12-21", heure: "18:00" }])).toBeNull();
  });

  it("refuse un texte plus long que ce que le réseau publie (un article a plus de place)", () => {
    const li = { reseau: "linkedin", format: "text", jour: "2026-12-22", titre: "Long" };
    expect(erreur([{ ...li, texte: "x".repeat(3000) }])).toBeNull();
    expect(erreur([{ ...li, texte: "x".repeat(3001) }])).toBe("Contenu 1 : le texte dépasse 3000 caractères, la limite de linkedin.");
    expect(erreur([{ reseau: "instagram", format: "story", jour: "2026-12-22", titre: "S", texte: "x".repeat(2201) }]))
      .toBe("Contenu 1 : le texte dépasse 2200 caractères, la limite de instagram.");
    expect(erreur([{ reseau: "bluesky", format: "text", jour: "2026-12-22", titre: "B", texte: "x".repeat(301) }]))
      .toBe("Contenu 1 : le texte dépasse 300 caractères, la limite de bluesky.");
    expect(erreur([{ format: "article", jour: "2026-12-22", titre: "A", texte: "x".repeat(30000) }])).toBeNull();
    expect(erreur([{ format: "article", jour: "2026-12-22", titre: "A", texte: "x".repeat(30001) }]))
      .toBe("Contenu 1 : le texte dépasse 30000 caractères, la limite de substack.");
  });

  it("un script ne va qu'avec une vidéo", () => {
    expect(ok([{ reseau: "instagram", format: "reel", jour: "2026-12-22", titre: "R", script: "Plan 1" }])[0].script).toBe("Plan 1");
    expect(erreur([{ reseau: "linkedin", format: "text", jour: "2026-12-22", titre: "T", script: "Plan 1" }]))
      .toBe("Contenu 1 : un script ne va qu'avec une vidéo (reel, short ou feed_video).");
    expect(erreur([{ reseau: "instagram", format: "reel", jour: "2026-12-22", titre: "R", script: "x".repeat(20001) }]))
      .toBe("Contenu 1 : le script dépasse 20000 caractères.");
  });
});

describe("ligneCarteContenu", () => {
  const [carrousel, texteLinkedin, story, article] = ok([
    { reseau: "instagram", format: "carousel", jour: "2026-12-22", titre: "5 erreurs", texte: "Légende du carrousel" },
    { reseau: "linkedin", format: "text", jour: "2026-12-23", heure: "08:30", titre: "Bilan 2026", texte: "Mon bilan" },
    { reseau: "instagram", format: "story", jour: "2026-12-24", titre: "Coulisses" },
    { format: "article", jour: "2026-12-26", heure: "09:00", titre: "Essai", texte: "Corps de l'article" },
  ]);

  it("écrit la carte au jour et à l'heure de Paris, avec son texte, jamais programmée", () => {
    const l = ligneCarteContenu("u1", 12, texteLinkedin, "connecteur");
    expect(l).toMatchObject({
      userId: "u1", projectId: 12, origine: "connecteur", title: "Bilan 2026", body: "Mon bilan", script: null,
      platform: "linkedin", postFormat: "text", contentType: "post", contentStatus: "draft", autoPost: false,
    });
    expect(l.scheduledFor.toISOString()).toBe("2026-12-23T07:30:00.000Z");
    // Pas de compte forcé : c'est le projet qui le donne à la validation.
    expect(l).not.toHaveProperty("socialAccountId");
  });

  it("« à relire » s'il y a un texte, « à écrire » sinon ; Naya ne le rédige jamais seule", () => {
    const avecTexte = { ...ligneCarteContenu("u1", 12, carrousel, "agent"), campaignId: null };
    const sansTexte = { ...ligneCarteContenu("u1", 12, story, "agent"), campaignId: null };
    expect(etatPost(avecTexte)).toBe("brouillon");
    expect(etatPost(sansTexte)).toBe("a_rediger");
    expect(sansTexte.contentStatus).toBe("idea");
    expect(doitRedigerAutomatiquement(avecTexte)).toBe(false);
  });

  it("chaque format garde son genre dans l'atelier ; un article est un texte long sur Substack", () => {
    expect(genreDuPost(ligneCarteContenu("u1", 12, carrousel, "agent"))).toBe("carrousel");
    expect(genreDuPost(ligneCarteContenu("u1", 12, texteLinkedin, "agent"))).toBe("texte");
    expect(genreDuPost(ligneCarteContenu("u1", 12, story, "agent"))).toBe("story");
    const a = ligneCarteContenu("u1", 12, article, "agent");
    expect(a).toMatchObject({ platform: "substack", postFormat: "article", contentType: "article", pillar: "article" });
    expect(genreDuPost(a)).toBe("long");
  });

  it("un document LinkedIn est un carrousel PDF ; les options du réseau sont gardées sur la carte", () => {
    const [doc, yt] = ok([
      { reseau: "linkedin", format: "document", jour: "2026-12-22", titre: "Le guide", options: { titre: "Guide PDF" } },
      { reseau: "youtube", format: "short", jour: "2026-12-22", titre: "S" },
    ]);
    expect(ligneCarteContenu("u1", 12, doc, "agent")).toMatchObject({ platform: "linkedin", postFormat: "document", linkedinDocument: true, optionsReseau: { titre: "Guide PDF" } });
    expect(genreDuPost(ligneCarteContenu("u1", 12, doc, "agent"))).toBe("carrousel");
    expect(ligneCarteContenu("u1", 12, yt, "agent")).toMatchObject({ optionsReseau: null });
  });

  it("un Reel ajouté ainsi est la même carte que par l'ajout de Reels", () => {
    const [reel] = ok([{ reseau: "instagram", format: "reel", jour: "2026-12-22", titre: "R" }]);
    expect(ligneCarteContenu("u1", 12, reel, "agent")).toMatchObject({
      platform: "instagram", postFormat: "reel", contentType: "post", pillar: "reel", goal: "visibility", contentStatus: "idea", body: "",
    });
  });
});

describe("etiquette", () => {
  it("dit le format et le réseau en clair", () => {
    const [a, b, c] = ok([
      { reseau: "linkedin", format: "text", jour: "2026-12-22", titre: "T" },
      { reseau: "instagram", format: "carousel", jour: "2026-12-22", titre: "C" },
      { format: "article", jour: "2026-12-22", titre: "A" },
    ]);
    expect([etiquette(a), etiquette(b), etiquette(c)]).toEqual(["post texte LinkedIn", "carrousel Instagram", "article Substack"]);
    expect(etiquette({ format: "trial_reel", reseau: "instagram" })).toBe("Reel d'essai Instagram");
    expect(etiquette({ format: "document", reseau: "linkedin" })).toBe("document PDF LinkedIn");
    expect(etiquette({ format: "poll", reseau: "twitter" })).toBe("sondage X");
  });
});
