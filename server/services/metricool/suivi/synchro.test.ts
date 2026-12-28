import { describe, it, expect } from "vitest";
import { daterLignes, planifierSynchro, premierePhrase, type LigneExterne } from "./synchro";
import type { PostPlanifieMc } from "../client";

const MAINTENANT = new Date("2026-12-10T08:00:00Z");
const FIN = new Date("2026-12-24T08:00:00Z"); // J+14

function post(p: Partial<PostPlanifieMc> & { id: string; reseau: string; prevuLe: string }): PostPlanifieMc {
  return { statut: "PENDING", texte: "Un post.", media: null, format: "text", essaiNews: false, typeLinkedin: null, ...p };
}

function ligne(l: Partial<LigneExterne> & { id: number; metricoolRef: string; scheduledFor: string }): LigneExterne {
  return { texte: "Un post.", postStatus: "pending", sourceId: null, remplaceContentId: null, rapprochement: null, supprimeLe: null, ...l };
}

const SANS_NAYA = new Map<number, { supprimeLe: string | null; scheduledFor: string }>();

describe("daterLignes — une ligne externe qui a perdu sa date", () => {
  const PERDUE = { ...ligne({ id: 430, metricoolRef: "7:instagram", scheduledFor: "" }), scheduledFor: null };

  it("elle reprend celle de Metricool, et elle est remise à jour même si rien d'autre n'a changé", () => {
    const p = post({ id: "7", reseau: "instagram", prevuLe: "2026-12-12T19:00:00.000Z" });
    const lignes = daterLignes([PERDUE], [p]);
    expect(lignes).toEqual([{ ...PERDUE, scheduledFor: "2026-12-12T19:00:00.000Z", dateRetrouvee: true }]);
    const plan = planifierSynchro(lignes, [p], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.mettreAJour).toEqual([{ id: 430, post: p }]);
    expect(plan.inserer).toEqual([]);
    expect(plan.corbeille).toEqual([]);
  });

  it("absente de la lecture : rien à en dire, elle est laissée de côté", () => {
    expect(daterLignes([PERDUE], [])).toEqual([]);
  });

  it("une ligne datée ne change pas", () => {
    const l = ligne({ id: 1, metricoolRef: "1:linkedin", scheduledFor: "2026-12-11T10:00:00.000Z" });
    expect(daterLignes([l], [post({ id: "1", reseau: "linkedin", prevuLe: "2026-12-13T10:00:00.000Z" })])).toEqual([l]);
  });
});

describe("planifierSynchro — insertion et mise à jour", () => {
  it("un post nouveau est inséré, source de lui-même", () => {
    const p = post({ id: "1", reseau: "linkedin", prevuLe: "2026-12-11T10:00:00.000Z" });
    const plan = planifierSynchro([], [p], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.inserer).toEqual([{ ref: "1:linkedin", post: p, sourceRef: null }]);
    expect(plan.mettreAJour).toEqual([]);
  });

  it("un post connu dont le texte, la date ou le statut a changé est mis à jour", () => {
    const existantes = [
      ligne({ id: 10, metricoolRef: "1:linkedin", scheduledFor: "2026-12-11T10:00:00.000Z" }),
      ligne({ id: 11, metricoolRef: "2:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z" }),
      ligne({ id: 12, metricoolRef: "3:linkedin", scheduledFor: "2026-12-13T10:00:00.000Z" }),
    ];
    const texte = post({ id: "1", reseau: "linkedin", prevuLe: "2026-12-11T10:00:00.000Z", texte: "Autre texte." });
    const date = post({ id: "2", reseau: "linkedin", prevuLe: "2026-12-12T11:00:00.000Z" });
    const statut = post({ id: "3", reseau: "linkedin", prevuLe: "2026-12-13T10:00:00.000Z", statut: "ERROR" });
    const plan = planifierSynchro(existantes, [texte, date, statut], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.mettreAJour).toEqual([{ id: 10, post: texte }, { id: 11, post: date }, { id: 12, post: statut }]);
    expect(plan.inserer).toEqual([]);
  });

  it("un post connu inchangé ne donne rien (même instant écrit autrement, statut publié = posted)", () => {
    const existantes = [
      ligne({ id: 10, metricoolRef: "1:linkedin", scheduledFor: "2026-12-11T10:00:00Z" }),
      ligne({ id: 11, metricoolRef: "2:instagram", scheduledFor: "2026-12-09T10:00:00.000Z", postStatus: "posted" }),
    ];
    const lus = [
      post({ id: "1", reseau: "linkedin", prevuLe: "2026-12-11T10:00:00.000Z" }),
      post({ id: "2", reseau: "instagram", prevuLe: "2026-12-09T10:00:00.000Z", statut: "PUBLISHED" }),
    ];
    expect(planifierSynchro(existantes, lus, MAINTENANT, FIN, SANS_NAYA)).toEqual({ inserer: [], mettreAJour: [], corbeille: [], restaurer: [], revenir: [], recorbeille: [], essais: [] });
  });
});

