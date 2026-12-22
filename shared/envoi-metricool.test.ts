import { describe, expect, it } from "vitest";
import { sansEnvoiMetricool, estEnvoyeParNaya, lireIdentifications } from "./envoi-metricool";
import { copiePourDuplication } from "./gestion-posts";
import { contenuDeModele, postDepuisModele } from "./bibliotheque";

// Un post envoyé par Naya à Metricool : sa référence, son uuid et sa trace d'envoi.
const ENVOYE = {
  id: 7, userId: "u1", projectId: 15, title: "Le Reel", body: "Le texte", platform: "instagram", postFormat: "reel",
  contentType: "post", pillar: "general", goal: "visibility", contentStatus: "ready", mediaIds: [3],
  metricoolRef: "901:instagram", providerContainerId: "mc:uuid-901", postStatus: "pending",
  envoiMetricool: { blogId: "6238443", empreinte: "abc", musique: { audioId: "1", titre: "t", artiste: "a" } },
};

describe("aucune copie n'hérite de l'envoi à Metricool", () => {
  it("sansEnvoiMetricool : référence, trace et uuid « mc: » retirés ; un autre conteneur reste", () => {
    const c = sansEnvoiMetricool(ENVOYE);
    expect(c).not.toHaveProperty("metricoolRef");
    expect(c).not.toHaveProperty("envoiMetricool");
    expect(c).not.toHaveProperty("providerContainerId");
    expect(sansEnvoiMetricool({ providerContainerId: "17890" })).toEqual({ providerContainerId: "17890" });
    expect(ENVOYE.metricoolRef).toBe("901:instagram"); // l'original n'est pas touché
  });

  it("« Dupliquer » : la copie n'a ni référence, ni uuid, ni trace d'envoi", () => {
    const copie = copiePourDuplication(ENVOYE, { projectId: 15, scheduledFor: new Date("2026-12-30T09:00:00Z") });
    expect(copie.metricoolRef ?? null).toBeNull();
    expect(copie.providerContainerId ?? null).toBeNull();
    expect(copie).not.toHaveProperty("envoiMetricool");
  });

  it("la bibliothèque (modèle puis nouveau post) : rien de l'envoi ne passe", () => {
    const modele = contenuDeModele(ENVOYE);
    expect(JSON.stringify(modele)).not.toMatch(/901|uuid-901|6238443|empreinte/);
    const row = postDepuisModele({ ...modele, metricoolRef: "901:instagram", providerContainerId: "mc:uuid-901", envoiMetricool: ENVOYE.envoiMetricool } as any, "u1",
      { projectId: 15, scheduledFor: new Date("2026-12-30T09:00:00Z"), platform: "instagram" } as any)!;
    expect(row.metricoolRef ?? null).toBeNull();
    expect(row.providerContainerId ?? null).toBeNull();
    expect(row).not.toHaveProperty("envoiMetricool");
  });
});

describe("estEnvoyeParNaya", () => {
  it("une référence sans origine Metricool ; jamais un post écrit hors de Naya", () => {
    expect(estEnvoyeParNaya(ENVOYE)).toBe(true);
    expect(estEnvoyeParNaya({ metricoolRef: "5:instagram", origine: "metricool" })).toBe(false);
    expect(estEnvoyeParNaya({ metricoolRef: null })).toBe(false);
  });
});

describe("lireIdentifications", () => {
  it("noms Instagram sans @, en minuscules, sans doublon ; un nom invalide refuse tout", () => {
    expect(lireIdentifications(["@Salomon", "salomon", " agence.jmd "])).toEqual(["salomon", "agence.jmd"]);
    expect(lireIdentifications(["pas un nom!"])).toBeNull();
    expect(lireIdentifications("salomon")).toBeNull();
  });
});

