import { describe, it, expect } from "vitest";
import { parseBrief, angleDeTouche, briefActionnable, lireBrief, appliquerEditionBrief, dateDuDeclencheur, declencheurFrais, briefPerime, deciderBrief } from "./brief";

const BON = JSON.stringify({
  declencheur: { fait: "Marc Jacobs lance Daisy Wild en mars", source: "actualite", url: "https://presse.fr/daisy", date: "2026-09-30" },
  preuveId: 4,
  raison: "Lancement en cours, et JMD a fait une série courte pour une maison comparable.",
  proposition: { type: "preuve", contenu: "Le cas Maison Lancaster" },
  angles: ["le lancement Daisy Wild", "une idée de série courte", "le cas Lancaster", "le lancement Daisy Wild"],
  langue: "fr", registre: "vous",
});

describe("parseBrief", () => {
  it("lit un brief complet", () => {
    const b = parseBrief(BON, [4, 5], 4);
    expect(b.declencheur?.fait).toContain("Daisy Wild");
    expect(b.preuveId).toBe(4);
    expect(b.registre).toBe("vous");
    expect(b.edite).toBe(false);
  });

  it("une preuve qui n'est pas validée dans ce projet est ignorée", () => {
    expect(parseBrief(BON, [5], 4).preuveId).toBeNull();
  });

  it("dédoublonne les angles et en fournit un par touche", () => {
    const b = parseBrief(BON, [4], 5);
    expect(new Set(b.angles).size).toBe(b.angles.length);
    expect(b.angles.length).toBeGreaterThanOrEqual(3);
  });

  it("un JSON illisible donne un brief sans déclencheur, donc non actionnable", () => {
    const b = parseBrief("pas du json", [], 4);
    expect(b.declencheur).toBeNull();
    expect(briefActionnable(b)).toBe(false);
  });

  it("un déclencheur vide est un déclencheur absent", () => {
    const raw = JSON.stringify({ declencheur: { fait: "  ", source: "x" }, angles: ["a"] });
    expect(parseBrief(raw, [], 3).declencheur).toBeNull();
  });

  it("registre inconnu → vous ; type de proposition inconnu → échange", () => {
    const raw = JSON.stringify({ declencheur: { fait: "x", source: "y" }, registre: "toi", proposition: { type: "cadeau", contenu: "z" } });
    const b = parseBrief(raw, [], 3);
    expect(b.registre).toBe("vous");
    expect(b.proposition.type).toBe("echange");
  });
});

describe("angleDeTouche", () => {
  it("renvoie l'angle de la touche, ou le dernier au-delà", () => {
    const b = parseBrief(BON, [4], 4);
    expect(angleDeTouche(b, 0)).toBe(b.angles[0]);
    expect(angleDeTouche(b, 40)).toBe(b.angles[b.angles.length - 1]);
  });
});

describe("briefActionnable / lireBrief", () => {
  it("un brief déjà enregistré sur la trace du chercheur d'adresse n'a pas de déclencheur", () => {
    const b = { declencheur: { fait: "Aucun e-mail trouvé par Icypeas le 11/12/2026 (recherche sur x.com).", source: "note" }, angles: [] };
    expect(briefActionnable(lireBrief(b))).toBe(false);
  });
  it("null n'est pas actionnable", () => {
    expect(briefActionnable(null)).toBe(false);
  });
  it("lit un brief stocké en jsonb ou en chaîne, et ignore le reste", () => {
    const b = parseBrief(BON, [4], 4);
    expect(lireBrief(b)?.raison).toBe(b.raison);
    expect(lireBrief(JSON.stringify(b))?.raison).toBe(b.raison);
    expect(lireBrief(42)).toBeNull();
  });
});

describe("appliquerEditionBrief", () => {
  it("applique les champs modifiables et marque le brief comme édité", () => {
    const b = parseBrief(BON, [4], 4);
    const r = appliquerEditionBrief(b, { raison: "Nouvelle raison", angles: ["un", "deux"], declencheur: { fait: "Vu au salon Cosmetic 360", source: "note" } }, [4]);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.brief.raison).toBe("Nouvelle raison");
      expect(r.brief.declencheur?.source).toBe("note");
      expect(r.brief.edite).toBe(true);
    }
  });
  it("refuse une preuve qui n'est pas validée dans le projet", () => {
    const b = parseBrief(BON, [4], 4);
    expect(appliquerEditionBrief(b, { preuveId: 99 }, [4]).ok).toBe(false);
  });
  it("crée un brief à partir de rien quand l'utilisatrice saisit un déclencheur", () => {
    const r = appliquerEditionBrief(null, { declencheur: { fait: "Recommandée par Claire", source: "note" } }, []);
    expect(r.ok && briefActionnable(r.brief)).toBe(true);
  });
});

