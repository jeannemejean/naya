import { describe, expect, it, vi } from "vitest";
vi.mock("./poser-deps", () => ({ depsPoser: {}, depsAnnuler: {} }));
vi.mock("./facons-deps", () => ({ depsFacons: {} }));
vi.mock("./suivre-deps", () => ({ depsSuivre: {} }));
vi.mock("../../db", () => ({ db: {} }));
import { annuler } from "./annuler";
import { MAINTENANT, PHOTO, monde, plus } from "./monde-pose";
import { poser } from "./poser";

describe("poser", () => {
  it("la stratégie part avec son but, sa façon, sa photo et son départ", async () => {
    const { w, poser: d } = monde();
    expect(await poser("u", 7, MAINTENANT, d)).toEqual({ ok: true, taches: 2, placementReporte: false, campagne: true });
    expect(w.st).toMatchObject({
      statut: "en_cours", goalId: 40, planId: 9, but: "Signer 3 clients", mesure: "clients", depart: 1, cible: 3, echeance: "2027-04-30", echeanceInitiale: "2027-04-30", heuresSemaine: 5,
      arretDate: "2027-03-12", arretInitial: "2027-03-12", arretMesure: "rendez_vous", arretSeuil: 2, attente: [43], reference: PHOTO, poseeLe: "2027-01-22", annulation: { geste: "pose" },
    });
    expect(w.st.facon).toMatchObject({ titre: "Écrire à des marques" });
    // Le plan est relié avant le placement : les tâches prennent leur jour de la photo.
    expect(w.planAuPlacement).toBe(9);
  });
  it("l'objectif reçoit but, date et cible ; les cochés attendent, les autres restent actifs", async () => {
    const { w, poser: d } = monde(); await poser("u", 7, MAINTENANT, d);
    expect(w.objectifs.map((o) => [o.id, o.title, o.status])).toEqual([[40, "Signer 3 clients", "active"], [43, "Refaire le site", "paused"], [44, "Podcast", "active"]]);
    expect(w.objectifs[0]).toMatchObject({ targetValue: "3 clients", dueDate: new Date("2027-04-30T12:00:00Z") });
  });
  it("sans objectif : il est créé", async () => {
    const { w, poser: d } = monde({ b: { goalId: null, attente: [] } }); await poser("u", 7, MAINTENANT, d);
    expect(w.st.goalId).toBe(90); expect(w.objectifs.at(-1)).toMatchObject({ id: 90, title: "Signer 3 clients", status: "active" });
  });
  it("les étapes déjà ouvertes sont remplacées, leurs tâches restent dans le projet", async () => {
    const { w, poser: d } = monde(); await poser("u", 7, MAINTENANT, d);
    expect(w.etapes.slice(0, 4).map((e) => e.status)).toEqual(["completed", "skipped", "skipped", "skipped"]);
    expect(w.taches[0]).toMatchObject({ milestoneId: null, archivedAt: null }); expect(w.taches[1].milestoneId).toBe(12);
  });
  it("double clic : une seule stratégie, une seule chaîne d'étapes", async () => {
    const { w, poser: d } = monde();
    const r = await Promise.all([poser("u", 7, MAINTENANT, d), poser("u", 7, MAINTENANT, d)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1); expect(r.find((x) => !x.ok)).toMatchObject({ code: "deja_posee" });
    expect(w.etapes).toHaveLength(6); expect(w.plans.filter((p) => p.statut === "valide")).toHaveLength(1);
  });
  it("le placement échoue : la stratégie reste, l'écran le dit", async () => {
    const { w, poser: d } = monde({ panne: "placement" });
    expect(await poser("u", 7, MAINTENANT, d)).toMatchObject({ ok: true, taches: 0, placementReporte: true });
    expect(w.st.statut).toBe("en_cours");
  });
  it("les étapes ne se créent pas : tout revient au brouillon", async () => {
    const { w, poser: d } = monde({ panne: "etapes" }), avant = structuredClone({ o: w.objectifs, t: w.taches, p: w.plans });
    expect(await poser("u", 7, MAINTENANT, d)).toMatchObject({ ok: false, code: "pose_ratee" });
    expect(w.st).toMatchObject({ statut: "brouillon", planId: null, annulation: null, brouillon: { but: "Signer 3 clients", goalId: 40 } });
    expect({ o: w.objectifs, t: w.taches, p: w.plans }).toEqual(avant);
    expect(w.etapes.map((e) => e.status)).toEqual(["completed", "active", "locked", "locked", "skipped"]);
  });
  it("refus : cible déjà atteinte, date passée, plan absent ou vidé, arrêt après la fin ; rien n'est écrit", async () => {
    const cas: [any, string][] = [
      [{ mesure: "abonnes:12", unite: "Instagram", cible: 1200, arret: null }, "cible_atteinte"], [{ echeance: "2027-01-20" }, "date_passee"], [{ cible: null }, "cible_manque"],
      [{ plan: null }, "plan_a_revoir"], [{ planPour: "autre" }, "plan_a_revoir"], [{ choix: null }, "facon_manque"], [{ arret: { date: "2027-06-01", mesure: "clients", seuil: 1 } }, "arret_date"], [{ mesure: "abonnes:99" }, "mesure_manque"],
    ];
    for (const [b, code] of cas) {
      const { w, poser: d } = monde({ b });
      expect(await poser("u", 7, MAINTENANT, d)).toMatchObject({ ok: false, code });
      expect(w.st.statut).toBe("brouillon"); expect(w.etapes).toHaveLength(4);
    }
    const vide = monde(); vide.poser.preparer = async () => ({ plan: vide.w.st.brouillon!.plan as any, photo: [], minutes: 0, depasse: false, tropCourte: null, remplace: 0, pour: "p", retirees: [], horsPlan: [], etapes: [], outils: [] });
    expect(await poser("u", 7, MAINTENANT, vide.poser)).toMatchObject({ code: "plan_vide" });
    const court = monde(); court.poser.preparer = async () => ({ plan: court.w.st.brouillon!.plan as any, photo: PHOTO, minutes: 0, depasse: false, tropCourte: "2027-05-14", remplace: 0, pour: "p", retirees: [], horsPlan: [], etapes: [], outils: [] });
    expect(await poser("u", 7, MAINTENANT, court.poser)).toMatchObject({ code: "date_courte" });
  });
  it("un nombre laissé vide : posée sans point d'arrêt", async () => {
    const { w, poser: d } = monde({ b: { arret: { date: "2027-03-01", mesure: "clients", seuil: 0 } } });
    expect(await poser("u", 7, MAINTENANT, d)).toMatchObject({ ok: true });
    expect(w.st).toMatchObject({ arretDate: null, arretInitial: null, arretMesure: null, arretSeuil: null });
  });
  it("« Autre chose » : le départ est celui de la personne ; abonnés : le chiffre du jour", async () => {
    const a = monde({ b: { mesure: "main", unite: "ventes", depart: 4, cible: 10, arret: null } }); await poser("u", 7, MAINTENANT, a.poser);
    expect(a.w.st).toMatchObject({ depart: 4, unite: "ventes", arretDate: null }); expect(a.w.objectifs[0].targetValue).toBe("10 ventes");
    const b = monde({ b: { mesure: "abonnes:12", unite: "", cible: 1500, arret: null } }); await poser("u", 7, MAINTENANT, b.poser);
    expect(b.w.st).toMatchObject({ depart: 1240, unite: "Instagram" });
  });
  it("façon par messages : Naya prépare une campagne à valider, sans en créer ; autre façon : rien", async () => {
    const { w, poser: d } = monde(); await poser("u", 7, MAINTENANT, d);
    await vi.waitFor(() => expect(w.couches).toEqual([40])); expect(w.campagnes).toBe(0);
    const sans = monde({ b: { retirees: [] } }); const p = sans.w.st.brouillon!.plan as any;
    sans.w.st.brouillon!.plan = { ...p, reglages: [...p.reglages, { id: "prospection-froid", actif: false }] };
    expect(await poser("u", 7, MAINTENANT, sans.poser)).toMatchObject({ campagne: false }); expect(sans.w.couches).toEqual([]);
  });
  it("une campagne qui ne se prépare pas n'empêche pas la pose", async () => {
    const { poser: d } = monde(); d.proposerCouche = async () => { throw new Error("IA en panne"); };
    expect(await poser("u", 7, MAINTENANT, d)).toMatchObject({ ok: true });
  });
  it("stratégie d'un autre compte : introuvable", async () => {
    expect(await poser("v", 7, MAINTENANT, monde().poser)).toMatchObject({ ok: false, status: 404 });
  });
});

describe("annuler une pose", () => {
  it("tout redevient comme avant, le brouillon est retrouvé, et on peut reposer", async () => {
    const { w, poser: d, annuler: a } = monde(), avant = structuredClone({ o: w.objectifs, e: w.etapes, t: w.taches });
    await poser("u", 7, MAINTENANT, d);
    expect(await annuler("u", 7, "pose", plus(2), a)).toEqual({ ok: true, geste: "pose" });
    expect(w.objectifs).toEqual(avant.o); expect(w.etapes.slice(0, 4)).toEqual(avant.e); expect(w.taches.slice(0, 2)).toEqual(avant.t);
    expect(w.etapes.slice(4).map((e) => e.status)).toEqual(["skipped", "skipped"]);
    expect(w.taches.slice(2).every((t) => t.archivedAt)).toBe(true);
    expect(w.plans.map((p) => [p.id, p.statut])).toEqual([[3, "valide"], [9, "remplace"]]);
    expect(w.st).toMatchObject({ statut: "brouillon", planId: null, goalId: null, reference: [], annulation: null, poseeLe: null, brouillon: { cible: 3, goalId: 40 } });
    expect(w.retires).toEqual([40]);
    expect(await annuler("u", 7, "pose", plus(2), a)).toMatchObject({ code: "rien" });
    expect(await poser("u", 7, plus(3), d)).toMatchObject({ ok: true });
  });
  it("l'objectif créé par la pose reste, en attente, et le brouillon le garde", async () => {
    const { w, poser: d, annuler: a } = monde({ b: { goalId: null, attente: [] } }); await poser("u", 7, MAINTENANT, d);
    await annuler("u", 7, "pose", plus(1), a);
    expect(w.objectifs.at(-1)).toMatchObject({ id: 90, status: "paused" }); expect(w.st.brouillon!.goalId).toBe(90);
  });
  it("une tâche déjà cochée, ou 24 h passées : refus, rien ne bouge", async () => {
    const { w, poser: d, annuler: a } = monde(); await poser("u", 7, MAINTENANT, d);
    expect(await annuler("u", 7, "pose", plus(25), a)).toMatchObject({ ok: false, code: "expiree" });
    w.taches.at(-1)!.completed = true;
    expect(await annuler("u", 7, "pose", plus(1), a)).toMatchObject({ ok: false, code: "entamee" });
    expect(w.st.statut).toBe("en_cours");
  });
  it("un objectif terminé depuis ne se rouvre pas", async () => {
    const { w, poser: d, annuler: a } = monde(); await poser("u", 7, MAINTENANT, d);
    expect(w.objectifs[1]).toMatchObject({ id: 43, status: "paused" }); w.objectifs[1].status = "completed";
    await annuler("u", 7, "pose", plus(2), a); expect(w.objectifs[1].status).toBe("completed");
  });
  it("une autre stratégie se prépare déjà : refus, rien ne change à moitié", async () => {
    const { w, poser: d, annuler: a } = monde(); await poser("u", 7, MAINTENANT, d); const avant = structuredClone(w);
    a.brouillon = async () => ({ id: 8 }) as any;
    expect(await annuler("u", 7, "pose", plus(2), a)).toMatchObject({ ok: false, status: 409, code: "autre_brouillon" }); expect(w).toEqual(avant);
  });
});

describe("annuler un retrait", () => {
  it("le retrait vient d'être annulé dans un autre onglet : la pose restée dessous n'est pas touchée", async () => {
    const { w, poser: d, annuler: a } = monde(); await poser("u", 7, MAINTENANT, d); const avant = structuredClone(w);
    expect(await annuler("u", 7, "retrait", plus(1), a)).toMatchObject({ ok: false, status: 409, code: "autre_geste" }); expect(w).toEqual(avant);
  });
  it("la tâche revient dans le plan et dans le planning ; la pose s'annule encore ensuite", async () => {
    const { w, poser: d, annuler: a } = monde(); await poser("u", 7, MAINTENANT, d);
    const pose = w.st.annulation; w.taches.at(-1)!.archivedAt = plus(1);
    Object.assign(w.st, {
      reference: PHOTO.map((p, i) => (i ? { ...p, retiree: true } : p)), changements: [{ genre: "retiree" }],
      annulation: { geste: "retrait", le: "", jusqua: plus(25).toISOString(), avant: { reference: PHOTO, reglages: [{ id: "x", actif: false }], retirees: [], taches: [201], changements: [], dessous: pose } },
    });
    expect(await annuler("u", 7, "retrait", plus(2), a)).toEqual({ ok: true, geste: "retrait" });
    expect(w.st).toMatchObject({ statut: "en_cours", reference: PHOTO, changements: [], annulation: { geste: "pose" } });
    expect(w.taches.at(-1)!.archivedAt).toBeNull(); expect(w.plans.at(-1)).toMatchObject({ reglages: [{ id: "x", actif: false }], retirees: [] }); expect(w.replaces).toBe(1);
    expect(await annuler("u", 7, "pose", plus(2), a)).toEqual({ ok: true, geste: "pose" });
  });
});