describe("planifierSynchro — déclinaisons", () => {
  it("un même post Metricool sur deux réseaux : 1 source + 1 déclinaison", () => {
    const li = post({ id: "5", reseau: "linkedin", prevuLe: "2026-12-11T10:00:00.000Z" });
    const ig = post({ id: "5", reseau: "instagram", prevuLe: "2026-12-11T10:00:00.000Z" });
    const plan = planifierSynchro([], [li, ig], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.inserer).toEqual([
      { ref: "5:linkedin", post: li, sourceRef: null },
      { ref: "5:instagram", post: ig, sourceRef: "5:linkedin" },
    ]);
  });

  it("un nouveau réseau sur un post déjà connu se rattache à la ligne existante", () => {
    const existantes = [ligne({ id: 10, metricoolRef: "5:linkedin", scheduledFor: "2026-12-11T10:00:00.000Z" })];
    const li = post({ id: "5", reseau: "linkedin", prevuLe: "2026-12-11T10:00:00.000Z" });
    const ig = post({ id: "5", reseau: "instagram", prevuLe: "2026-12-11T10:00:00.000Z" });
    const plan = planifierSynchro(existantes, [li, ig], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.inserer).toEqual([{ ref: "5:instagram", post: ig, sourceRef: "5:linkedin" }]);
  });

  // Données réelles du 10 déc. : Metricool rend les deux versions sous deux ids distincts.
  const LI_REEL = post({ id: "460762003", reseau: "linkedin", prevuLe: "2026-12-10T10:00:00.000Z", texte: "Cette police est illisible pour les IA.\nC'est une agence qui l'a dessinée." });
  const IG_REEL = post({ id: "460762043", reseau: "instagram", prevuLe: "2026-12-10T14:00:00.000Z", texte: "Cette police est illisible pour les IA. C'est une agence qui l'a dessinée." });

  it("deux ids, deux réseaux, même première phrase à quelques heures : 1 source + 1 déclinaison (ordre de lecture indifférent)", () => {
    const plan = planifierSynchro([], [IG_REEL, LI_REEL], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.inserer).toEqual([
      { ref: "460762003:linkedin", post: LI_REEL, sourceRef: null },
      { ref: "460762043:instagram", post: IG_REEL, sourceRef: "460762003:linkedin" },
    ]);
  });

  it("la source peut être une ligne existante (la ref sera résolue en id par le planificateur)", () => {
    const existantes = [ligne({ id: 40, metricoolRef: "460762003:linkedin", scheduledFor: LI_REEL.prevuLe, texte: LI_REEL.texte })];
    const plan = planifierSynchro(existantes, [LI_REEL, IG_REEL], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.inserer).toEqual([{ ref: "460762043:instagram", post: IG_REEL, sourceRef: "460762003:linkedin" }]);
  });

  it("première phrase différente : 2 sources", () => {
    const ig = { ...IG_REEL, texte: "Une autre idée. C'est une agence…" };
    const plan = planifierSynchro([], [LI_REEL, ig], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.inserer.map(i => i.sourceRef)).toEqual([null, null]);
  });

  it("même première phrase mais 4 jours d'écart : 2 sources", () => {
    const ig = { ...IG_REEL, prevuLe: "2026-12-14T14:00:00.000Z" };
    const plan = planifierSynchro([], [LI_REEL, ig], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.inserer.map(i => i.sourceRef)).toEqual([null, null]);
  });

  it("jamais deux posts du même réseau dans une famille", () => {
    const li2 = { ...LI_REEL, id: "460762099", prevuLe: "2026-12-10T16:00:00.000Z" };
    const ig2 = { ...IG_REEL, id: "460762100", prevuLe: "2026-12-10T17:00:00.000Z" };
    const plan = planifierSynchro([], [LI_REEL, IG_REEL, li2, ig2], MAINTENANT, FIN, SANS_NAYA);
    const par = Object.fromEntries(plan.inserer.map(i => [i.ref, i.sourceRef]));
    expect(par).toEqual({
      "460762003:linkedin": null,
      "460762043:instagram": "460762003:linkedin",
      "460762099:linkedin": null,
      "460762100:instagram": "460762099:linkedin",
    });
  });

  it("premierePhrase : minuscules, espaces resserrés, coupée au premier . ! ? ou saut de ligne", () => {
    expect(premierePhrase("  Cette  police est\tillisible pour les IA.\nSuite")).toBe("cette police est illisible pour les ia");
    expect(premierePhrase("Quoi ?! Non")).toBe("quoi");
    expect(premierePhrase("Ligne un\nLigne deux.")).toBe("ligne un");
  });
});

