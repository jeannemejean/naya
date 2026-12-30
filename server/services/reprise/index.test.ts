import { describe, it, expect, vi } from "vitest";
import { reprendreTaches, annulerReprise, plafondDeLaJournee, vueReprises, type DepsReprise } from "./index";
import type { SortieReprise } from "./decision";

const AUJ = "2026-10-26"; // lundi
const DEMAIN = "2026-10-27";

/** Une base en mémoire : assez pour rejouer un passage de reprise de bout en bout. */
function base(taches: any[], { posts = [] as any[], avis = null as SortieReprise | null | Error, avisPosts = null as any } = {}) {
  const t = new Map<number, any>(taches.map((x) => [x.id, { completed: false, archivedAt: null, ...x }]));
  let prochainId = 1000;
  const journal: any[] = [];
  const decider = vi.fn(async () => { if (avis instanceof Error) throw avis; return avis; });
  const deps: DepsReprise = {
    getUserPreferences: async () => ({ planningStatus: "active", workDays: "mon,tue,wed,thu,fri", workDayStart: "09:00", workDayEnd: "18:00" }),
    getDayAvailabilityRange: async () => [],
    checkSlotAvailability: async () => ({ available: true }),
    getTasksInRange: async (_u, a, b) => Array.from(t.values()).filter((x) => !x.archivedAt && x.scheduledDate >= a && x.scheduledDate <= b),
    updateTask: async (id, p) => { t.set(id, { ...t.get(id), ...p }); return t.get(id); },
    createTask: async (x) => { const n = { ...x, id: prochainId++ }; t.set(n.id, n); return n; },
    getContentById: async (id) => posts.find((p) => p.id === id),
    updateContent: async (id, patch) => { const p = posts.find((x) => x.id === id); Object.assign(p, patch); return p; },
    getTasksForContents: async (_u, ids) => Array.from(t.values()).filter((x) => ids.includes(x.contentId)),
    campagnes: async () => new Map([[8, { name: "Halloween", endDate: "2026-10-31" }]]),
    deciderPosts: async () => (avisPosts instanceof Error ? Promise.reject(avisPosts) : avisPosts),
    placerAteliers: vi.fn(async () => ({ creees: 0 })),
    getPostsEntre: async (_u, a, b) => posts.filter((p) => new Date(p.scheduledFor) >= a && new Date(p.scheduledFor) < b),
    getTachesAtelier: async (_u, s) => Array.from(t.values()).filter((x) => !x.archivedAt && (x.actionData as any)?.semaine === s),
    fixOverlappingTasks: async () => 0,
    ajouterReprises: async (l) => { journal.push(...l.map((x, i) => ({ ...x, id: journal.length + i + 1, annuleeAt: null }))); },
    libelles: async () => ({ projets: new Map([[3, "Agence JMD"]]), objectifs: new Map() }),
    decider,
  };
  return { deps, t, journal, decider };
}
const opts = { userId: "u", aujourdhui: AUJ, cible: DEMAIN, inclureAujourdhui: true };

