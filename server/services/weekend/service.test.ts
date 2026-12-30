import { describe, expect, it, vi } from "vitest";
import { PROFIL_DEFAUT, ajouterJours } from "@shared/vie-perso";
import type { Detail, Instant, Weekend } from "@shared/weekend";
import type { Occupes, TachePlacee } from "../vie-perso/placement";
import { cocherCourse, creneauAgenda, decider, geste, repondre, vue } from "./service";
import { preparer } from "./ecrire";
import type { DepsWeekend, TacheWeekend } from "./types";

const VEN = "2027-01-08", SAM = "2027-01-09", DIM = "2027-01-10", LUN = "2027-01-11";
const min = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const a = (jour: string, hhmm: string): Instant => ({ jour, min: min(hhmm) });
const GYOZA = { titre: "Gyoza maison", dureeMin: 75, pourquoi: "" };
const RECETTE = { ingredients: [{ article: "Farine", quantite: "200 g" }, { article: "Chou", quantite: "1" }], etapes: [], plans: [] };

type Tache = TacheWeekend & { decision: string; titre: string; description: string; projectId: number | null };

/** Une base en mémoire, avec les mêmes règles que deps.ts (écriture conditionnelle, détail fusionné). */
function monde(o: { quand?: Instant; detail?: Detail; occupes?: [string, string, string][]; libres?: string[]; passes?: Weekend[]; repas?: { jour: string; heure: string } } = {}) {
  let ligne: Weekend | null = null;
  let id = 0;
  const m = { quand: o.quand ?? a(VEN, "17:00"), taches: [] as Tache[], prises: o.occupes ?? [] };
  const vierge = (samedi: string): Weekend => ({ samedi, statut: "ouvert", choix: null, jour: null, heure: null, dureeMin: null, detail: {}, reponse: null, raison: null });
  if (o.detail) ligne = { ...vierge(SAM), detail: o.detail };
  const d: DepsWeekend = {
    lire: vi.fn(async () => (ligne ? structuredClone(ligne) : null)),
    passes: vi.fn(async (_u, _avant, n) => (o.passes ?? []).slice(0, n)),
    creerSiAbsent: vi.fn(async (_u, samedi) => structuredClone((ligne ??= vierge(samedi)))),
    ecrire: vi.fn(async (_u, _s, depuis, modif, si) => {
      if (!ligne || !depuis.includes(ligne.statut)) return false;
      if (si?.reponse !== undefined && si.reponse !== ligne.reponse) return false;
      if (si?.decision && si.decision !== ligne.detail.decision) return false;
      const { detail, ...reste } = modif;
      const fusion = Object.fromEntries(Object.entries({ ...ligne.detail, ...detail }).filter(([, v]) => v !== undefined));
      ligne = { ...ligne, ...reste, detail: structuredClone(fusion) };
      return true;
    }),
    taches: vi.fn(async (_u, _s, decision) => structuredClone(m.taches.filter((t) => t.decision === decision))),
    creerTaches: vi.fn(async (_u, _s, decision, ts: TachePlacee[], projectId) => {
      for (const t of ts) m.taches.push({ ...t, cle: t.cle as Tache["cle"], id: ++id, decision, projectId, completed: false, archivee: false });
      return ts.length;
    }),
    retirerTaches: vi.fn(async (_u, _s, decision, cles?: string[]) => {
      const avant = m.taches.length;
      m.taches = m.taches.filter((t) => t.decision !== decision || t.completed || (cles && !cles.includes(t.cle)));
      return avant - m.taches.length;
    }),
    cocher: vi.fn(async (_u, tid, fait) => { m.taches.find((t) => t.id === tid)!.completed = fait; }),
    basculerCourse: vi.fn(async (_u, _s, i, coche) => {
      const sans = (ligne!.detail.coches ?? []).filter((x) => x !== i);
      ligne!.detail.coches = coche ? [...sans, i].sort() : sans;
      return true;
    }),
    occupes: vi.fn(async () => {
      const occ: Occupes = new Map();
      const plages = [...m.prises, ...m.taches.filter((t) => !t.archivee).map((t) => [t.jour, t.heure, t.duree] as const)];
      for (const [jour, de, fin] of plages) {
        const start = min(de);
        occ.set(jour, [...(occ.get(jour) ?? []), { start, end: typeof fin === "number" ? start + fin : min(fin) }]);
      }
      return occ;
    }),
    coursesDeRepas: vi.fn(async () => o.repas ?? null),
    joursLibres: vi.fn(async () => o.libres ?? [SAM, DIM]),
    aPublierALaMain: vi.fn(async () => [{ jour: SAM, heure: "10:00" }]),
    profil: vi.fn(async () => PROFIL_DEFAUT),
    projetCuisine: () => 18,
    maintenant: () => m.quand,
  };
  return { ...m, m, d, lu: () => ligne!, principal: () => m.taches.find((t) => t.cle === "principal"), cles: () => m.taches.map((t) => t.cle).sort() };
}

const CUISINER = { choix: "cuisiner" as const, jour: SAM, heure: "11:00", idee: GYOZA };
const MONDE = { choix: "monde" as const, jour: SAM, heure: "15:00", qui: "Milan", quoi: "un café" };
const avecIdees = (o: Parameters<typeof monde>[0] = {}) => monde({ ...o, detail: { idees: [GYOZA], fournees: 1, ...o.detail } });
async function cuisinerDecide(o: Parameters<typeof monde>[0] = {}) {
  const x = avecIdees(o);
  expect(await decider("u", CUISINER, x.d)).toEqual({ ok: true });
  return x;
}

