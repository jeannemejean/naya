import { describe, expect, it } from "vitest";
import { lundiDeLaPiece, sujetsNonEcrits, RAISON_MAX, normaliserPiece, decalerSemaines, canauxDeCampagne, canauxADecliner, canauxRelais, candidatesDeLaSemaine, declinaisons, numeroSemainePiece, piecesInstagramDm, semaineDeCampagne, type PiecePlan } from "./pieces";

const piece = (o: Partial<PiecePlan>): PiecePlan => ({
  phase: 1, week: "Week 1", platform: "instagram", format: "Carousel", angle: "Sujet", pillar: "P", goal: "engagement", copyDirections: "Écrire.", ...o,
});

describe("pièces de la semaine", () => {
  it("semaineDeCampagne : semaine 1 = celle du début", () => {
    expect(semaineDeCampagne("2026-12-03", "2026-11-30")).toBe(1);
    expect(semaineDeCampagne("2026-12-03", "2026-12-07")).toBe(2);
    expect(semaineDeCampagne("2026-12-03", "2026-11-23")).toBe(0);
  });

  it("numeroSemainePiece : Week N et Month N", () => {
    expect(numeroSemainePiece(piece({ week: "Week 3" }))).toBe(3);
    expect(numeroSemainePiece(piece({ week: "Month 2" }))).toBe(5);
    expect(numeroSemainePiece(piece({ week: "??" }))).toBe(1);
  });

  it("candidatesDeLaSemaine : cette semaine, non matérialisées, sans message privé", () => {
    const c = { id: 7, startDate: "2026-12-03", contentPlan: [
      piece({ week: "Week 2", angle: "A" }),
      piece({ week: "Week 2", angle: "B", materialisee: "2026-12-07" }),
      piece({ week: "Week 2", angle: "DM", platform: "instagram-dm" }),
      piece({ week: "Week 3", angle: "C" }),
    ] };
    const r = candidatesDeLaSemaine(c, "2026-12-07", "prioritaire");
    expect(r.map((x) => [x.cle, x.piece.angle, x.priorite, x.ordre])).toEqual([["7|0", "A", "prioritaire", 0]]);
    expect(piecesInstagramDm(c, 2).map((x) => x.piece.angle)).toEqual(["DM"]);
  });

  it("un sujet resté sans place revient deux semaines, après ceux de la semaine ; plus vieux, non", () => {
    const c = { id: 7, startDate: "2026-12-03", contentPlan: [
      piece({ week: "Week 1", angle: "Trop vieux" }), piece({ week: "Week 2", angle: "Deux semaines" }),
      piece({ week: "Week 3", angle: "Une semaine" }), piece({ week: "Week 4", angle: "De la semaine" }), piece({ week: "Week 5", angle: "Plus tard" }),
    ] };
    const r = candidatesDeLaSemaine(c, "2026-12-21", "campagne").sort((a, b) => a.ordre - b.ordre);
    expect(r.map((x) => x.piece.angle)).toEqual(["De la semaine", "Une semaine", "Deux semaines"]);
  });

  it("sujetsNonEcrits et lundiDeLaPiece : ce qui reste du plan, à sa semaine", () => {
    const c = { contentPlan: [piece({ angle: "Écrit", materialisee: "2026-12-07" }), piece({ angle: "DM", platform: "instagram-dm" }), piece({ week: "Week 3", angle: "Reste" })] };
    expect(sujetsNonEcrits(c).map((x) => [x.index, x.piece.angle, lundiDeLaPiece("2026-12-03", x.piece)])).toEqual([[2, "Reste", "2026-12-14"]]);
  });

  it("canauxDeCampagne : channels, sinon le plan ; sans doublon ni message privé", () => {
    expect(canauxDeCampagne({ channels: [{ platform: "instagram" }, { platform: "linkedin" }, { platform: "instagram-dm" }], contentPlan: [] })).toEqual(["instagram", "linkedin"]);
    expect(canauxDeCampagne({ channels: null, contentPlan: [piece({ platform: "TikTok" }), piece({ platform: "TikTok" })] })).toEqual(["TikTok"]);
  });

  it("declinaisons : un autre canal chacun, jamais celui de la source, même matière", () => {
    const s = piece({ platform: "instagram", format: "Reel vidéo" });
    const d = declinaisons(s, ["instagram", "linkedin", "TikTok"]);
    expect(d.map((x) => x.platform)).toEqual(["linkedin", "TikTok"]);
    expect(d[0]).toMatchObject({ angle: "Sujet", pillar: "P", week: "Week 1", format: "Reel vidéo" });
    expect(d[0].copyDirections).toMatch(/Reprendre « Sujet » pour linkedin/);
    expect(declinaisons(s, ["instagram", "linkedin", "TikTok"], 1).map((x) => x.platform)).toEqual(["linkedin"]);
  });

  it("declinaisons : TikTok seulement depuis une vidéo (pas de nouveau visuel)", () => {
    expect(declinaisons(piece({ format: "Carousel" }), ["instagram", "TikTok", "linkedin"]).map((x) => x.platform)).toEqual(["linkedin"]);
  });
});