describe("planifierSynchro — disparitions et restauration", () => {
  it("une ligne externe future absente de Metricool part à la corbeille ; une passée, non", () => {
    const existantes = [
      ligne({ id: 20, metricoolRef: "7:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z" }),
      ligne({ id: 21, metricoolRef: "8:linkedin", scheduledFor: "2026-12-09T10:00:00.000Z" }),
    ];
    const plan = planifierSynchro(existantes, [], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.corbeille).toEqual([20]);
  });

  it("une ligne déjà à la corbeille n'y repart pas ; relue mais passée, elle n'est ni mise à jour, ni revenue, ni réinsérée", () => {
    const existantes = [ligne({ id: 20, metricoolRef: "7:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z", supprimeLe: "2026-12-09T10:00:00.000Z" })];
    expect(planifierSynchro(existantes, [], MAINTENANT, FIN, SANS_NAYA).corbeille).toEqual([]);
    const passe = post({ id: "7", reseau: "linkedin", prevuLe: "2026-12-09T11:00:00.000Z", statut: "PUBLISHED" });
    const plan = planifierSynchro(existantes, [passe], MAINTENANT, FIN, SANS_NAYA);
    expect(plan.inserer).toEqual([]);
    expect(plan.mettreAJour).toEqual([]);
    expect(plan.revenir).toEqual([]);
  });

  it("la ligne disparue avait remplacé un post Naya encore à la corbeille et à venir : il est restauré", () => {
    const existantes = [ligne({ id: 20, metricoolRef: "7:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z", remplaceContentId: 99, rapprochement: "fait" })];
    const naya = new Map([[99, { supprimeLe: "2026-12-09T09:00:00.000Z", scheduledFor: "2026-12-11T10:00:00.000Z" }]]);
    const plan = planifierSynchro(existantes, [], MAINTENANT, FIN, naya);
    expect(plan.corbeille).toEqual([20]);
    expect(plan.restaurer).toEqual([99]);
  });

  it("post Naya déjà restauré (supprimeLe null), ou déjà passé : rien à restaurer", () => {
    const existantes = [
      ligne({ id: 20, metricoolRef: "7:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z", remplaceContentId: 99 }),
      ligne({ id: 21, metricoolRef: "8:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z", remplaceContentId: 98 }),
    ];
    const naya = new Map([
      [99, { supprimeLe: null, scheduledFor: "2026-12-11T10:00:00.000Z" }],
      [98, { supprimeLe: "2026-12-09T09:00:00.000Z", scheduledFor: "2026-12-09T10:00:00.000Z" }],
    ]);
    const plan = planifierSynchro(existantes, [], MAINTENANT, FIN, naya);
    expect(plan.corbeille).toEqual([20, 21]);
    expect(plan.restaurer).toEqual([]);
  });

  it("Metricool en panne (lecture refusée = null) : ni corbeille ni restauration, rien du tout", () => {
    const existantes = [ligne({ id: 20, metricoolRef: "7:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z", remplaceContentId: 99, rapprochement: "fait" })];
    const naya = new Map([[99, { supprimeLe: "2026-12-09T09:00:00.000Z", scheduledFor: "2026-12-11T10:00:00.000Z" }]]);
    expect(planifierSynchro(existantes, null, MAINTENANT, FIN, naya)).toEqual({ inserer: [], mettreAJour: [], corbeille: [], restaurer: [], revenir: [], recorbeille: [], essais: [] });
  });

  it("(Review Focus 3) ligne « fait » inchangée : aucune action sur son post Naya, même restauré à la main par Jeanne", () => {
    const existantes = [ligne({ id: 20, metricoolRef: "7:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z", remplaceContentId: 99, rapprochement: "fait" })];
    const lus = [post({ id: "7", reseau: "linkedin", prevuLe: "2026-12-12T10:00:00.000Z" })];
    for (const supprimeLe of [null, "2026-12-09T09:00:00.000Z"]) {
      const naya = new Map([[99, { supprimeLe, scheduledFor: "2026-12-11T10:00:00.000Z" }]]);
      expect(planifierSynchro(existantes, lus, MAINTENANT, FIN, naya)).toEqual({ inserer: [], mettreAJour: [], corbeille: [], restaurer: [], revenir: [], recorbeille: [], essais: [] });
    }
  });
});