describe("decider : cuisiner", () => {
  it("pose le créneau et les courses, sur le projet de cuisine", async () => {
    const x = await cuisinerDecide();
    expect(x.m.taches).toEqual([
      expect.objectContaining({ cle: "principal", titre: "Gyoza maison", jour: SAM, heure: "11:00", duree: 105, projectId: 18 }),
      expect.objectContaining({ cle: "courses", titre: "Courses", jour: VEN, heure: "18:30", duree: 45, projectId: 18 }),
    ]);
    expect(x.lu()).toMatchObject({ statut: "decide", choix: "cuisiner", jour: SAM, heure: "11:00", dureeMin: 105, detail: { idee: GYOZA, creneauxPoses: true, fournees: 1 } });
  });
  it("des courses de repas déjà prévues avant : pas de second créneau", async () => {
    const x = await cuisinerDecide({ repas: { jour: SAM, heure: "09:30" } });
    expect(x.cles()).toEqual(["principal"]);
    expect(x.lu().detail.coursesAilleurs).toEqual({ jour: SAM, heure: "09:30" });
  });
  it("des courses de repas trop tard, ou déjà passées, ne comptent pas", async () => {
    const tard = await cuisinerDecide({ repas: { jour: SAM, heure: "12:00" } });
    const passees = await cuisinerDecide({ repas: { jour: VEN, heure: "10:00" } });
    for (const x of [tard, passees]) {
      expect(x.cles()).toEqual(["courses", "principal"]);
      expect(x.lu().detail.coursesAilleurs).toBeUndefined();
    }
  });
  it("les courses ne tiennent nulle part : le créneau principal seul", async () => {
    const x = await cuisinerDecide({ occupes: [[VEN, "18:00", "23:00"], [SAM, "08:00", "11:00"]] });
    expect(x.cles()).toEqual(["principal"]);
  });
  it("n'accepte qu'une idée proposée, avec la durée gardée", async () => {
    const x = avecIdees();
    expect(await decider("u", { ...CUISINER, idee: { ...GYOZA, titre: "Autre plat" } }, x.d)).toEqual({ ok: false, erreur: "invalide" });
    expect(await decider("u", { ...CUISINER, idee: undefined }, x.d)).toEqual({ ok: false, erreur: "invalide" });
    expect(await decider("u", { ...CUISINER, idee: { ...GYOZA, dureeMin: 600 } }, x.d)).toEqual({ ok: true });
    expect(x.principal()!.duree).toBe(105);
  });
  it("sans IA : un titre libre, 90 min ou 30 après « trop gros », sans courses", async () => {
    const trop: Weekend = { samedi: "2027-01-02", statut: "decide", choix: "cuisiner", jour: null, heure: null, dureeMin: null, detail: {}, reponse: "pas_fait", raison: "trop_gros" };
    for (const [passes, duree] of [[[], 90], [[trop], 30]] as const) {
      const x = monde({ detail: { idees: [], sansIa: true }, passes: [...passes] });
      expect(await decider("u", { ...CUISINER, idee: { titre: "  ", dureeMin: 5, pourquoi: "" } }, x.d)).toEqual({ ok: false, erreur: "invalide" });
      expect(await decider("u", { ...CUISINER, idee: { titre: " Crêpes ", dureeMin: 5, pourquoi: "" } }, x.d)).toEqual({ ok: true });
      expect(x.m.taches).toEqual([expect.objectContaining({ cle: "principal", titre: "Crêpes", duree })]);
    }
  });
});

describe("decider : les autres choix", () => {
  it("voir du monde : un titre neutre, aucun prénom dans la tâche", async () => {
    const x = monde();
    expect(await decider("u", MONDE, x.d)).toEqual({ ok: true });
    expect(x.m.taches).toEqual([expect.objectContaining({ titre: "Voir du monde", projectId: null, duree: 120 })]);
    expect(JSON.stringify((x.d.creerTaches as any).mock.calls)).not.toMatch(/Milan|café/);
    expect(x.lu().detail).toMatchObject({ qui: "Milan", quoi: "un café" });
  });
  it("autre : la phrase, sur une ligne et 80 caractères au plus", async () => {
    const x = monde();
    await decider("u", { choix: "autre", jour: DIM, heure: "10:00", quoi: `Trier\n${"a".repeat(100)}` }, x.d);
    expect(x.principal()).toMatchObject({ titre: `Trier ${"a".repeat(74)}`, duree: 15, jour: DIM });
    expect(await decider("u", { choix: "autre", jour: DIM, heure: "10:00", quoi: " " }, monde().d)).toEqual({ ok: false, erreur: "invalide" });
  });
  it("rien : aucune tâche, ni jour ni heure", async () => {
    const x = monde();
    expect(await decider("u", { choix: "rien", jour: SAM, heure: "10:00" }, x.d)).toEqual({ ok: true });
    expect(x.m.taches).toEqual([]);
    expect(x.lu()).toMatchObject({ statut: "decide", choix: "rien", jour: null, heure: null, dureeMin: null });
    expect(await vue("u", x.d)).toMatchObject({ carte: "rien", aPublier: [{ jour: SAM, heure: "10:00" }] });
  });
});