describe("etatCarteMetricool (ce que la carte de l'atelier dit)", () => {
  const valide = { contentStatus: "ready", postStatus: "pending", publishedAt: null, origine: null };
  it("programmé, brouillon, en cours, en échec, pas encore envoyé ; rien hors d'un projet Metricool", async () => {
    const { etatCarteMetricool } = await import("./envoi-metricool");
    expect(etatCarteMetricool({ ...valide, metricoolRef: "901:instagram", envoiMetricool: {} }, true)).toMatchObject({ etat: "programme", message: null });
    expect(etatCarteMetricool({ ...valide, metricoolRef: "901:instagram", envoiMetricool: { brouillon: true } }, true)).toMatchObject({ etat: "brouillon" });
    expect(etatCarteMetricool({ ...valide, postStatus: "uploading", envoiMetricool: {} }, true)).toMatchObject({ etat: "envoi" });
    expect(etatCarteMetricool({ ...valide, postStatus: "failed", lastError: "Metricool n'a pas répondu.", envoiMetricool: {} }, true))
      .toMatchObject({ etat: "echec", message: "Metricool n'a pas répondu." });
    expect(etatCarteMetricool({ ...valide }, true)).toMatchObject({ etat: "a_envoyer" });
    expect(etatCarteMetricool({ ...valide, envoiMetricool: { attendClient: true } }, true)).toMatchObject({ etat: "attente_client" });
    // Trop tard pour le client : l'échec l'emporte, avec son message.
    expect(etatCarteMetricool({ ...valide, postStatus: "failed", lastError: "Le client ne l'a pas validé à temps.", envoiMetricool: { attendClient: true } }, true))
      .toMatchObject({ etat: "echec", message: "Le client ne l'a pas validé à temps." });
    expect(etatCarteMetricool({ contentStatus: "draft", postStatus: "pending" }, true)).toMatchObject({ etat: null });
    expect(etatCarteMetricool({ ...valide, metricoolRef: "901:instagram" }, false)).toBeNull();
    expect(etatCarteMetricool({ ...valide, metricoolRef: "5:instagram", origine: "metricool" }, true)).toBeNull();
  });

  it("une story passée à la main (son heure était passée) : « à la main », pas « à envoyer » ; une trace ancienne ne compte pas", async () => {
    const { etatCarteMetricool } = await import("./envoi-metricool");
    expect(etatCarteMetricool({ ...valide, envoiMetricool: { aLaMain: true } }, true)).toMatchObject({ etat: "a_la_main" });
    // Renvoyée depuis par Metricool, en attente du client, ou dévalidée : la trace ne compte plus.
    expect(etatCarteMetricool({ ...valide, metricoolRef: "901:instagram", envoiMetricool: { aLaMain: true } }, true)).toMatchObject({ etat: "programme" });
    expect(etatCarteMetricool({ ...valide, envoiMetricool: { aLaMain: true, attendClient: true } }, true)).toMatchObject({ etat: "attente_client" });
    expect(etatCarteMetricool({ contentStatus: "draft", postStatus: "pending", envoiMetricool: { aLaMain: true } }, true)).toMatchObject({ etat: null });
  });

  it("le choix de musique et les identifications suivent, même avant l'envoi (le Reel d'essai est un format)", async () => {
    const { etatCarteMetricool } = await import("./envoi-metricool");
    const musique = { audioId: "1", titre: "silly cat", artiste: "Carpe", rang: 3, jour: "2026-12-21" };
    expect(etatCarteMetricool({ contentStatus: "draft", envoiMetricool: { musique, identifications: ["salomon"] } }, true))
      .toEqual({ etat: null, message: null, musique, identifications: ["salomon"] });
    expect(etatCarteMetricool({ contentStatus: "draft" }, true)).toEqual({ etat: null, message: null, musique: undefined, identifications: [] });
  });
});

describe("lireChoixMetricool (ce que la carte peut changer)", () => {
  it("musique du top, « Sans musique », identifications ; tout le reste est refusé ou ignoré", async () => {
    const { lireChoixMetricool } = await import("./envoi-metricool");
    const m = { audioId: "1234567890", titre: " silly cat ", artiste: "Carpe, sakuracloud", rang: 3, jour: "2026-12-21" };
    expect(lireChoixMetricool({ musique: m })).toEqual({ musique: { ...m, titre: "silly cat" } });
    expect(lireChoixMetricool({ musique: null })).toEqual({ musique: null });
    // Le Reel d'essai se choisit par le format (trial_reel), plus ici.
    expect(lireChoixMetricool({ essai: true })).toEqual({});
    expect(lireChoixMetricool({ identifications: ["@Salomon"] })).toEqual({ identifications: ["salomon"] });
    expect(lireChoixMetricool({})).toEqual({});
    expect(lireChoixMetricool({ volumes: { musique: 35, video: 0 } })).toEqual({ volumes: { musique: 35, video: 0 } });
    for (const volumes of [null, {}, { musique: 35 }, { musique: 101, video: 50 }, { musique: -1, video: 50 }, { musique: 3.5, video: 50 }, { musique: "35", video: 50 }]) {
      expect(lireChoixMetricool({ volumes })).toBeNull();
    }
    expect(lireChoixMetricool({ musique: { ...m, audioId: "abc" } })).toBeNull();
    expect(lireChoixMetricool({ musique: { ...m, titre: "" } })).toBeNull();
    expect(lireChoixMetricool({ identifications: ["pas valide !"] })).toBeNull();
    expect(lireChoixMetricool(null)).toBeNull();
    // Jamais la trace d'envoi (référence, empreinte, brouillon) depuis l'écran.
    expect(lireChoixMetricool({ empreinte: "x", brouillon: false, blogId: "1", attendClient: false })).toEqual({});
  });
});

describe("les types de comptes (spec § 8)", () => {
  it("Instagram en connexion seule : ni musique ni partenariat ; TikTok personnel : pas de couverture", async () => {
    const { optionsRetirees } = await import("./envoi-metricool");
    expect(optionsRetirees("instagram", { instagram: "seul" })).toEqual(["musique", "partenariat"]);
    expect(optionsRetirees("instagram", { instagram: "relie" })).toEqual([]);
    expect(optionsRetirees("tiktok", { tiktok: "perso" })).toEqual(["couverture"]);
    expect(optionsRetirees("tiktok", { tiktok: "pro" })).toEqual([]);
    expect(optionsRetirees("linkedin", { linkedin: "profil" })).toEqual([]);
  });
  it("un type inconnu ne retire rien", async () => {
    const { optionsRetirees } = await import("./envoi-metricool");
    expect(optionsRetirees("instagram", {})).toEqual([]);
    expect(optionsRetirees("tiktok", null)).toEqual([]);
  });
});