describe("fraîcheur du déclencheur", () => {
  const AUJ = new Date("2026-11-30T10:00:00Z");
  const d = (date: string | undefined, source = "actualite") => ({ fait: "Lancement de la capsule", source, ...(date ? { date } : {}) });

  it("lit les formats de date rencontrés en production", () => {
    expect(dateDuDeclencheur("2026-10-02", AUJ)?.toISOString().slice(0, 10)).toBe("2026-10-02");
    expect(dateDuDeclencheur("18 juin 2025", AUJ)?.toISOString().slice(0, 10)).toBe("2025-06-18");
    expect(dateDuDeclencheur("22 janv. 2021", AUJ)?.toISOString().slice(0, 10)).toBe("2021-01-22");
    expect(dateDuDeclencheur("2026-06", AUJ)?.toISOString().slice(0, 7)).toBe("2026-06");
    expect(dateDuDeclencheur("consulté 2025", AUJ)?.getUTCFullYear()).toBe(2025);
    expect(dateDuDeclencheur("il y a 3 jours", AUJ)?.toISOString().slice(0, 10)).toBe("2026-11-27");
    expect(dateDuDeclencheur("2 weeks ago", AUJ)?.toISOString().slice(0, 10)).toBe("2026-11-16");
    expect(dateDuDeclencheur("bientôt", AUJ)).toBeNull();
  });

  it("une actualité de moins de 90 jours est fraîche, au-delà elle est périmée", () => {
    expect(declencheurFrais(d("2026-09-15"), AUJ)).toBe(true);
    expect(declencheurFrais(d("2026-08-15"), AUJ)).toBe(false);
  });

  it("un post compte 60 jours", () => {
    expect(declencheurFrais(d("2026-10-15", "post"), AUJ)).toBe(true);
    expect(declencheurFrais(d("2026-09-15", "post"), AUJ)).toBe(false);
  });

  it("les cas réels de novembre 2026 sont périmés : année seule passée, « juin 2025 », date inconnue", () => {
    expect(declencheurFrais(d("2025"), AUJ)).toBe(false);
    expect(declencheurFrais(d("consulté 2025"), AUJ)).toBe(false);
    expect(declencheurFrais(d("18 juin 2025"), AUJ)).toBe(false);
    expect(declencheurFrais(d(undefined, "profil"), AUJ)).toBe(false);
  });

  it("la note de l'utilisatrice reste toujours un déclencheur (fait qu'elle a vérifié)", () => {
    expect(declencheurFrais(d(undefined, "note"), AUJ)).toBe(true);
  });

  it("parseBrief écarte un déclencheur périmé : le prospect reste à compléter", () => {
    const raw = JSON.stringify({ declencheur: { fait: "Printemps 2025, moment de pression", source: "actualite", date: "2025" }, angles: ["a", "b"] });
    const b = parseBrief(raw, [], 3, AUJ);
    expect(b.declencheur).toBeNull();
    expect(briefActionnable(b)).toBe(false);
  });

  it("briefPerime : vrai pour un brief stocké dont le fait a vieilli, faux sans déclencheur", () => {
    const b = parseBrief(BON, [4], 4, new Date("2026-10-01T00:00:00Z"));
    expect(briefPerime(b, new Date("2026-10-02T00:00:00Z"))).toBe(false);
    expect(briefPerime(b, AUJ)).toBe(false); // 30 sept. → 30 nov. : 61 jours, actualité encore fraîche
    expect(briefPerime(b, new Date("2027-02-01T00:00:00Z"))).toBe(true);
    expect(briefPerime(parseBrief("{}", [], 3, AUJ), AUJ)).toBe(false);
  });
});

describe("déclencheur « notre_post » (chantier C)", () => {
  it("notre_post reste frais 30 jours", () => {
    const j = new Date("2026-12-08T12:00:00Z");
    const jour = (n: number) => new Date(j.getTime() - n * 86_400_000).toISOString().slice(0, 10);
    expect(declencheurFrais({ fait: "x", source: "notre_post", date: jour(29) }, j)).toBe(true);
    expect(declencheurFrais({ fait: "x", source: "notre_post", date: jour(31) }, j)).toBe(false);
  });
});

describe("deciderBrief : Jeanne garde ou rajoute quelqu'un", () => {
  const LE = new Date("2027-01-02T12:00:00Z");
  const sansFait = lireBrief({
    declencheur: null, preuveId: 4, raison: "Aucun événement récent et daté ne permet d'ancrer le contact.",
    proposition: { type: "idee", contenu: "Une piste pour la saison." }, registre: "vous", langue: "en", genereLe: "2026-12-01T00:00:00Z", edite: false,
    angles: ["Angle 1 (déclencheur) : impossible à activer, aucun fait récent", "La tension entre groupe et marque locale"],
  })!;
  it("la campagne tient lieu de raison : toujours valable, sans reprendre ce que l'IA disait ne pas savoir", () => {
    const b = deciderBrief(sansFait, { source: "campagne", fait: "Who's Next, samedi 16 janvier" }, { raison: "Collection à raconter", maintenant: LE });
    expect(b).toMatchObject({
      declencheur: { source: "campagne", fait: "Who's Next, samedi 16 janvier" }, raison: "Collection à raconter",
      angles: ["La tension entre groupe et marque locale"], preuveId: 4, langue: "en", edite: false, genereLe: LE.toISOString(),
    });
    expect(briefActionnable(b)).toBe(true);
    expect(briefPerime(b, new Date("2027-06-01"))).toBe(false);
  });
  it("sa raison à elle devient le fait de départ et le premier angle", () => {
    const b = deciderBrief(sansFait, { source: "note", fait: "Croisée à Première Vision" }, { maintenant: LE });
    expect(b.declencheur).toEqual({ source: "note", fait: "Croisée à Première Vision" });
    expect(b.angles[0]).toBe("Croisée à Première Vision");
    expect(b.raison).toBe("");
  });
  it("sans brief (profil jamais lu) : protégé, la lecture du profil ne l'écrasera pas", () => {
    expect(deciderBrief(null, { source: "campagne", fait: "Une idée de campagne" }, { proteger: true, maintenant: LE }))
      .toMatchObject({ edite: true, angles: ["Une idée de campagne"], registre: "vous" });
  });
});