describe("decider : refus", () => {
  it("heure prise : propose, sans rien poser", async () => {
    const x = monde({ occupes: [[SAM, "14:30", "16:00"]] });
    expect(await decider("u", MONDE, x.d)).toEqual({ ok: false, erreur: "prise", proposition: { jour: SAM, heure: "16:00" } });
    expect(x.m.taches).toEqual([]);
    expect(x.lu()?.statut ?? "ouvert").toBe("ouvert");
  });
  it("heure passée, jour en vacances, jour passé, heure illisible", async () => {
    expect(await decider("u", { ...MONDE, heure: "09:00" }, monde({ quand: a(SAM, "11:00") }).d)).toMatchObject({ ok: false, erreur: "passee" });
    expect(await decider("u", MONDE, monde({ libres: [DIM] }).d)).toEqual({ ok: false, erreur: "invalide" });
    const rouvert = monde({ quand: a(DIM, "10:00"), detail: { rouvert: true } });
    expect((await vue("u", rouvert.d)).joursLibres).toEqual([DIM]);
    expect(await decider("u", MONDE, rouvert.d)).toEqual({ ok: false, erreur: "invalide" });
    for (const heure of ["25:00", "9h", undefined]) expect(await decider("u", { ...MONDE, heure }, monde().d)).toEqual({ ok: false, erreur: "invalide" });
  });
  it("hors de la question : trop tard", async () => {
    for (const quand of [a(VEN, "15:59"), a(SAM, "12:00"), a(LUN, "09:00")])
      expect(await decider("u", MONDE, monde({ quand }).d)).toEqual({ ok: false, erreur: "trop_tard" });
  });
  it("deux décisions ensemble : une seule réussit, un seul jeu de créneaux", async () => {
    const x = avecIdees();
    const r = await Promise.all([decider("u", CUISINER, x.d), decider("u", CUISINER, x.d)]);
    expect(r.filter((i) => i.ok)).toHaveLength(1);
    expect(r).toContainEqual({ ok: false, erreur: "trop_tard" });
    expect(x.cles()).toEqual(["courses", "principal"]);
  });
  it("création en échec, même à moitié : tout est repris", async () => {
    const x = avecIdees();
    const creer = x.d.creerTaches;
    x.d.creerTaches = async (u, s, dec, ts, p) => { await creer(u, s, dec, ts.slice(0, 1), p); throw new Error("base"); };
    await expect(decider("u", CUISINER, x.d)).rejects.toThrow("base");
    expect(x.m.taches).toEqual([]);
    expect(x.lu()).toMatchObject({ statut: "ouvert", choix: null, jour: null, detail: { idees: [GYOZA], fournees: 1 } });
    expect(x.lu().detail.idee).toBeUndefined();
  });
  it("dernière écriture en échec : tout est repris aussi", async () => {
    const x = avecIdees();
    const ecrire = x.d.ecrire;
    x.d.ecrire = async (u, s, depuis, modif, si) => { if (modif.detail?.creneauxPoses) throw new Error("base"); return ecrire(u, s, depuis, modif, si); };
    await expect(decider("u", CUISINER, x.d)).rejects.toThrow("base");
    expect(x.m.taches).toEqual([]);
    expect(x.lu().statut).toBe("ouvert");
  });
});

describe("vue : la carte suit la tâche", () => {
  it("lue pendant la pose des créneaux : le week-end n'est pas annulé", async () => {
    const x = avecIdees();
    const creer = x.d.creerTaches;
    x.d.creerTaches = async (...p) => { expect((await vue("u", x.d)).weekend!.statut).toBe("decide"); return creer(...p); };
    expect(await decider("u", CUISINER, x.d)).toEqual({ ok: true });
    expect(x.lu().statut).toBe("decide");
  });
  it("principal coché dans le Planning : « fait », enregistré, et les courses ouvertes rangées", async () => {
    const x = await cuisinerDecide();
    x.principal()!.completed = true;
    expect(await vue("u", x.d)).toMatchObject({ carte: null, courses: null, weekend: { reponse: "fait" } });
    expect(x.lu().reponse).toBe("fait");
    expect(x.cles()).toEqual(["principal"]);
  });
  it("les courses cochées seules ne changent rien", async () => {
    const x = await cuisinerDecide();
    x.m.taches.find((t) => t.cle === "courses")!.completed = true;
    expect(await vue("u", x.d)).toMatchObject({ carte: "decide", courses: { jour: VEN, heure: "18:30" }, weekend: { reponse: null } });
  });
  it("principal déplacé : le nouveau jour et la nouvelle heure", async () => {
    const x = await cuisinerDecide();
    Object.assign(x.principal()!, { jour: DIM, heure: "15:00", duree: 60 });
    x.m.quand = a(SAM, "12:00");
    expect(await vue("u", x.d)).toMatchObject({ carte: "decide", aujourdhui: SAM, weekend: { jour: DIM, heure: "15:00", dureeMin: 60 } });
  });
  it("principal supprimé ou archivé : « pas cette fois »", async () => {
    for (const oter of [(x: any) => { x.m.taches = x.m.taches.filter((t: Tache) => t.cle !== "principal"); }, (x: any) => { x.principal().archivee = true; }]) {
      const x = await cuisinerDecide();
      oter(x);
      expect(await vue("u", x.d)).toMatchObject({ carte: null, weekend: { statut: "pas_cette_fois" } });
      expect(x.lu().statut).toBe("pas_cette_fois");
      expect(x.cles()).not.toContain("courses");
    }
  });
  it("les acquis des week-ends passés, et le projet de cuisine", async () => {
    const passe = (o: Partial<Weekend>): Weekend => ({ samedi: "2027-01-02", statut: "decide", choix: "bouger", jour: null, heure: null, dureeMin: null, detail: {}, reponse: "fait", raison: null, ...o });
    const x = monde({ passes: [passe({ detail: { quoi: "Piscine" } }), passe({ detail: { quoi: "Vélo" } }), passe({ detail: { quoi: "Piscine" } }), passe({ choix: "monde", detail: { quoi: "Resto" } })] });
    expect(await vue("u", x.d)).toMatchObject({ carte: "question", weekend: null, derniersBouger: ["Piscine", "Vélo"], rappel: { titre: "Piscine", reponse: "fait" }, flemmeDabord: false, projetCuisine: 18, aPublier: [] });
    expect(x.d.passes).toHaveBeenCalledWith("u", SAM, 8);
    const rate = passe({ choix: "cuisiner", reponse: "pas_fait" });
    expect((await vue("u", monde({ passes: [rate, rate] }).d)).flemmeDabord).toBe(true);
  });
});