describe("reprendreTaches", () => {
  it("une tâche du plan découpée ou fusionnée garde son étape et sa place dans le plan", async () => {
    const { deps, t } = base([
      { id: 10, title: "Vitrine", scheduledDate: AUJ, estimatedDuration: 120, source: "plan_rebours", goalId: 4, milestoneId: 70, actionData: { planId: 9, noeud: "vitrine", cle: "vitrine|etape" } },
      { id: 30, title: "Relancer Léa", scheduledDate: AUJ, estimatedDuration: 20 },
      { id: 31, title: "Contacts chauds", scheduledDate: AUJ, estimatedDuration: 45, source: "plan_rebours", goalId: 4, milestoneId: 70, actionData: { planId: 9, noeud: "contacts", cle: "contacts|etape" } },
      { id: 40, title: "Hors plan", scheduledDate: AUJ, estimatedDuration: 120, milestoneId: 12, source: "auto" },
      { id: 41, title: "À moi", scheduledDate: AUJ, estimatedDuration: 120, source: "manual" },
    ], { avis: { taches: [
      { id: 10, action: "decouper", titre: null, description: null, duree: null, fusionAvec: [], priorite: 1, auPlusTard: null, raison: "Trop gros.", sousTaches: [{ titre: "Choisir les projets", duree: 30 }, { titre: "Écrire les textes", duree: 45 }] },
      { id: 30, action: "fusionner", titre: "Relancer Léa et les autres", description: null, duree: 30, sousTaches: [], fusionAvec: [31], priorite: 1, auPlusTard: null, raison: "Même geste." },
      { id: 40, action: "decouper", titre: null, description: null, duree: null, fusionAvec: [], priorite: 2, auPlusTard: null, raison: "Trop gros.", sousTaches: [{ titre: "Un", duree: 30 }, { titre: "Deux", duree: 30 }] },
      { id: 41, action: "decouper", titre: null, description: null, duree: null, fusionAvec: [], priorite: 2, auPlusTard: null, raison: "Trop gros.", sousTaches: [{ titre: "Trois", duree: 30 }, { titre: "Quatre", duree: 30 }] },
    ] } as any });

    await reprendreTaches(deps, opts);

    const de = (titre: string) => Array.from(t.values()).find((x) => x.title === titre)!;
    expect(de("Choisir les projets")).toMatchObject({ goalId: 4, milestoneId: 70, actionData: { planId: 9, noeud: "vitrine", partieDe: { cle: "vitrine|etape", rang: 1, sur: 2 } } });
    expect(de("Écrire les textes").actionData.partieDe).toEqual({ cle: "vitrine|etape", rang: 2, sur: 2 });
    expect(de("Relancer Léa et les autres").actionData).toEqual({ clesAbsorbees: [{ planId: 9, cle: "contacts|etape" }] });
    expect(de("Un").actionData).toBeUndefined();
    expect(de("Trois").actionData).toEqual({ origine: "manual" }); // écrite par la personne : la pause d'un projet la laisse
    expect(de("Un").milestoneId).toBeUndefined();
  });

  it("le cas du 26 oct. : l'atelier d'une semaine passée s'archive, la validation repasse après l'atelier", async () => {
    const { deps, t, journal } = base([
      { id: 922, title: "Atelier contenu — semaine du 12 oct.", taskType: "atelier_contenu", scheduledDate: AUJ, scheduledTime: "10:21", estimatedDuration: 60, actionData: { semaine: "2026-10-12", partie: 1 } },
      { id: 925, title: "Atelier contenu — semaine du 26 oct.", taskType: "atelier_contenu", scheduledDate: "2026-10-28", scheduledTime: "10:00", estimatedDuration: 60, actionData: { semaine: "2026-10-26", partie: 1 } },
      { id: 926, title: "Valider la semaine — 26 oct.", taskType: "atelier_validation", scheduledDate: DEMAIN, scheduledTime: "10:00", estimatedDuration: 20, actionData: { semaine: "2026-10-26" } },
    ], { posts: [{ id: 50, scheduledFor: "2026-10-30T09:00:00Z", consigne: "x", campaignId: 1 }] });

    await reprendreTaches(deps, opts);

    expect(t.get(922)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(925)!.scheduledDate).toBe("2026-10-28");
    expect(t.get(926)!.scheduledDate).toBe("2026-10-29");
    expect(journal.map((l) => [l.taskId, l.action])).toEqual([[922, "perimee"], [926, "replacer"]]);
  });

  it("1er déc. : la journée de l'atelier est pleine → l'atelier et la validation y vont sans heure, jamais le soir", async () => {
    const pleine = (id: number, h: string, d: number) => ({ id, title: `Fixe ${id}`, scheduledDate: DEMAIN, scheduledTime: h, estimatedDuration: d, schedulingMode: "fixed" });
    const { deps, t } = base([
      pleine(1, "09:00", 165), pleine(2, "13:00", 285), pleine(3, "20:00", 60),
      { id: 925, title: "Atelier contenu — semaine du 26 oct. (1/1)", taskType: "atelier_contenu", scheduledDate: AUJ, scheduledTime: null, estimatedDuration: 85, actionData: { semaine: "2026-10-26", partie: 1 } },
      { id: 926, title: "Valider la semaine — 26 oct.", taskType: "atelier_validation", scheduledDate: AUJ, scheduledTime: "17:40", estimatedDuration: 19, actionData: { semaine: "2026-10-26" } },
    ], { posts: [{ id: 50, scheduledFor: "2026-10-28T09:00:00Z", consigne: "x", campaignId: 1 }] });

    await reprendreTaches(deps, opts);

    for (const id of [925, 926]) {
      const x = t.get(id)!;
      if (x.scheduledTime) expect(x.scheduledEndTime <= "18:00").toBe(true);
      expect(x.scheduledTime === null || x.scheduledTime < "18:00").toBe(true);
    }
  });

  it("séance photo manquée : le montage qui la suit s'archive aussi (pas de montage sans séance)", async () => {
    const { deps, t, journal } = base([
      { id: 1090, title: "Séances photo — Jeanne", ritualId: 7, scheduledDate: AUJ, scheduledTime: "14:30", estimatedDuration: 60 },
      { id: 1092, title: "Montage & édition photos — Jeanne", ritualId: 9, scheduledDate: DEMAIN, scheduledTime: "14:30", estimatedDuration: 60 },
      { id: 1093, title: "Montage & édition photos — Jeanne", ritualId: 10, scheduledDate: "2026-10-30", scheduledTime: "14:30", estimatedDuration: 60 },
    ]);
    deps.getActiveRituals = async () => [{ id: 7, apresRitualId: null }, { id: 9, apresRitualId: 7 }, { id: 10, apresRitualId: 8 }];

    await reprendreTaches(deps, opts);

    expect(t.get(1090)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(1092)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(1093)!.archivedAt).toBeFalsy();
    expect(journal.find((l) => l.taskId === 1092)?.raison).toMatch(/Séances photo/);
  });

  it("créneau indispensable manqué : il revient le lendemain à son heure, celui qui le suit est décalé après lui", async () => {
    const { deps, t, journal } = base([
      { id: 1070, title: "Tournage Reels — Jeanne", ritualId: 3, scheduledDate: AUJ, scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed" },
      { id: 1071, title: "Montage Reels — Jeanne", ritualId: 11, scheduledDate: DEMAIN, scheduledTime: "14:00", estimatedDuration: 60, schedulingMode: "fixed" },
      { id: 1072, title: "Fixe du lendemain", ritualId: 12, scheduledDate: DEMAIN, scheduledTime: "09:00", estimatedDuration: 60, schedulingMode: "fixed" },
    ]);
    deps.getActiveRituals = async () => [{ id: 3, indispensable: true }, { id: 11, apresRitualId: 3 }, { id: 12 }];

    await reprendreTaches(deps, opts);

    expect(t.get(1070)).toMatchObject({ archivedAt: null, scheduledDate: DEMAIN, scheduledTime: "14:00", scheduledEndTime: "15:30" });
    expect(t.get(1071)).toMatchObject({ archivedAt: null, scheduledDate: "2026-10-28", scheduledTime: "14:00" });
    expect(journal.find((l) => l.taskId === 1070)?.raison).toMatch(/indispensable/i);
  });

  it("créneau indispensable manqué : jamais par-dessus un autre créneau du lendemain", async () => {
    const { deps, t } = base([
      { id: 1070, title: "Tournage Reels — Jeanne", ritualId: 3, scheduledDate: AUJ, scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed" },
      { id: 1088, title: "Séances photo — Jeanne", ritualId: 8, scheduledDate: DEMAIN, scheduledTime: "14:30", estimatedDuration: 60, schedulingMode: "fixed" },
    ]);
    deps.getActiveRituals = async () => [{ id: 3, indispensable: true }, { id: 8 }];

    await reprendreTaches(deps, opts);

    const x = t.get(1070)!;
    expect(x.scheduledDate).toBe(DEMAIN);
    expect(x.scheduledTime >= "15:30" || x.scheduledEndTime <= "14:30").toBe(true);
  });

  it("10 déc. 2026 : tournages du mardi et du jeudi manqués, un autre déjà prévu dans la semaine → archivés, pas rattrapés", async () => {
    const { deps, t, journal } = base([
      { id: 1144, title: "Tournage Reels — Jeanne", ritualId: 3, scheduledDate: "2026-10-23", scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed" },
      { id: 1149, title: "Tournage Reels — Jeanne", ritualId: 4, scheduledDate: AUJ, scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed" },
      { id: 1135, title: "Tournage Reels — Jeanne", ritualId: 3, scheduledDate: DEMAIN, scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed" },
    ]);
    deps.getActiveRituals = async () => [{ id: 3, indispensable: true }, { id: 4, indispensable: true }];

    await reprendreTaches(deps, opts);

    expect(t.get(1144)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(1149)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(1135)).toMatchObject({ archivedAt: null, scheduledDate: DEMAIN, scheduledTime: "14:00" });
    expect(journal.find((l) => l.taskId === 1149)?.raison).toMatch(/Un autre « Tournage Reels » est prévu le/);
  });

  it("deux tournages manqués sans aucun de prévu : un seul rattrapage", async () => {
    const { deps, t } = base([
      { id: 1144, title: "Tournage Reels — Jeanne", ritualId: 3, scheduledDate: "2026-10-22", scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed" },
      { id: 1149, title: "Tournage Reels — Jeanne", ritualId: 4, scheduledDate: AUJ, scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed" },
    ]);
    deps.getActiveRituals = async () => [{ id: 3, indispensable: true }, { id: 4, indispensable: true }];

    await reprendreTaches(deps, opts);

    const vivants = [1144, 1149].map((id) => t.get(id)!).filter((x) => !x.archivedAt);
    expect(vivants).toHaveLength(1);
    expect(vivants[0]).toMatchObject({ scheduledDate: DEMAIN, scheduledTime: "14:00", scheduledEndTime: "15:30" });
  });

  it("rattrapage : toujours fini avant la fin de journée ; sinon le jour ouvré suivant", async () => {
    const { deps, t } = base([
      { id: 1070, title: "Tournage Reels — Jeanne", ritualId: 3, scheduledDate: AUJ, scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed" },
      { id: 1088, title: "Séances photo — Jeanne", ritualId: 8, scheduledDate: DEMAIN, scheduledTime: "14:00", estimatedDuration: 210, schedulingMode: "fixed" },
    ]);
    deps.getActiveRituals = async () => [{ id: 3, indispensable: true }, { id: 8 }];

    await reprendreTaches(deps, opts);

    const x = t.get(1070)!;
    expect(x.scheduledEndTime <= "18:00").toBe(true);
    expect(x).toMatchObject({ scheduledDate: "2026-10-28", scheduledTime: "14:00" });
  });

  it("un rituel manqué et l'étape d'un post déjà parti s'archivent ; « Publier » va le jour du post", async () => {
    const { deps, t } = base([
      { id: 1, title: "Revue du lundi", ritualId: 7, scheduledDate: AUJ },
      { id: 2, title: "Préparer le visuel — Halloween", contentId: 196, scheduledDate: AUJ },
      { id: 3, title: "Publier — Coulisses", contentId: 197, scheduledDate: AUJ, estimatedDuration: 15 },
    ], { posts: [
      { id: 196, scheduledFor: "2026-10-13T14:00:00Z", publishedAt: new Date("2026-10-13T14:53:00Z") },
      { id: 197, scheduledFor: "2026-10-29T09:00:00Z" },
    ] });

    await reprendreTaches(deps, { ...opts, ia: false });

    expect(t.get(1)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(2)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(3)!.scheduledDate).toBe("2026-10-29");
  });

  it("Naya découpe une tâche reportée : les sous-tâches se suivent, l'originale est archivée", async () => {
    const { deps, t, journal, decider } = base([
      { id: 10, title: "Refaire le site", scheduledDate: AUJ, estimatedDuration: 240, learnedAdjustmentCount: 4, projectId: 3, priority: 2, type: "admin", category: "planning", source: "auto" },
    ], { avis: { taches: [{
      id: 10, action: "decouper", titre: null, description: null, duree: null, fusionAvec: [], priorite: 1, auPlusTard: "2026-10-30",
      sousTaches: [{ titre: "Lister les pages", description: null, duree: 30 }, { titre: "Rédiger l'accueil", description: null, duree: 60 }],
      raison: "Reportée 4 fois : trop grosse, je l'ai découpée.",
    }] } });

    const bilan = await reprendreTaches(deps, opts);

    expect(decider).toHaveBeenCalledOnce();
    expect(decider.mock.calls[0][1].taches[0]).toMatchObject({ id: 10, projet: "Agence JMD", learnedAdjustmentCount: 4 });
    expect(t.get(10)!.archivedAt).toBeInstanceOf(Date);
    const creees = Array.from(t.values()).filter((x) => x.id >= 1000);
    expect(creees.map((x) => [x.title, x.source, x.projectId])).toEqual([["Lister les pages", "replan", 3], ["Rédiger l'accueil", "replan", 3]]);
    expect(creees[0].scheduledDate <= creees[1].scheduledDate).toBe(true);
    expect(creees.every((x) => x.scheduledDate >= DEMAIN && x.scheduledDate <= "2026-10-30")).toBe(true);
    expect(bilan).toMatchObject({ creees: 2, modifiees: 1 });
    expect(journal.at(-1)).toMatchObject({ taskId: 10, action: "decouper", apres: { sousTaches: ["Lister les pages", "Rédiger l'accueil"] } });
  });

  it("sans avis de Naya, rien ne se perd : tout est replacé à partir de demain, une « auto » devient « replan »", async () => {
    const { deps, t } = base([
      { id: 20, title: "Relancer Imetik", scheduledDate: AUJ, estimatedDuration: 30, source: "auto", learnedAdjustmentCount: 1 },
    ], { avis: new Error("API indisponible") });

    const bilan = await reprendreTaches(deps, opts);

    expect(bilan.replacees).toBe(1);
    expect(t.get(20)).toMatchObject({ scheduledDate: DEMAIN, source: "replan", learnedAdjustmentCount: 2, archivedAt: null });
  });

  it("fusion et abandon : les tâches sortent du planning, archivées, jamais supprimées", async () => {
    const { deps, t, journal } = base([
      { id: 30, title: "Écrire à Léa", scheduledDate: AUJ },
      { id: 31, title: "Relancer Léa par mail", scheduledDate: AUJ },
      { id: 32, title: "Publier le brouillon LinkedIn de ce matin", scheduledDate: "2026-10-01", learnedAdjustmentCount: 80 },
    ], { avis: { taches: [
      { id: 30, action: "fusionner", titre: "Relancer Léa (mail)", description: null, duree: 20, sousTaches: [], fusionAvec: [31], priorite: 1, auPlusTard: null, raison: "Deux fois la même relance." },
      { id: 32, action: "abandonner", titre: null, description: null, duree: null, sousTaches: [], fusionAvec: [], priorite: 3, auPlusTard: null, raison: "Ce brouillon n'existe plus." },
    ] } });

    await reprendreTaches(deps, opts);

    expect(t.get(30)).toMatchObject({ title: "Relancer Léa (mail)", estimatedDuration: 20, scheduledDate: DEMAIN });
    expect(t.get(31)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(32)!.archivedAt).toBeInstanceOf(Date);
    expect(journal.map((l) => l.action).sort()).toEqual(["abandonner", "fusionnee", "fusionner"]);
  });

  it("posts jamais partis : Naya en reprogramme un (à son heure), en retire un autre avec ses étapes", async () => {
    const posts = [
      { id: 216, title: "Sélection chromatique automne", platform: "instagram", campaignId: 8, scheduledFor: new Date("2026-10-14T09:00:00Z"), contentStatus: "ready" },
      { id: 199, title: "Trop beau — Halloween", platform: "TikTok", campaignId: 8, scheduledFor: new Date("2026-10-19T09:00:00Z"), contentStatus: "draft" },
      { id: 300, title: "Déjà publié", platform: "instagram", scheduledFor: new Date("2026-10-15T09:00:00Z"), publishedAt: new Date() },
    ];
    const { deps, t, journal } = base(
      [{ id: 60, title: "Tourner — Trop beau", contentId: 199, scheduledDate: AUJ }],
      { posts, avisPosts: { posts: [
        { id: 216, action: "reprogrammer", jour: "2026-10-28", raison: "Toujours dans le ton de la campagne." },
        { id: 199, action: "retirer", jour: null, raison: "Trop tard pour le tourner avant Halloween." },
      ] } },
    );

    const bilan = await reprendreTaches(deps, opts);

    expect(bilan).toMatchObject({ postsReprogrammes: 1, postsRetires: 1 });
    expect(posts[0].scheduledFor.toISOString()).toBe("2026-10-28T10:00:00.000Z"); // 11 h à Paris, comme avant (passée à l'heure d'hiver)
    expect(posts[1].scheduledFor).toBeNull();
    expect(t.get(60)!.archivedAt).toBeInstanceOf(Date);
    expect(journal.filter((l) => l.taskId === 60)).toHaveLength(0); // archivée avec son post, pas en double
    expect(journal.filter((l) => l.contentId).map((l) => [l.contentId, l.action])).toEqual([[216, "post_reprogramme"], [199, "post_retire"]]);
    expect(deps.placerAteliers).toHaveBeenCalledWith("u", [expect.objectContaining({ id: 216 })], AUJ);
  });

  it("l'annonce d'un salon, en retard, reste avant le salon ; salons illisibles, elle ne bouge pas", async () => {
    const annonce = () => [{ id: 500, title: "On y sera", platform: "linkedin", salonId: 1, salonRole: "annonce", scheduledFor: new Date("2026-10-23T09:00:00Z"), contentStatus: "draft" }];
    const essai = async (salons: any) => { const posts = annonce(); const { deps } = base([], { posts }); (deps as any).salons = salons; await reprendreTaches(deps, opts); return posts[0].scheduledFor; };
    expect((await essai(async () => new Map([[1, "2026-10-28"]])))!.toISOString().slice(0, 10)).toBe("2026-10-27");
    expect(await essai(async () => new Map([[1, DEMAIN]]))).toBeNull();
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await essai(async () => { throw new Error("base"); }))!.toISOString().slice(0, 10)).toBe("2026-10-23");
  });

  it("un post sorti hier par Metricool, pas encore relu par le suivi : ni retiré, ni déplacé", async () => {
    const quand = new Date("2026-10-25T19:00:00Z");
    const posts = [{ id: 430, title: "Les meilleures campagnes", platform: "instagram", scheduledFor: quand, contentStatus: "ready", postStatus: "pending", origine: "metricool", metricoolRef: "1:instagram" }];
    const { deps, journal } = base([], { posts, avisPosts: { posts: [{ id: 430, action: "retirer", jour: null, raison: "Son moment est passé." }] } });

    const bilan = await reprendreTaches(deps, opts);

    expect(bilan).toMatchObject({ postsReprogrammes: 0, postsRetires: 0 });
    expect(posts[0].scheduledFor).toBe(quand);
    expect(journal.filter((l) => l.contentId)).toEqual([]);
  });

  // Chef d'orchestre (spec 2026-11-19 §3) : le vieux retard repoussé vers l'avant n'est jamais
  // « en retard » ; il bouchait les semaines à venir. Naya le trie maintenant.
  it("vivier : une tâche à venir dont l'échéance est dépassée de plus de 14 jours passe au jugement de Naya", async () => {
    const { deps, t, journal, decider } = base([
      { id: 40, title: "Cartographier les 5 objections", scheduledDate: "2026-11-05", estimatedDuration: 45, priority: 1, dueDate: new Date("2026-10-08T21:59:00Z") },
      { id: 41, title: "Rédiger la promesse centrale", scheduledDate: "2026-11-06", estimatedDuration: 45, priority: 1, dueDate: new Date("2026-10-08T21:59:00Z") },
      { id: 42, title: "Répondre à Karima", scheduledDate: "2026-11-04", estimatedDuration: 10, priority: 2, dueDate: new Date("2026-10-20T21:59:00Z") }, // 6 jours : pas au vivier
      { id: 43, title: "Relancer Paul", source: "relance_prospect", scheduledDate: "2026-11-05", estimatedDuration: 10, dueDate: new Date("2026-09-01T21:59:00Z") }, // dure : jamais
    ], { avis: { taches: [
      { id: 40, action: "abandonner", titre: null, description: null, duree: null, fusionAvec: [], priorite: 3, auPlusTard: null, sousTaches: [], raison: "Plus d'actualité." },
      { id: 41, action: "garder", titre: null, description: null, duree: null, fusionAvec: [], priorite: 1, auPlusTard: "2026-10-30", sousTaches: [], raison: "Toujours utile." },
    ] } });

    await reprendreTaches(deps, opts);

    const vues = (decider.mock.calls[0] as any)[1].taches.map((x: any) => x.id).sort();
    expect(vues).toEqual([40, 41]);
    expect(t.get(40)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(41)!.archivedAt).toBeNull();
    // Gardée : sa nouvelle échéance est celle de Naya (fin de journée à Paris), elle ne revient pas au tri.
    expect(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(t.get(41)!.dueDate)).toBe("2026-10-30");
    expect(t.get(41)!.scheduledDate <= "2026-10-30").toBe(true);
    expect(t.get(42)!.scheduledDate).toBe("2026-11-04");
    expect(t.get(43)!.scheduledDate).toBe("2026-11-05");
    expect(journal.find((l) => l.taskId === 40)?.action).toBe("abandonner");
  });

  it("vivier abandonné : l'échéance périmée part avec l'archive (une annulation ne la renvoie pas au tri) ; pas de report compté", async () => {
    const { deps, t } = base([
      { id: 60, title: "Vieille idée", scheduledDate: "2026-11-05", estimatedDuration: 30, dueDate: new Date("2026-10-08T21:59:00Z"), learnedAdjustmentCount: 0 },
      { id: 61, title: "Autre vieille", scheduledDate: "2026-11-06", estimatedDuration: 30, dueDate: new Date("2026-10-08T21:59:00Z"), learnedAdjustmentCount: 0 },
    ], { avis: { taches: [
      { id: 60, action: "abandonner", titre: null, description: null, duree: null, fusionAvec: [], priorite: 3, auPlusTard: null, sousTaches: [], raison: "x" },
    ] } });
    await reprendreTaches(deps, opts);
    expect(t.get(60)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(60)!.dueDate).toBeNull();
    expect(t.get(61)!.learnedAdjustmentCount).toBe(0);
  });

  it("vivier, gardée sans date de Naya : son échéance périmée est retirée", async () => {
    const { deps, t } = base([
      { id: 50, title: "Lister 8 marques", scheduledDate: "2026-11-05", estimatedDuration: 30, dueDate: new Date("2026-10-08T21:59:00Z") },
    ]);
    await reprendreTaches(deps, opts); // sans avis : tout est gardé
    expect(t.get(50)!.archivedAt).toBeNull();
    expect(t.get(50)!.dueDate).toBeNull();
  });

  it("reprise en cours de journée (« Repartir », rattrapage du matin) : rien n'est posé à une heure passée", async () => {
    const { deps, t } = base([
      { id: 1, title: "Appeler la banque", scheduledDate: "2026-10-23", scheduledTime: "09:00", estimatedDuration: 45 },
      { id: 1070, title: "Tournage Reels — Jeanne", ritualId: 3, scheduledDate: "2026-10-23", scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed" },
    ]);
    deps.getActiveRituals = async () => [{ id: 3, indispensable: true }];

    await reprendreTaches(deps, { userId: "u", aujourdhui: AUJ, cible: AUJ, inclureAujourdhui: false, maintenantMin: 15 * 60 });

    for (const id of [1, 1070]) {
      expect(t.get(id)!.scheduledDate).toBe(AUJ);
      expect(t.get(id)!.scheduledTime >= "15:00").toBe(true);
    }
  });

  describe("ce qui change ou échoue pendant le passage", () => {
    const tournage = (id: number, date: string, x: any = {}) => ({ id, title: "Tournage Reels — Jeanne", ritualId: 3, scheduledDate: date, scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed", ...x });
    /** La contrainte tasks_ritual_date_uq : une occurrence par rituel et par jour, archivées comprises. */
    const avecContrainte = ({ deps, t }: ReturnType<typeof base>) => {
      const ecrire = deps.updateTask;
      deps.updateTask = async (id, p) => {
        const n = { ...t.get(id), ...p };
        if (n.ritualId != null && Array.from(t.values()).some((x) => x.id !== id && x.ritualId === n.ritualId && x.scheduledDate === n.scheduledDate)) {
          throw new Error('duplicate key value violates unique constraint "tasks_ritual_date_uq"');
        }
        return ecrire(id, p);
      };
      deps.occurrenceDuRituel = async (rid, d) => Array.from(t.values()).find((x) => x.ritualId === rid && x.scheduledDate === d);
    };

    it("10 déc. 2026 : le jour visé a déjà son occurrence (archivée) → le rattrapage prend le jour suivant", async () => {
      const b = base([tournage(1, AUJ), tournage(2, DEMAIN, { archivedAt: new Date() }), { id: 9, title: "Appeler la banque", scheduledDate: AUJ, scheduledTime: "10:00", estimatedDuration: 30 }]);
      avecContrainte(b);
      b.deps.getActiveRituals = async () => [{ id: 3, indispensable: true }];
      await reprendreTaches(b.deps, opts);
      expect(b.t.get(1)).toMatchObject({ scheduledDate: "2026-10-28", scheduledTime: "14:00" });
      expect(b.t.get(9)!.scheduledDate).toBe(DEMAIN);
    });

    it("celui qui le suit : même règle", async () => {
      const b = base([tournage(1, AUJ), tournage(2, DEMAIN, { ritualId: 11, title: "Montage — Jeanne" }), tournage(3, "2026-10-28", { ritualId: 11, title: "Montage — Jeanne", completed: true, scheduledTime: "09:00", estimatedDuration: 30 })]);
      avecContrainte(b);
      b.deps.getActiveRituals = async () => [{ id: 3, indispensable: true }, { id: 11, apresRitualId: 3 }];
      await reprendreTaches(b.deps, opts);
      expect(b.t.get(2)!.scheduledDate).toBe("2026-10-29");
    });

    it("une tâche refusée par la base ne fait pas tomber les autres, et le journal ne la dit pas replacée", async () => {
      const b = base([1, 2, 3].map((id) => ({ id, title: `T${id}`, scheduledDate: AUJ, scheduledTime: "10:00", estimatedDuration: 30 })));
      const ecrire = b.deps.updateTask;
      b.deps.updateTask = async (id, p) => { if (id === 2) throw new Error("contrainte"); return ecrire(id, p); };
      await reprendreTaches(b.deps, opts);
      expect([1, 2, 3].map((id) => b.t.get(id)!.scheduledDate)).toEqual([DEMAIN, AUJ, DEMAIN]);
      expect(b.journal.map((l) => l.taskId).sort()).toEqual([1, 3]);
    });

    it("cochée ou déplacée par Jeanne pendant que Naya réfléchit : on n'y touche plus", async () => {
      const b = base([1, 2, 3].map((id) => ({ id, title: `T${id}`, scheduledDate: AUJ, scheduledTime: "10:00", estimatedDuration: 30 })));
      b.deps.decider = async () => {
        b.t.set(1, { ...b.t.get(1), completed: true });
        b.t.set(2, { ...b.t.get(2), scheduledDate: "2026-11-05" });
        return { taches: [{ id: 1, action: "abandonner", raison: "x" }] } as any;
      };
      await reprendreTaches(b.deps, opts);
      expect(b.t.get(1)).toMatchObject({ completed: true, archivedAt: null, scheduledDate: AUJ });
      expect(b.t.get(2)!.scheduledDate).toBe("2026-11-05");
      expect(b.t.get(3)!.scheduledDate).toBe(DEMAIN);
      expect(b.journal.map((l) => l.taskId)).toEqual([3]);
    });

    it("14 déc. 2026 : un post reprogrammé pendant que Naya réfléchit garde sa nouvelle date", async () => {
      const posts: any[] = [{ id: 216, title: "Reel", platform: "instagram", scheduledFor: new Date("2026-10-23T09:00:00Z"), contentStatus: "ready" }];
      const b = base([{ id: 60, title: "Tourner — Reel", contentId: 216, scheduledDate: DEMAIN }], { posts });
      b.deps.deciderPosts = async () => {
        posts[0] = { ...posts[0], scheduledFor: new Date("2026-10-30T10:00:00Z") };
        return { posts: [{ id: 216, action: "retirer", jour: null, raison: "Son moment est passé." }] };
      };
      const bilan = await reprendreTaches(b.deps, opts);
      expect(posts[0].scheduledFor).toEqual(new Date("2026-10-30T10:00:00Z"));
      expect(b.t.get(60)!.archivedAt).toBeNull();
      expect(bilan.postsRetires).toBe(0);
    });

    it("passage interrompu : ce qui a déjà été fait est au journal, donc visible et annulable", async () => {
      const b = base([{ id: 1, title: "T1", scheduledDate: AUJ, scheduledTime: "10:00", estimatedDuration: 30 }]);
      b.deps.fixOverlappingTasks = async () => { throw new Error("base coupée"); };
      await expect(reprendreTaches(b.deps, opts)).rejects.toThrow("base coupée");
      expect(b.journal.map((l) => l.taskId)).toEqual([1]);
      const c = base([tournage(1, AUJ), { id: 2, title: "T2", scheduledDate: AUJ, estimatedDuration: 30 }]);
      c.deps.checkSlotAvailability = async () => { throw new Error("base coupée"); };
      await expect(reprendreTaches(c.deps, opts)).rejects.toThrow("base coupée");
      expect(c.journal.map((l) => [l.taskId, l.action])).toEqual([[1, "perimee"]]);
    });
  });

  it("planification en pause : rien ne bouge", async () => {
    const { deps, t } = base([{ id: 40, title: "x", scheduledDate: AUJ }]);
    deps.getUserPreferences = async () => ({ planningStatus: "paused" });
    await reprendreTaches(deps, opts);
    expect(t.get(40)!.scheduledDate).toBe(AUJ);
  });
});

describe("reprise des tâches du plan", () => {
  const critique = { id: 500, title: "Liste de 30 marques cibles", critique: true, source: "plan_rebours", scheduledDate: AUJ, estimatedDuration: 45, learnedAdjustmentCount: 0, actionData: { planId: 9, noeud: "liste-cibles", cle: "liste-cibles|etape" } };

  it("une tâche critique en retard revient au premier jour ouvré, jamais confiée à l'IA", async () => {
    const { deps, t, journal, decider } = base([critique, { id: 501, title: "Autre", scheduledDate: AUJ, estimatedDuration: 30 }]);
    await reprendreTaches(deps, opts);
    expect(decider).toHaveBeenCalled();
    const vues = (decider.mock.calls[0] as any)[1].taches.map((x: any) => x.id);
    expect(vues).not.toContain(500);
    expect(t.get(500)!.scheduledDate).toBe(DEMAIN);
    expect(t.get(500)!.learnedAdjustmentCount).toBe(0);
    const l = journal.find((x) => x.taskId === 500);
    expect(l).toMatchObject({ action: "critique_remise", raison: "Critique : le reste du plan en dépend. Je la remets en tête du mardi 27 octobre." });
  });

  it("les messages d'après un salon : remis au jour suivant, jamais confiés à l'IA (ni rangés, ni fusionnés)", async () => {
    const salon = { id: 510, title: "Envoyer les messages après Who's Next", source: "salon", type: "outreach", scheduledDate: AUJ, estimatedDuration: 45, learnedAdjustmentCount: 0, actionData: { lien: "/salons/1" } };
    const { deps, t, decider } = base([salon, { id: 501, title: "Autre", scheduledDate: AUJ, estimatedDuration: 30 }]);
    await reprendreTaches(deps, opts);
    expect((decider.mock.calls[0] as any)[1].taches.map((x: any) => x.id)).not.toContain(510);
    expect(t.get(510)!.scheduledDate).toBe(DEMAIN);
    expect(t.get(510)!.archivedAt ?? null).toBeNull();
  });

  it("aucun jour ouvré devant : la tâche critique n'est pas confiée à l'IA", async () => {
    const { deps, t, decider } = base([critique, { id: 501, title: "Autre", scheduledDate: AUJ, estimatedDuration: 30 }]);
    deps.getUserPreferences = async () => ({ planningStatus: "active", workDays: "", workDayStart: "09:00", workDayEnd: "18:00" });
    await reprendreTaches(deps, opts);
    const vues = decider.mock.calls.flatMap((c: any) => c[1].taches.map((x: any) => x.id));
    expect(vues).not.toContain(500);
    expect(t.get(500)!.archivedAt).toBeFalsy();
  });

  it("deuxième matin : la dépendante en retard repasse après la tâche critique", async () => {
    const dep = { id: 503, title: "Engagement", source: "plan_rebours", scheduledDate: AUJ, scheduledTime: "09:00", estimatedDuration: 45, actionData: { planId: 9, noeud: "engagement-marques", cle: "engagement-marques|2026-10-26" } };
    const { deps, journal } = base([critique, dep, { id: 504, title: "Autre", scheduledDate: AUJ, estimatedDuration: 30 }]);
    deps.aretesDependances = async () => [{ taskId: 503, dependsOnTaskId: 500 }];
    deps.cadencesDesPlans = async () => new Map([[9, { echeance: "2027-03-01", cadences: new Map([["engagement-marques", { parSemaine: 2, nom: "Engagement" }]]) }]]);
    await reprendreTaches(deps, opts);
    expect(journal.find((x) => x.taskId === 503)).toMatchObject({ action: "decaler" });
  });

  it("deux matins de suite : même remise, aucune tâche créée", async () => {
    const { deps, t } = base([critique]);
    const createTask = vi.spyOn(deps, "createTask");
    await reprendreTaches(deps, opts);
    t.set(500, { ...t.get(500), scheduledDate: DEMAIN });
    await reprendreTaches(deps, { ...opts, aujourdhui: DEMAIN, cible: "2026-10-28" });
    expect(t.get(500)!.scheduledDate).toBe("2026-10-28");
    expect(createTask).not.toHaveBeenCalled();
    expect(t.get(500)!.archivedAt).toBeFalsy();
  });

  it("sa dépendante prévue avant passe après elle", async () => {
    const { deps, t, journal } = base([critique, { id: 502, title: "Engagement", source: "plan_rebours", scheduledDate: DEMAIN, scheduledTime: "09:00", estimatedDuration: 45, actionData: { planId: 9, noeud: "engagement-marques", cle: "engagement-marques|2026-10-27" } }]);
    deps.aretesDependances = async () => [{ taskId: 502, dependsOnTaskId: 500 }];
    await reprendreTaches(deps, opts);
    expect(t.get(502)!.scheduledDate >= t.get(500)!.scheduledDate).toBe(true);
    if (t.get(502)!.scheduledDate === t.get(500)!.scheduledDate && t.get(502)!.scheduledTime && t.get(500)!.scheduledTime) {
      expect(t.get(502)!.scheduledTime >= t.get(500)!.scheduledTime).toBe(true);
    }
    expect(journal.find((x) => x.taskId === 502)).toMatchObject({ action: "decaler", raison: "Elle dépend de « Liste de 30 marques cibles » : elle passe après." });
  });
});

describe("rattrapage d'une cadence du plan", () => {
  const occ = (id: number, jour: string) => ({ id, title: "Engagement", source: "plan_rebours", scheduledDate: jour, estimatedDuration: 45, actionData: { planId: 9, noeud: "engagement-marques", cle: `engagement-marques|${jour}` } });
  const cadences = (deps: DepsReprise) => {
    deps.cadencesDesPlans = async () => new Map([[9, { echeance: "2027-03-01", cadences: new Map([["engagement-marques", { parSemaine: 2, nom: "Engagement" }]]) }]]);
    deps.suggererEcheance = vi.fn(async () => {});
  };

  it("5 occurrences manquées d'un levier : étalées, aucune le même jour, aucune après la fin de journée", async () => {
    const { deps, t, journal, decider } = base(["2026-10-19", "2026-10-20", "2026-10-22", "2026-10-23", AUJ].map((j, i) => occ(600 + i, j)));
    cadences(deps);
    await reprendreTaches(deps, opts);
    expect(decider).not.toHaveBeenCalled();
    const lignes = journal.filter((l) => l.action === "rattrapage");
    expect(lignes).toHaveLength(5);
    expect(lignes[0].raison).toBe("Retard de « Engagement » réparti sur les semaines qui viennent.");
    const jours = lignes.map((l) => t.get(l.taskId)!.scheduledDate);
    expect(new Set(jours).size).toBe(5);
    for (const j of jours) expect(j >= DEMAIN && j <= "2026-11-16").toBe(true);
    for (const l of lignes) { const x = t.get(l.taskId)!; if (x.scheduledEndTime) expect(x.scheduledEndTime <= "18:00").toBe(true); }
  });

  it("surplus : archivé, ligne retard_hors_delai, suggererEcheance appelé avec la date repoussée", async () => {
    const jours = ["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09", "2026-10-12", "2026-10-13", "2026-10-14"];
    const { deps, t, journal } = base(jours.map((j, i) => occ(700 + i, j)));
    cadences(deps);
    await reprendreTaches(deps, opts);
    const hors = journal.filter((l) => l.action === "retard_hors_delai");
    expect(hors).toHaveLength(2);
    expect(hors[0].raison).toBe("Ne tient pas sans surcharger tes semaines : je te propose de repousser l'échéance.");
    for (const l of hors) expect(t.get(l.taskId)!.archivedAt).toBeInstanceOf(Date);
    expect(deps.suggererEcheance).toHaveBeenCalledWith(9, "2027-03-08");
  });

  it("plan introuvable : la tâche suit la reprise ordinaire", async () => {
    const { deps, decider } = base([occ(800, AUJ)]);
    deps.cadencesDesPlans = async () => new Map();
    await reprendreTaches(deps, opts);
    expect(decider).toHaveBeenCalled();
  });
});

describe("ce que Naya reçoit des tâches faites", () => {
  it("rien de la vie perso ; les autres, avec ou sans source, restent", async () => {
    const faite = (id: number, title: string, source: string | null) => ({ id, title, source, completed: true, scheduledDate: "2026-10-23" });
    const { deps, decider } = base([
      { id: 1, title: "À reprendre", scheduledDate: AUJ, estimatedDuration: 30 },
      faite(2, "Courses", "vie_perso"), faite(3, "Envoyer le devis", "manual"), faite(4, "Ranger les visuels", null),
    ]);
    await reprendreTaches(deps, opts);
    expect((decider.mock.calls[0] as any)[1].faitesRecemment).toEqual(["Envoyer le devis", "Ranger les visuels"]);
  });
});

describe("annulerReprise", () => {
  function depsAnnul(ligne: any, taches: Record<number, any>) {
    const t = new Map<number, any>(Object.entries(taches).map(([k, v]) => [Number(k), v]));
    return {
      t,
      deps: {
        getReprise: async () => ligne,
        marquerRepriseAnnulee: vi.fn(async () => {}),
        getTask: async (id: number) => t.get(id),
        updateTask: async (id: number, p: any) => { t.set(id, { ...t.get(id), ...p }); },
        fixOverlappingTasks: vi.fn(async () => 0),
      },
    };
  }

  it("défaire un découpage : les sous-tâches non faites s'archivent, l'originale revient", async () => {
    const { deps, t } = depsAnnul(
      { id: 1, taskId: 10, action: "decouper", annuleeAt: null, avant: { title: "Refaire le site" }, apres: { scheduledDate: "2026-10-28", creees: [1000, 1001] } },
      { 10: { userId: "u", archivedAt: new Date() }, 1000: { userId: "u", completed: false }, 1001: { userId: "u", completed: true } },
    );
    expect(await annulerReprise(deps, "u", 1, AUJ)).toBe(true);
    expect(t.get(10)).toMatchObject({ archivedAt: null, scheduledDate: "2026-10-28" });
    expect(t.get(1000)!.archivedAt).toBeInstanceOf(Date);
    expect(t.get(1001)!.archivedAt).toBeUndefined(); // faite : on n'y touche pas
    expect(deps.marquerRepriseAnnulee).toHaveBeenCalled();
  });

  it("restaurer une tâche abandonnée la remet au plus tôt aujourd'hui", async () => {
    const { deps, t } = depsAnnul(
      { id: 2, taskId: 32, action: "abandonner", annuleeAt: null, avant: { scheduledDate: "2026-07-01" }, apres: {} },
      { 32: { userId: "u", archivedAt: new Date() } },
    );
    await annulerReprise(deps, "u", 2, AUJ);
    expect(t.get(32)).toMatchObject({ archivedAt: null, scheduledDate: AUJ, scheduledTime: null });
  });

  it("créneau régulier : il revient au premier jour qui n'a pas déjà le sien", async () => {
    const { deps, t } = depsAnnul(
      { id: 2, taskId: 32, action: "perimee", annuleeAt: null, avant: { scheduledDate: "2026-10-23" }, apres: {} },
      { 32: { id: 32, userId: "u", ritualId: 5, scheduledDate: "2026-10-23", archivedAt: new Date() } },
    );
    const occurrenceDuRituel = async (_r: number, d: string) => (d <= DEMAIN ? { id: 40 } : undefined);
    await annulerReprise({ ...deps, occurrenceDuRituel }, "u", 2, AUJ);
    expect(t.get(32)).toMatchObject({ archivedAt: null, scheduledDate: "2026-10-28" });
  });

  it("défaire une reformulation rend le titre d'origine", async () => {
    const { deps, t } = depsAnnul(
      { id: 3, taskId: 5, action: "reformuler", annuleeAt: null, avant: { title: "Ancien", description: "d", estimatedDuration: 45 }, apres: { title: "Nouveau" } },
      { 5: { userId: "u", title: "Nouveau" } },
    );
    await annulerReprise(deps, "u", 3, AUJ);
    expect(t.get(5)).toMatchObject({ title: "Ancien", description: "d", estimatedDuration: 45 });
  });

  it("restaurer un post retiré : il revient demain à son heure, ses étapes avec lui", async () => {
    const { deps, t } = depsAnnul(
      { id: 6, taskId: null, contentId: 199, action: "post_retire", annuleeAt: null, avant: { scheduledFor: "2026-10-19T09:00:00.000Z" }, apres: { tachesArchivees: [60] } },
      { 60: { userId: "u", archivedAt: new Date() } },
    );
    const posts: Record<number, any> = { 199: {} };
    (deps as any).updateContent = async (id: number, p: any) => Object.assign(posts[id], p);
    expect(await annulerReprise(deps, "u", 6, AUJ)).toBe(true);
    expect(posts[199].scheduledFor.toISOString()).toBe("2026-10-27T10:00:00.000Z"); // 11 h à Paris, le 27
    expect(t.get(60)).toMatchObject({ archivedAt: null, scheduledDate: AUJ });
  });

  it("restaurer un post retiré dont la date est encore à venir (bascule du budget) : il revient à sa date", async () => {
    const { deps } = depsAnnul(
      { id: 7, taskId: null, contentId: 200, action: "post_retire", annuleeAt: null, avant: { scheduledFor: "2026-11-05T09:00:00.000Z" }, apres: { tachesArchivees: [] } },
      {},
    );
    const posts: Record<number, any> = { 200: {} };
    (deps as any).updateContent = async (id: number, p: any) => Object.assign(posts[id], p);
    expect(await annulerReprise(deps, "u", 7, AUJ)).toBe(true);
    expect(posts[200].scheduledFor.toISOString()).toBe("2026-11-05T09:00:00.000Z");
  });

  it("restaurer un post retiré dont le sujet a déjà été réécrit : refusé (pas de doublon)", async () => {
    const { deps } = depsAnnul(
      { id: 8, taskId: null, contentId: 201, action: "post_retire", annuleeAt: null, avant: { scheduledFor: "2026-11-05T09:00:00.000Z" }, apres: { tachesArchivees: [] } },
      {},
    );
    const posts: Record<number, any> = { 201: {} };
    (deps as any).updateContent = async (id: number, p: any) => Object.assign(posts[id], p);
    (deps as any).sujetDejaPrevu = async () => true;
    expect(await annulerReprise(deps, "u", 8, AUJ)).toBe(false);
    expect(posts[201].scheduledFor).toBeUndefined();
  });

  it("un simple replacement, ou une ligne déjà annulée, ne se défait pas", async () => {
    expect(await annulerReprise(depsAnnul({ id: 4, action: "replacer", annuleeAt: null }, {}).deps, "u", 4, AUJ)).toBe(false);
    expect(await annulerReprise(depsAnnul({ id: 5, action: "abandonner", annuleeAt: new Date() }, {}).deps, "u", 5, AUJ)).toBe(false);
  });
});

describe("annuler un rattrapage", () => {
  it("défaire un rattrapage archive la tâche", async () => {
    const updateTask = vi.fn(async () => ({}));
    const ok = await annulerReprise({
      getReprise: async () => ({ id: 1, action: "rattrapage", taskId: 42, avant: { scheduledDate: AUJ }, apres: { scheduledDate: DEMAIN }, annuleeAt: null } as any),
      marquerRepriseAnnulee: async () => {}, getTask: async () => ({}), updateTask, fixOverlappingTasks: async () => 0,
    }, "u", 1, AUJ);
    expect(ok).toBe(true);
    expect(updateTask).toHaveBeenCalledWith(42, { archivedAt: expect.any(Date) });
  });
});

describe("annuler une avance de la frise", () => {
  const ligne = { id: 1, action: "phase_avancee", taskId: null, contentId: null, avant: { title: "Phase 2", etapes: [{ id: 101, status: "unlocked", completedAt: null, activatedAt: null }] }, apres: { title: "Phase 3" }, annuleeAt: null };
  const base2 = () => ({ getReprise: async () => ligne as any, marquerRepriseAnnulee: vi.fn(async () => {}), getTask: async () => ({}), updateTask: vi.fn(async () => ({})), fixOverlappingTasks: async () => 0 });
  it("rétablit les étapes d'avant", async () => {
    const d = { ...base2(), retablirEtapes: vi.fn(async () => {}) };
    expect(await annulerReprise(d, "u", 1, AUJ)).toBe(true);
    expect(d.retablirEtapes).toHaveBeenCalledWith("u", ligne.avant.etapes);
    expect(d.marquerRepriseAnnulee).toHaveBeenCalled();
  });
  it("sans moyen de rétablir : ne se défait pas", async () => {
    expect(await annulerReprise(base2(), "u", 1, AUJ)).toBe(false);
  });
});

describe("vueReprises", () => {
  it("sépare les changements des simples replacements et montre l'ancien titre", () => {
    const v = vueReprises([
      { id: 1, action: "reformuler", raison: "Plus clair.", avant: { title: "Site" }, apres: { title: "Rédiger l'accueil du site", scheduledDate: DEMAIN }, annuleeAt: null },
      { id: 2, action: "replacer", raison: "", avant: { title: "Appeler" }, apres: { title: "Appeler", scheduledDate: DEMAIN }, annuleeAt: null },
      { id: 3, action: "abandonner", raison: "Dépassée.", avant: { title: "Vieux" }, apres: { title: "Vieux", scheduledDate: AUJ, archive: true }, annuleeAt: null },
    ] as any);
    expect(v.changements.map((c) => [c.id, c.titreAvant, c.jour, c.annulable])).toEqual([[1, "Site", DEMAIN, true], [3, null, null, true]]);
    expect(v.replacees.map((c) => [c.id, c.annulable])).toEqual([[2, false]]);
  });
  it("une tâche critique remise ne s'annule pas ; un décalage, si", () => {
    const v = vueReprises([
      { id: 4, action: "critique_remise", raison: "Critique.", avant: { title: "Liste" }, apres: { title: "Liste", scheduledDate: DEMAIN }, annuleeAt: null },
      { id: 5, action: "decaler", raison: "Après.", avant: { title: "Eng" }, apres: { title: "Eng", scheduledDate: DEMAIN }, annuleeAt: null },
    ] as any);
    expect(v.changements.map((c) => [c.id, c.annulable])).toEqual([[4, false], [5, true]]);
  });
});

describe("reprendreTaches : demi-journée", () => {
  const demi = (deps: DepsReprise, dayType = "half-am") => { deps.getDayAvailabilityRange = async () => [{ date: DEMAIN, dayType }] as any; };
  const fin = (x: any) => Number(x.scheduledTime.slice(0, 2)) * 60 + Number(x.scheduledTime.slice(3)) + x.estimatedDuration;

  it("matin seulement : les tâches reprises tiennent avant le déjeuner, les autres passent au jour suivant", async () => {
    const { deps, t } = base([1, 2, 3, 4, 5].map((id) => ({ id, title: `T${id}`, scheduledDate: AUJ, estimatedDuration: 60 })));
    demi(deps);
    await reprendreTaches(deps, opts);
    const demain = [...t.values()].filter((x) => x.scheduledDate === DEMAIN);
    expect(demain.length).toBeGreaterThan(0);
    for (const x of demain) expect(fin(x), x.scheduledTime).toBeLessThanOrEqual(720);
    expect([...t.values()].some((x) => x.scheduledDate > DEMAIN)).toBe(true);
  });

  it("la base décale l'heure dans la moitié fermée : ce jour-là n'a pas la place", async () => {
    const { deps, t } = base([{ id: 1, title: "T1", scheduledDate: AUJ, estimatedDuration: 60 }]);
    demi(deps);
    deps.checkSlotAvailability = async (_u: string, j: string) => (j === DEMAIN ? { available: false, nextAvailableTime: "14:00" } : { available: true });
    await reprendreTaches(deps, opts);
    expect(t.get(1)).toMatchObject({ scheduledDate: "2026-10-28", scheduledTime: "09:00" });
  });

  it("un créneau indispensable de l'après-midi revient le matin de la demi-journée", async () => {
    const { deps, t } = base([{ id: 1070, title: "Tournage Reels — Jeanne", ritualId: 3, scheduledDate: AUJ, scheduledTime: "14:00", estimatedDuration: 90, schedulingMode: "fixed" }]);
    demi(deps);
    deps.getActiveRituals = async () => [{ id: 3, indispensable: true }] as any;
    await reprendreTaches(deps, opts);
    expect(t.get(1070)).toMatchObject({ scheduledDate: DEMAIN, scheduledTime: "09:00", scheduledEndTime: "10:30" });
  });

  it("le plafond du jour suit la demi-journée", () => {
    const p = { workDayStart: "10:00", workDayEnd: "18:00", lunchBreakStart: "12:00", lunchBreakEnd: "14:00" };
    expect(plafondDeLaJournee(p, "half-am")).toBeLessThan(plafondDeLaJournee(p));
    expect(plafondDeLaJournee(p, "full")).toBe(plafondDeLaJournee(p));
  });
});