describe("planifierSynchro — fenêtre de lecture et posts revenus", () => {
  it("un post déplacé au-delà de la fenêtre lue n'est pas jugé disparu : ni corbeille ni restauration", () => {
    const existantes = [ligne({ id: 20, metricoolRef: "7:linkedin", scheduledFor: "2026-12-25T08:00:00.000Z", remplaceContentId: 99, rapprochement: "fait" })];
    const naya = new Map([[99, { supprimeLe: "2026-12-09T09:00:00.000Z", scheduledFor: "2026-12-11T10:00:00.000Z" }]]);
    const plan = planifierSynchro(existantes, [], MAINTENANT, FIN, naya);
    expect(plan.corbeille).toEqual([]);
    expect(plan.restaurer).toEqual([]);
  });

  it("une ligne à la corbeille revenue dans Metricool (à venir) : revenir + recorbeille du post Naya vivant et à venir", () => {
    const existantes = [ligne({ id: 20, metricoolRef: "7:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z", supprimeLe: "2026-12-09T10:00:00.000Z", remplaceContentId: 99, rapprochement: "fait" })];
    const naya = new Map([[99, { supprimeLe: null, scheduledFor: "2026-12-11T10:00:00.000Z" }]]);
    const revenu = post({ id: "7", reseau: "linkedin", prevuLe: "2026-12-26T10:00:00.000Z" });
    const plan = planifierSynchro(existantes, [revenu], MAINTENANT, FIN, naya);
    expect(plan.revenir).toEqual([20]);
    expect(plan.recorbeille).toEqual([99]);
    expect(plan.mettreAJour).toEqual([{ id: 20, post: revenu }]);
    expect(plan.inserer).toEqual([]);
  });

  it("revenue, mais le post Naya est déjà à la corbeille ou passé : revenir seulement", () => {
    const existantes = [
      ligne({ id: 20, metricoolRef: "7:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z", supprimeLe: "2026-12-09T10:00:00.000Z", remplaceContentId: 99 }),
      ligne({ id: 21, metricoolRef: "8:linkedin", scheduledFor: "2026-12-12T10:00:00.000Z", supprimeLe: "2026-12-09T10:00:00.000Z", remplaceContentId: 98 }),
    ];
    const naya = new Map([
      [99, { supprimeLe: "2026-12-09T09:00:00.000Z", scheduledFor: "2026-12-11T10:00:00.000Z" }],
      [98, { supprimeLe: null, scheduledFor: "2026-12-09T10:00:00.000Z" }],
    ]);
    const lus = [
      post({ id: "7", reseau: "linkedin", prevuLe: "2026-12-12T10:00:00.000Z" }),
      post({ id: "8", reseau: "linkedin", prevuLe: "2026-12-12T10:00:00.000Z" }),
    ];
    const plan = planifierSynchro(existantes, lus, MAINTENANT, FIN, naya);
    expect(plan.revenir).toEqual([20, 21]);
    expect(plan.recorbeille).toEqual([]);
    expect(plan.mettreAJour).toEqual([]);
  });
});

describe("planifierSynchro — Reels d'essai de news", () => {
  it("comptés par jour de Paris, jamais insérés ni rattachés", () => {
    const essai = (id: string, prevuLe: string) => post({ id, reseau: "instagram", prevuLe, essaiNews: true, format: "reel", texte: "News #ReadingRoom." });
    const lus = [
      essai("a", "2026-12-10T07:00:00.000Z"), essai("b", "2026-12-10T12:00:00.000Z"),
      essai("c", "2026-12-10T22:30:00.000Z"), // 23 h 30 à Paris : encore le 10
      essai("d", "2026-12-10T23:30:00.000Z"), // 0 h 30 à Paris : déjà le 11
      essai("e", "2026-12-11T12:00:00.000Z"),
      post({ id: "f", reseau: "linkedin", prevuLe: "2026-12-10T08:00:00.000Z", texte: "News #ReadingRoom." }),
    ];
    const plan = planifierSynchro([], lus, MAINTENANT, FIN, SANS_NAYA);
    expect(plan.essais).toEqual([{ jour: "2026-12-10", nombre: 3 }, { jour: "2026-12-11", nombre: 2 }]);
    expect(plan.inserer).toEqual([{ ref: "f:linkedin", post: lus[5], sourceRef: null }]);
  });
});