describe("geste : changer", () => {
  it("retire les créneaux, efface l'ancien choix, garde les idées et rouvre jusqu'au dimanche", async () => {
    const x = await cuisinerDecide();
    Object.assign(x.lu().detail, { message: "Coucou", messagePour: `${SAM} 11:00`, recette: RECETTE, preparation: "prete", prepareeDepuis: "x", coches: [0], flemme: true });
    x.m.quand = a(SAM, "13:00");
    expect(await geste("u", "changer", x.d)).toEqual({ ok: true });
    expect(x.m.taches).toEqual([]);
    expect(x.lu()).toMatchObject({ statut: "ouvert", choix: null, jour: null, heure: null, dureeMin: null });
    expect(x.lu().detail).toEqual({ idees: [GYOZA], fournees: 1, rouvert: true });
    expect((await vue("u", x.d)).carte).toBe("question");
    expect(await decider("u", { ...MONDE, jour: DIM }, x.d)).toEqual({ ok: true });
  });
  it("refusé si le principal est coché, ou quand la question ne peut plus se montrer", async () => {
    const x = await cuisinerDecide();
    x.principal()!.completed = true;
    expect(await geste("u", "changer", x.d)).toEqual({ ok: false, erreur: "trop_tard" });
    const y = await cuisinerDecide();
    y.m.quand = a(DIM, "18:00");
    expect(await geste("u", "changer", y.d)).toEqual({ ok: false, erreur: "trop_tard" });
    expect(y.cles()).toEqual(["courses", "principal"]);
    expect(await geste("u", "changer", monde().d)).toEqual({ ok: false, erreur: "introuvable" });
  });
  it("aussi après « pas cette fois », quand la place est prise", async () => {
    const x = await cuisinerDecide();
    await geste("u", "pas_cette_fois", x.d);
    expect(await geste("u", "changer", x.d)).toEqual({ ok: true });
    expect((await vue("u", x.d)).carte).toBe("question");
  });
  it("retrait en échec : le choix reste", async () => {
    const x = await cuisinerDecide();
    const avant = structuredClone(x.lu());
    x.d.retirerTaches = async () => { throw new Error("base"); };
    await expect(geste("u", "changer", x.d)).rejects.toThrow("base");
    expect(x.lu()).toEqual(avant);
  });
});

describe("geste : refuser, et annuler", () => {
  it("pas maintenant, sans ligne au départ ; annuler rouvre la question", async () => {
    const x = monde();
    expect(await geste("u", "annuler", x.d)).toEqual({ ok: false, erreur: "introuvable" });
    expect(await geste("u", "pas_maintenant", x.d)).toEqual({ ok: true });
    expect((await vue("u", x.d)).carte).toBeNull();
    expect(await geste("u", "annuler", x.d)).toEqual({ ok: true });
    expect((await vue("u", x.d)).carte).toBe("question");
    expect(await geste("u", "annuler", x.d)).toEqual({ ok: false, erreur: "invalide" });
  });
  it("pas cette fois retire tout ; annuler repose les créneaux, là où elle les avait mis", async () => {
    const x = await cuisinerDecide();
    Object.assign(x.principal()!, { jour: DIM, heure: "15:00" });
    expect(await geste("u", "pas_cette_fois", x.d)).toEqual({ ok: true });
    expect(x.m.taches).toEqual([]);
    expect(await geste("u", "annuler", x.d)).toEqual({ ok: true });
    expect(x.principal()).toMatchObject({ titre: "Gyoza maison", jour: DIM, heure: "15:00", duree: 105, projectId: 18 });
    expect(x.cles()).toEqual(["courses", "principal"]);
    expect(x.lu()).toMatchObject({ statut: "decide", detail: { creneauxPoses: true } });
    expect((await vue("u", x.d)).carte).toBe("decide");
  });
  it("annuler quand la place est prise, ou l'heure passée : rien ne change", async () => {
    const x = await cuisinerDecide();
    await geste("u", "pas_cette_fois", x.d);
    x.m.prises.push([SAM, "11:30", "12:00"]);
    expect(await geste("u", "annuler", x.d)).toEqual({ ok: false, erreur: "prise", proposition: { jour: SAM, heure: "12:00" } });
    x.m.quand = a(SAM, "19:00");
    expect(await geste("u", "annuler", x.d)).toEqual({ ok: false, erreur: "passee", proposition: null });
    expect(x.lu().statut).toBe("pas_cette_fois");
    expect(x.m.taches).toEqual([]);
  });
  it("annuler en échec : reste « pas cette fois », sans créneau", async () => {
    const x = await cuisinerDecide();
    await geste("u", "pas_cette_fois", x.d);
    x.d.creerTaches = async () => { throw new Error("base"); };
    await expect(geste("u", "annuler", x.d)).rejects.toThrow("base");
    expect(x.lu()).toMatchObject({ statut: "pas_cette_fois", jour: SAM, heure: "11:00", choix: "cuisiner" });
  });
  it("supprimé dans le Planning puis annulé : le créneau revient", async () => {
    const x = await cuisinerDecide();
    x.principal()!.archivee = true;
    await vue("u", x.d);
    expect(await geste("u", "annuler", x.d)).toEqual({ ok: true });
    // L'ancienne reste archivée, comme elle l'a laissée : la carte suit la nouvelle.
    expect(x.m.taches.filter((t) => t.cle === "principal" && !t.archivee)).toHaveLength(1);
    expect((await vue("u", x.d)).carte).toBe("decide");
  });
  it("pas cette fois : refusé avant tout choix, une fois fait, et sans objet pour « rien »", async () => {
    expect(await geste("u", "pas_cette_fois", avecIdees().d)).toEqual({ ok: false, erreur: "trop_tard" });
    const x = await cuisinerDecide();
    x.principal()!.completed = true;
    expect(await geste("u", "pas_cette_fois", x.d)).toEqual({ ok: false, erreur: "trop_tard" });
    const y = monde();
    await decider("u", { choix: "rien" }, y.d);
    expect(await geste("u", "pas_cette_fois", y.d)).toEqual({ ok: false, erreur: "invalide" });
  });
  it("version flemme : pour cuisiner seulement, et s'annule", async () => {
    const x = await cuisinerDecide();
    expect(await geste("u", "flemme", x.d)).toEqual({ ok: true });
    expect(x.lu().detail.flemme).toBe(true);
    expect(await geste("u", "annuler", x.d)).toEqual({ ok: true });
    expect(x.lu().detail.flemme).toBeUndefined();
    const y = monde();
    await decider("u", MONDE, y.d);
    expect(await geste("u", "flemme", y.d)).toEqual({ ok: false, erreur: "invalide" });
  });
});