describe("decalerSemaines (Repenser en cours de campagne)", () => {
  it("Week N → Week N+décalage ; Month N converti en semaines", () => {
    const r = decalerSemaines([piece({ week: "Week 1" }), piece({ week: "Month 2" }), piece({ week: "??" })], 3);
    expect(r.map((p) => p.week)).toEqual(["Week 4", "Week 8", "Week 4"]);
    expect(decalerSemaines([piece({ week: "Week 2" })], 0)[0].week).toBe("Week 2");
  });
});

describe("realignerPlan — la date de début change, les semaines du plan suivent", () => {
  const plan = [{ week: "Week 10", angle: "a" }, { week: "Week 11", angle: "b" }, { week: "Week 20", angle: "c" }] as any[];

  it("début repoussé du 5 oct. au 7 déc. : la Week 10 (semaine du 7 déc.) devient la Week 1", async () => {
    const { realignerPlan } = await import("./pieces");
    expect(realignerPlan(plan, "2026-10-05", "2026-12-07").map((p: any) => p.week)).toEqual(["Week 1", "Week 2", "Week 11"]);
  });

  it("une pièce d'une semaine déjà passée sort du plan (sinon elle serait lue comme la Week 1)", async () => {
    const { realignerPlan } = await import("./pieces");
    const r = realignerPlan([{ week: "Week 3", angle: "passe" }, { week: "Week 12", angle: "ok" }] as any[], "2026-10-05", "2026-12-07");
    expect(r.map((p: any) => p.angle)).toEqual(["ok"]);
  });

  it("même semaine de début : plan inchangé", async () => {
    const { realignerPlan } = await import("./pieces");
    expect(realignerPlan(plan, "2026-12-07", "2026-12-09")).toBe(plan);
  });

  it("canauxDeCampagne : un canal de prospection (e-mail, message direct) ne reçoit pas de déclinaison", () => {
    const channels = [{ platform: "instagram" }, { platform: "linkedin" }, { platform: "email / message direct" }, { platform: "Newsletter" }];
    expect(canauxDeCampagne({ channels, contentPlan: [] })).toEqual(["instagram", "linkedin"]);
  });

  it("canauxADecliner : pas de déclinaison vers un canal que le plan de la semaine couvre déjà (Agence, 7 déc.)", () => {
    const c = { channels: [{ platform: "instagram" }, { platform: "linkedin" }, { platform: "email / message direct" }], contentPlan: [
      piece({ week: "Week 1", platform: "instagram", angle: "Une affirmation tranchée" }),
      piece({ week: "Week 1", platform: "linkedin", angle: "Repurposing du post Instagram Week 1" }),
      piece({ week: "Week 2", platform: "instagram", angle: "Autre" }),
    ] };
    expect(canauxADecliner(c, 1)).toEqual([]);
    expect(canauxADecliner(c, 2)).toEqual(["linkedin"]);
  });

  it("un message de prospection du plan ne prend pas de place d'original : il est hors budget, comme un DM", () => {
    const c = { id: 7, startDate: "2026-12-07", contentPlan: [
      piece({ week: "Week 1", angle: "Original" }),
      piece({ week: "Week 1", angle: "Premier contact", platform: "email / message direct" }),
    ] };
    expect(candidatesDeLaSemaine(c, "2026-12-07", "campagne").map((x) => x.piece.angle)).toEqual(["Original"]);
    expect(piecesInstagramDm(c, 1).map((x) => x.piece.angle)).toEqual(["Premier contact"]);
  });
});