describe("repondre", () => {
  it("fait ou version flemme : coche le principal et range les courses ouvertes ; annuler décoche", async () => {
    for (const r of ["fait", "flemme"] as const) {
      const x = await cuisinerDecide();
      await geste("u", "flemme", x.d);
      x.m.quand = a(SAM, "08:00");
      expect(await repondre("u", r, null, x.d)).toEqual({ ok: true });
      expect(x.lu().reponse).toBe(r);
      expect(x.m.taches).toEqual([expect.objectContaining({ cle: "principal", completed: true })]);
      // La réponse d'abord : la version flemme choisie avant reste.
      expect(await geste("u", "annuler", x.d)).toEqual({ ok: true });
      expect(x.lu()).toMatchObject({ reponse: null, detail: { flemme: true } });
      expect(x.principal()!.completed).toBe(false);
    }
  });
  it("pas fait : rien n'est coché, la raison peut suivre, et s'annule", async () => {
    const x = await cuisinerDecide();
    x.m.quand = a(DIM, "18:30");
    expect(await repondre("u", "pas_fait", null, x.d)).toEqual({ ok: true });
    expect(await repondre("u", "pas_fait", "trop_gros", x.d)).toEqual({ ok: true });
    expect(x.lu()).toMatchObject({ reponse: "pas_fait", raison: "trop_gros" });
    expect(x.d.cocher).not.toHaveBeenCalled();
    expect(await geste("u", "annuler", x.d)).toEqual({ ok: true });
    expect(x.lu()).toMatchObject({ reponse: null, raison: null });
  });
  it("du début du jour au lundi 19 h 59", async () => {
    const x = await cuisinerDecide();
    expect(await repondre("u", "fait", null, x.d)).toEqual({ ok: false, erreur: "trop_tard" });
    x.m.quand = a(LUN, "20:00");
    expect(await repondre("u", "fait", null, x.d)).toEqual({ ok: false, erreur: "trop_tard" });
    x.m.quand = a(LUN, "19:59");
    expect(await repondre("u", "fait", null, x.d)).toEqual({ ok: true });
  });
  it("refus : flemme hors cuisine, raison sans « pas fait », rien à répondre", async () => {
    const x = monde();
    expect(await repondre("u", "fait", null, x.d)).toEqual({ ok: false, erreur: "introuvable" });
    await decider("u", MONDE, x.d);
    x.m.quand = a(SAM, "18:00");
    expect(await repondre("u", "flemme", null, x.d)).toEqual({ ok: false, erreur: "invalide" });
    expect(await repondre("u", "fait", "pas_envie", x.d)).toEqual({ ok: false, erreur: "invalide" });
    const y = monde();
    await decider("u", { choix: "rien" }, y.d);
    expect(await repondre("u", "fait", null, y.d)).toEqual({ ok: false, erreur: "invalide" });
  });
  it("coche en échec : la réponse est reprise", async () => {
    const x = await cuisinerDecide();
    x.m.quand = a(SAM, "18:00");
    x.d.cocher = async () => { throw new Error("base"); };
    await expect(repondre("u", "fait", null, x.d)).rejects.toThrow("base");
    expect(x.lu().reponse).toBeNull();
  });
  it("rangement des courses en échec : le principal n'est pas coché, rien n'est noté", async () => {
    const x = await cuisinerDecide();
    x.m.quand = a(SAM, "08:00");
    x.d.retirerTaches = async () => { throw new Error("base"); };
    await expect(repondre("u", "flemme", null, x.d)).rejects.toThrow("base");
    expect((await vue("u", x.d)).weekend).toMatchObject({ reponse: null });
  });
  it("la semaine suivante est un autre week-end", async () => {
    const x = monde({ quand: a(ajouterJours(LUN, 1), "09:00") });
    await vue("u", x.d);
    expect(x.d.lire).toHaveBeenCalledWith("u", "2027-01-16");
  });
});

describe("décocher dans le Planning : la carte revient", () => {
  /** La réponse est notée, et la coche confirmée : décocher la défait. */
  const decoche = async (x: Awaited<ReturnType<typeof cuisinerDecide>>) => { x.principal()!.completed = false; return vue("u", x.d); };
  it("coché puis décoché : la réponse s'efface, une nouvelle coche compte encore", async () => {
    const x = await cuisinerDecide();
    x.principal()!.completed = true;
    expect((await vue("u", x.d)).carte).toBeNull();
    expect(await decoche(x)).toMatchObject({ carte: "decide", weekend: { reponse: null } });
    expect(x.lu()).toMatchObject({ reponse: null, raison: null });
    expect(x.lu().detail.cocheVue).toBeUndefined();
    x.principal()!.completed = true;
    expect(await vue("u", x.d)).toMatchObject({ carte: null, weekend: { reponse: "fait" } });
  });
  it("répondu dans la carte, puis décoché : pareil, pour « fait » et la version flemme", async () => {
    for (const r of ["fait", "flemme"] as const) {
      const x = await cuisinerDecide();
      x.m.quand = a(SAM, "12:00");
      await repondre("u", r, null, x.d);
      expect((await vue("u", x.d)).weekend!.reponse).toBe(r);
      expect(await decoche(x)).toMatchObject({ carte: "jour", weekend: { reponse: null } });
    }
  });
  it("lue pendant qu'une réponse s'écrit, avant la coche : la réponse reste", async () => {
    const x = await cuisinerDecide();
    x.m.quand = a(SAM, "12:00");
    const cocher = x.d.cocher;
    x.d.cocher = async (...p) => { expect((await vue("u", x.d)).weekend!.reponse).toBe("fait"); return cocher(...p); };
    expect(await repondre("u", "fait", null, x.d)).toEqual({ ok: true });
    expect(x.lu()).toMatchObject({ reponse: "fait", detail: { cocheVue: true } });
  });
  it("la coche confirmée ne s'écrit pas : la réponse reste quand même", async () => {
    const x = await cuisinerDecide();
    x.m.quand = a(SAM, "12:00");
    const ecrire = x.d.ecrire;
    x.d.ecrire = async (u, s, depuis, modif, si) => { if (modif.detail?.cocheVue) throw new Error("base"); return ecrire(u, s, depuis, modif, si); };
    expect(await repondre("u", "fait", null, x.d)).toEqual({ ok: true });
    expect(x.lu().reponse).toBe("fait");
    expect(x.principal()!.completed).toBe(true);
  });
  it("annuler efface aussi la marque, même si une lecture passe entre décocher et écrire", async () => {
    for (const lectureEntre of [false, true]) {
      const x = await cuisinerDecide();
      x.m.quand = a(SAM, "12:00");
      await repondre("u", "fait", null, x.d);
      const cocher = x.d.cocher;
      if (lectureEntre) x.d.cocher = async (...p) => { await cocher(...p); await vue("u", x.d); };
      expect(await geste("u", "annuler", x.d, "reponse")).toEqual({ ok: true });
      expect(x.lu().reponse).toBeNull();
      expect(x.lu().detail.cocheVue).toBeUndefined();
      expect((await vue("u", x.d)).carte).toBe("jour");
    }
  });
  it("supprimé ou archivé après « fait », ou « pas fait » : rien ne change", async () => {
    const x = await cuisinerDecide();
    x.principal()!.completed = true;
    await vue("u", x.d);
    x.m.taches = [];
    expect((await vue("u", x.d)).weekend!.reponse).toBe("fait");
    const z = await cuisinerDecide();
    z.principal()!.completed = true;
    await vue("u", z.d);
    Object.assign(z.principal()!, { completed: false, archivee: true });
    expect((await vue("u", z.d)).weekend!.reponse).toBe("fait");
    const y = await cuisinerDecide();
    y.m.quand = a(DIM, "18:30");
    await repondre("u", "pas_fait", "trop_gros", y.d);
    expect((await vue("u", y.d)).weekend).toMatchObject({ reponse: "pas_fait", raison: "trop_gros" });
  });
});

describe("vue : peutChanger dit ce que « changer » accepterait", () => {
  it("jusqu'au dimanche 18 h, et plus une fois fait", async () => {
    const x = await cuisinerDecide();
    Object.assign(x.principal()!, { jour: DIM, heure: "17:30" });
    for (const [quand, oui] of [[a(VEN, "18:00"), true], [a(DIM, "17:59"), true], [a(DIM, "18:00"), false]] as const) {
      x.m.quand = quand;
      expect((await vue("u", x.d)).peutChanger).toBe(oui);
    }
    expect(await geste("u", "changer", x.d)).toEqual({ ok: false, erreur: "trop_tard" });
    x.m.quand = a(SAM, "18:00");
    x.principal()!.completed = true;
    expect((await vue("u", x.d)).peutChanger).toBe(false);
  });
  it("« rien » : pareil ; sans choix, rien à changer ; après « pas cette fois », oui", async () => {
    const x = monde();
    expect((await vue("u", x.d)).peutChanger).toBe(false);
    await decider("u", { choix: "rien" }, x.d);
    expect((await vue("u", x.d)).peutChanger).toBe(true);
    x.m.quand = a(DIM, "18:00");
    expect(await vue("u", x.d)).toMatchObject({ carte: "rien", peutChanger: false });
    const y = await cuisinerDecide();
    await geste("u", "pas_cette_fois", y.d);
    expect((await vue("u", y.d)).peutChanger).toBe(true);
  });
});

describe("cocherCourse", () => {
  it("coche un article de la recette, et refuse un article inconnu", async () => {
    const x = await cuisinerDecide();
    expect(await cocherCourse("u", 0, true, x.d)).toEqual({ ok: false, erreur: "invalide" });
    x.lu().detail.recette = RECETTE;
    expect(await cocherCourse("u", 1, true, x.d)).toEqual({ ok: true });
    expect(await cocherCourse("u", 0, true, x.d)).toEqual({ ok: true });
    expect(await cocherCourse("u", 1, false, x.d)).toEqual({ ok: true });
    expect(x.lu().detail.coches).toEqual([0]);
    for (const i of [2, -1, 0.5]) expect(await cocherCourse("u", i, true, x.d)).toEqual({ ok: false, erreur: "invalide" });
  });
});