describe("normaliserPiece (cerveau, lot 1)", () => {
  const base = { phase: 1, week: "Week 1", platform: "linkedin", format: "carousel", angle: "A", pillar: "P", goal: "trust", copyDirections: "C" };
  const rien = { langues: new Set<string>(), formes: [] as string[] };
  it("garde une langue permise", () => expect(normaliserPiece({ ...base, langue: "en" }, { langues: new Set(["en"]), formes: [] })?.langue).toBe("en"));
  it("retire une langue non permise (projet sans campagne anglaise)", () => expect(normaliserPiece({ ...base, langue: "en" }, rien)?.langue).toBeUndefined());
  it("ramène la raison à une ligne de 160 caractères au plus", () => {
    const r = normaliserPiece({ ...base, raison: "mot ".repeat(100) + "\nfin" }, rien)!.raison!;
    expect(r.length).toBeLessThanOrEqual(RAISON_MAX); expect(r).not.toContain("\n"); expect(r.endsWith("…")).toBe(true);
  });
  it("garde une raison courte telle quelle", () => expect(normaliserPiece({ ...base, raison: "  Vague UK  " }, rien)?.raison).toBe("Vague UK"));
  it("retire une forme inconnue", () => expect(normaliserPiece({ ...base, forme: "pub" }, { langues: new Set(), formes: ["regard", "coulisses"] })?.forme).toBeUndefined());
  it("garde une forme connue", () => expect(normaliserPiece({ ...base, forme: "regard" }, { langues: new Set(), formes: ["regard", "coulisses"] })?.forme).toBe("regard"));
  it("accepte une ancienne pièce sans les nouveaux champs", () => expect(normaliserPiece(base, rien)).toEqual(base));
  it("garde le temps du parcours et la suite ; un temps inconnu est retiré", () => {
    expect(normaliserPiece({ ...base, temps: "Reagit", suite: " Naya propose  d'écrire " }, rien)).toEqual({ ...base, temps: "reagit", suite: "Naya propose d'écrire" });
    expect(normaliserPiece({ ...base, temps: "achat", suite: "" }, rien)).toEqual(base);
  });
  it("refuse une pièce sans angle", () => expect(normaliserPiece({ ...base, angle: "" }, rien)).toBeNull());
  it("refuse ce qui n'est pas un objet", () => expect(normaliserPiece("x", rien)).toBeNull());
  it("une déclinaison garde raison, langue et forme", () => {
    const [d] = declinaisons({ ...base, raison: "R", langue: "en", forme: "regard" }, ["instagram"]);
    expect(d).toMatchObject({ raison: "R", langue: "en", forme: "regard", platform: "instagram" });
  });
  it("une déclinaison d'une ancienne pièce n'ajoute pas ces champs", () => {
    const [d] = declinaisons(base, ["instagram"]);
    expect("raison" in d).toBe(false);
  });
});

describe("réseau relais (retour du 11 déc. 2026 : rien n'était décliné vers LinkedIn)", () => {
  const channels = [
    { platform: "instagram", role: "Primary", frequency: "2 posts natifs/semaine" },
    { platform: "linkedin", role: "Secondary — amplification et prospection", frequency: "2 reformulations/semaine des posts Instagram natifs" },
    { platform: "email", role: "Tertiary — suivi des contacts" },
  ];
  const c = { id: 7, startDate: "2026-12-08", channels, contentPlan: [
    piece({ week: "Week 2", platform: "instagram", angle: "La texture comme langage" }),
    piece({ week: "Week 2", platform: "linkedin", angle: "Ce que révèle le premier choix d'image" }),
    piece({ week: "Week 2", platform: "instagram", angle: "Une image qui arrête le scroll" }),
  ] };

  it("lit le relais dans ce que la campagne dit du canal", () => {
    expect(canauxRelais(c)).toEqual(["linkedin"]);
    expect(canauxRelais({ channels: [{ platform: "tiktok", role: "Secondary — introduit en phase 2 uniquement" }] })).toEqual([]);
    expect(canauxRelais({ channels: undefined })).toEqual([]);
  });

  it("la pièce LinkedIn du plan n'est pas une source ; les deux Instagram le sont", () => {
    expect(candidatesDeLaSemaine(c, "2026-12-14", "campagne").map((x) => x.piece.angle))
      .toEqual(["La texture comme langage", "Une image qui arrête le scroll"]);
  });

  it("LinkedIn reçoit les reprises même si le plan lui donnait une pièce", () => {
    expect(canauxADecliner(c, 2)).toEqual(["linkedin"]);
    const [d] = declinaisons(c.contentPlan[0], canauxADecliner(c, 2));
    expect(d.platform).toBe("linkedin");
    expect(d.angle).toBe("La texture comme langage");
  });
});


it("une pièce du plan sans réseau n'arrête ni l'écran ni l'écriture de la semaine", () => {
  const bancale = { phase: 1, week: "Week 1", format: "Post", angle: "Sans réseau", pillar: "", goal: "", copyDirections: "" } as any;
  expect(() => sujetsNonEcrits({ contentPlan: [bancale] })).not.toThrow();
  expect(() => canauxADecliner({ contentPlan: [bancale] } as any, 1)).not.toThrow();
});