describe("les créneaux du choix en cours seulement", () => {
  const cocher = (x: Awaited<ReturnType<typeof cuisinerDecide>>, cle: string) => { x.m.taches.find((t) => t.cle === cle)!.completed = true; };
  const ouverte = (x: Awaited<ReturnType<typeof cuisinerDecide>>, cle: string) => x.m.taches.find((t) => t.cle === cle && !t.completed);

  it("courses faites pour le choix d'avant : absentes de « Voir du monde »", async () => {
    const x = await cuisinerDecide();
    cocher(x, "courses");
    await geste("u", "changer", x.d);
    expect(await decider("u", MONDE, x.d)).toEqual({ ok: true });
    expect(await vue("u", x.d)).toMatchObject({ carte: "decide", courses: null });
    expect(x.cles()).toEqual(["courses", "principal"]); // ce qui est fait reste dans le Planning
  });
  it("cuisiner à nouveau : les nouvelles courses, pas les anciennes", async () => {
    const x = await cuisinerDecide();
    cocher(x, "courses");
    await geste("u", "changer", x.d);
    await decider("u", { ...CUISINER, jour: DIM }, x.d);
    const nouvelles = ouverte(x, "courses")!;
    expect(nouvelles.jour).toBe(SAM);
    expect((await vue("u", x.d)).courses).toEqual({ jour: SAM, heure: nouvelles.heure });
  });
  it("principal coché pendant « changer » ou « pas cette fois » : le geste est repris, et c'est « fait »", async () => {
    for (const g of ["changer", "pas_cette_fois"] as const) {
      const x = await cuisinerDecide();
      const retirer = x.d.retirerTaches;
      x.d.retirerTaches = async (...p) => { cocher(x, "principal"); return retirer(...p); };
      expect(await geste("u", g, x.d)).toEqual({ ok: false, erreur: "trop_tard" });
      expect(x.lu()).toMatchObject({ statut: "decide", choix: "cuisiner", detail: { idee: GYOZA } });
      expect(x.lu().detail.rouvert).toBeUndefined();
      expect((await vue("u", x.d)).weekend!.reponse).toBe("fait");
    }
  });
  it("décidé, changé et redécidé pendant la création : un seul jeu, celui du dernier choix", async () => {
    const x = avecIdees();
    const creer = x.d.creerTaches;
    let autre = true;
    x.d.creerTaches = async (...p) => {
      if (autre) {
        autre = false;
        expect(await geste("u", "changer", x.d)).toEqual({ ok: true });
        expect(await decider("u", { ...MONDE, jour: DIM }, x.d)).toEqual({ ok: true });
      }
      return creer(...p);
    };
    expect(await decider("u", CUISINER, x.d)).toEqual({ ok: false, erreur: "trop_tard" });
    expect(x.m.taches.map((t) => t.titre)).toEqual(["Voir du monde"]);
    expect(x.lu()).toMatchObject({ statut: "decide", choix: "monde" });
  });
  it("courses faites, puis « pas cette fois » annulé deux fois : jamais de nouvelles courses", async () => {
    const x = await cuisinerDecide();
    cocher(x, "courses");
    for (let n = 0; n < 2; n++) {
      await geste("u", "pas_cette_fois", x.d);
      expect(await geste("u", "annuler", x.d)).toEqual({ ok: true });
      expect(ouverte(x, "courses")).toBeUndefined();
      expect((await vue("u", x.d)).weekend!.detail.coursesAilleurs).toEqual({ jour: VEN, heure: "18:30" });
    }
  });
});

describe("une seule réponse", () => {
  it("« fait » et « pas fait » de deux onglets : une seule passe, la tâche la suit", async () => {
    for (const [r1, r2] of [["fait", "pas_fait"], ["pas_fait", "fait"]] as const) {
      const x = await cuisinerDecide();
      x.m.quand = a(DIM, "18:30");
      const r = await Promise.all([repondre("u", r1, null, x.d), repondre("u", r2, null, x.d)]);
      expect(r.filter((i) => i.ok)).toHaveLength(1);
      expect(r).toContainEqual({ ok: false, erreur: "trop_tard" });
      expect(x.principal()!.completed).toBe(x.lu().reponse === "fait");
    }
  });
  it("« fait » croise « changer » ou « pas cette fois » : un seul gagne", async () => {
    for (const g of ["changer", "pas_cette_fois"] as const) for (const reponseDabord of [true, false]) {
      const x = await cuisinerDecide();
      x.m.quand = a(SAM, "12:00");
      const actes = [() => repondre("u", "fait", null, x.d), () => geste("u", g, x.d)];
      const r = await Promise.all((reponseDabord ? actes : actes.reverse()).map((f) => f()));
      expect(r.filter((i) => i.ok)).toHaveLength(1);
      if (x.lu().reponse) expect(x.principal()!.completed).toBe(true);
      else expect(x.m.taches).toEqual([]);
    }
  });
});

describe("reprises", () => {
  it("annuler avec sa cible : le second appui ne défait pas le geste d'avant", async () => {
    const x = await cuisinerDecide();
    await geste("u", "flemme", x.d);
    x.m.quand = a(SAM, "12:00");
    await repondre("u", "fait", null, x.d);
    for (let n = 0; n < 2; n++) expect(await geste("u", "annuler", x.d, "reponse")).toEqual({ ok: true });
    expect(x.lu()).toMatchObject({ reponse: null, detail: { flemme: true } });
    expect(await geste("u", "annuler", x.d, "statut")).toEqual({ ok: true });
    expect(x.lu()).toMatchObject({ statut: "decide", detail: { flemme: true } });
    for (let n = 0; n < 2; n++) expect(await geste("u", "annuler", x.d, "flemme")).toEqual({ ok: true });
    expect(x.lu().detail.flemme).toBeUndefined();
  });
  it("deux appuis ensemble sur annuler : deux fois ok, un seul jeu de créneaux", async () => {
    const x = await cuisinerDecide();
    await geste("u", "pas_cette_fois", x.d);
    const r = await Promise.all([1, 2].map(() => geste("u", "annuler", x.d, "statut")));
    expect(r).toEqual([{ ok: true }, { ok: true }]);
    expect(x.cles()).toEqual(["courses", "principal"]);
  });
  it("deux « annuler » décalés : la tâche reste décochée, et « fait » ne revient pas", async () => {
    const x = await cuisinerDecide();
    x.m.quand = a(SAM, "12:00");
    await repondre("u", "fait", null, x.d);
    // Comme deps.ts : lire, puis écrire seulement si la tâche est encore dans l'autre état.
    const attentes = [1, 15];
    x.d.cocher = async (_u, id, fait) => {
      const t = x.m.taches.find((y) => y.id === id)!;
      if (t.completed === fait) return;
      await new Promise((r) => setTimeout(r, attentes.shift()));
      if (t.completed !== fait) t.completed = fait;
    };
    const r = await Promise.all([1, 2].map(() => geste("u", "annuler", x.d, "reponse")));
    expect(attentes).toEqual([]); // les deux ont bien lu la tâche cochée
    expect(r).toEqual([{ ok: true }, { ok: true }]);
    expect(x.principal()!.completed).toBe(false);
    expect((await vue("u", x.d)).weekend!.reponse).toBeNull();
  });
  it("la vue ne peut pas ranger les courses : la ligne revient, la lecture suivante réussit", async () => {
    for (const reponse of ["fait", null]) {
      const x = await cuisinerDecide();
      if (reponse) x.principal()!.completed = true;
      else x.m.taches = x.m.taches.filter((t) => t.cle !== "principal");
      const retirer = x.d.retirerTaches;
      x.d.retirerTaches = async () => { throw new Error("base"); };
      await expect(vue("u", x.d)).rejects.toThrow("base");
      expect(x.lu()).toMatchObject({ statut: "decide", reponse: null });
      x.d.retirerTaches = retirer;
      expect((await vue("u", x.d)).weekend).toMatchObject(reponse ? { reponse: "fait" } : { statut: "pas_cette_fois" });
    }
  });
  it("une recette écrite pendant un geste qui échoue est gardée", async () => {
    const x = await cuisinerDecide();
    x.lu().detail.preparation = "en_cours";
    x.d.retirerTaches = async () => { Object.assign(x.lu().detail, { recette: RECETTE, preparation: "prete" }); throw new Error("base"); };
    await expect(geste("u", "pas_cette_fois", x.d)).rejects.toThrow("base");
    expect(x.lu()).toMatchObject({ statut: "decide", detail: { recette: RECETTE, preparation: "prete" } });
  });
});

describe("vue : une préparation interrompue", () => {
  it("« en cours » depuis plus de 3 minutes, ou sans date : montrée sans IA, sans rien écrire", async () => {
    const ilYA = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    for (const [prepareeDepuis, attendu] of [[ilYA(1), "en_cours"], [ilYA(4), "sans_ia"], [undefined, "sans_ia"]] as const) {
      const x = monde({ detail: { preparation: "en_cours", prepareeDepuis } });
      expect((await vue("u", x.d)).weekend?.detail.preparation).toBe(attendu);
      expect(x.lu().detail.preparation).toBe("en_cours");
      expect(x.d.ecrire).not.toHaveBeenCalled();
    }
  });
});

describe("creneauAgenda", () => {
  it("le titre et l'heure de la tâche telle qu'elle est maintenant", async () => {
    const x = await cuisinerDecide();
    Object.assign(x.principal()!, { titre: "Gyoza chez Léo", jour: DIM, heure: "16:00", duree: 60 });
    expect(await creneauAgenda("u", x.d)).toEqual({ samedi: SAM, titre: "Gyoza chez Léo", jour: DIM, heure: "16:00", duree: 60 });
  });
  it("rien sans créneau : pas de week-end, « ne rien faire », ou créneau supprimé", async () => {
    expect(await creneauAgenda("u", monde().d)).toBeNull();
    const rien = monde();
    await decider("u", { choix: "rien" }, rien.d);
    expect(await creneauAgenda("u", rien.d)).toBeNull();
    const x = await cuisinerDecide();
    x.m.taches.length = 0;
    expect(await creneauAgenda("u", x.d)).toBeNull();
  });
});

describe("la préparation annoncée dès le choix", () => {
  const decider1 = async (choix: Parameters<typeof decider>[1], o: Parameters<typeof monde>[0] = {}) => {
    const x = avecIdees(o);
    expect(await decider("u", choix, x.d)).toEqual({ ok: true });
    return x;
  };
  const AUTRE = { choix: "autre" as const, jour: SAM, heure: "15:00", quoi: "Trier" };

  it("« en cours » et datée quand Naya va écrire : cuisiner, voir du monde, autre chose", async () => {
    for (const c of [CUISINER, MONDE, AUTRE]) {
      const x = await decider1(c);
      expect(x.lu().detail.preparation).toBe("en_cours");
      expect(Date.now() - Date.parse(x.lu().detail.prepareeDepuis!)).toBeLessThan(5_000);
    }
  });
  it("rien sinon : bouger, ne rien faire, cuisiner sur une idée sans IA", async () => {
    for (const x of [
      await decider1({ choix: "bouger", jour: SAM, heure: "15:00", quoi: "vélo" }),
      await decider1({ choix: "rien" }),
      await decider1(CUISINER, { detail: { sansIa: true } }),
    ]) {
      expect(x.lu().detail.preparation).toBeUndefined();
      expect(x.lu().detail.prepareeDepuis).toBeUndefined();
    }
  });
  it("préparer passe quand même ; sans lui, la carte montre la version sans IA après 3 minutes", async () => {
    const x = await decider1(AUTRE);
    x.lu().detail.prepareeDepuis = new Date(Date.now() - 4 * 60_000).toISOString();
    expect((await vue("u", x.d)).weekend!.detail.preparation).toBe("sans_ia");
    await preparer("u", SAM, {
      ...x.d, reserverAppel: async () => true, contexte: async () => "", langue: async () => "fr",
      generer: (async () => ({ valeur: { premierGeste: "Ouvrir le dossier." }, coutEur: 0 })) as any, recettes: async () => [], membres: async () => [],
    });
    expect(x.lu().detail).toMatchObject({ preparation: "prete", premierGeste: "Ouvrir le dossier." });
  });
  it("annuler « Pas cette fois » : de nouveau « en cours », sauf si le texte était prêt", async () => {
    for (const [avant, apres] of [["sans_ia", "en_cours"], ["en_cours", "en_cours"], ["prete", "prete"]] as const) {
      const x = await decider1(MONDE);
      Object.assign(x.lu().detail, { preparation: avant, prepareeDepuis: "2027-01-01T00:00:00.000Z" });
      await geste("u", "pas_cette_fois", x.d);
      expect(await geste("u", "annuler", x.d, "statut")).toEqual({ ok: true });
      expect(x.lu().detail.preparation).toBe(apres);
      expect(x.lu().detail.prepareeDepuis === "2027-01-01T00:00:00.000Z").toBe(apres === "prete");
    }
  });
});

describe("creneauAgenda : une tâche qui a perdu son heure", () => {
  it("l'heure du choix sert de secours ; sans aucune heure, rien", async () => {
    const x = await cuisinerDecide();
    x.principal()!.heure = "";
    expect(await creneauAgenda("u", x.d)).toMatchObject({ jour: SAM, heure: "11:00", duree: 105, titre: "Gyoza maison" });
    x.lu().heure = null;
    expect(await creneauAgenda("u", x.d)).toBeNull();
  });
});
