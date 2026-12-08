import { describe, it, expect, vi } from "vitest";
import { placerTachesProductionPosts } from "../campagne/placement";

const post = (id: number, jour: string, over: any = {}) => ({
  id, userId: "u", projectId: 9, campaignId: 3, title: `Post ${id}`, postFormat: "feed_image", contentType: "post",
  autoPost: false, scheduledFor: new Date(`${jour}T09:00:00`), publishedAt: null, postStatus: "pending",
  contentStatus: "idea", consigne: null, createdAt: new Date("2026-10-01T10:00:00Z"), ...over,
});

function fabrique(posts: any[], over: any = {}) {
  let n = 1000;
  return {
    getUserPreferences: vi.fn(async () => ({ workDays: "mon,tue,wed,thu,fri" })),
    getDayAvailabilityRange: vi.fn(async () => []),
    getTasksInRange: vi.fn(async () => [] as any[]),
    checkSlotAvailability: vi.fn(async () => ({ available: true })),
    createTask: vi.fn(async (t: any) => ({ id: ++n, ...t })),
    updateTask: vi.fn(async (id: number, p: any) => ({ id, ...p })),
    getPostsEntre: vi.fn(async () => posts),
    getTachesAtelier: vi.fn(async () => [] as any[]),
    getTasksForContents: vi.fn(async () => [] as any[]),
    ...over,
  };
}
const creees = (deps: any) => deps.createTask.mock.calls.map(([t]: any[]) => t);
const resume = (deps: any) => creees(deps).map((t: any) => `${t.scheduledDate} ${t.estimatedDuration} ${t.title}`);

describe("placerTachesProductionPosts — l'atelier de la semaine", () => {
  it("une semaine de posts : un atelier et une validation, plus aucune tâche par post", async () => {
    const posts = [post(1, "2026-10-22"), post(2, "2026-10-23"), post(3, "2026-10-23", { postFormat: "text" })];
    const deps = fabrique(posts);
    const r = await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    expect(resume(deps)).toEqual([
      "2026-10-19 40 Atelier contenu — semaine du 19 oct.",
      "2026-10-20 11 Valider la semaine — 19 oct.",
    ]);
    const [atelier, validation] = creees(deps);
    expect(atelier).toMatchObject({
      userId: "u", type: "content", taskType: "atelier_contenu", completed: false, canBeFragmented: false,
      actionData: { semaine: "2026-10-19", partie: 1, parties: 1, echeance: "2026-10-21", lien: "/atelier?semaine=2026-10-19" },
    });
    expect(atelier.contentId).toBeUndefined();
    expect(atelier.scheduledTime).toBe("09:00");
    expect(validation).toMatchObject({ taskType: "atelier_validation", actionData: { semaine: "2026-10-19", echeance: "2026-10-21", lien: "/atelier?semaine=2026-10-19" } });
    expect(r.creees).toBe(2);
    expect(deps.getTachesAtelier).toHaveBeenCalledWith("u", "2026-10-19");
  });

  it("une déclinaison ne pèse que 5 minutes dans l'atelier (on reprend la source, on ne recrée pas)", async () => {
    const posts = [post(1, "2026-10-22", { postFormat: "carousel" }), post(2, "2026-10-23", { postFormat: "carousel", sourceId: 1 })];
    const deps = fabrique(posts);
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    expect(creees(deps).find((t: any) => t.taskType === "atelier_contenu").estimatedDuration).toBe(35);
  });

  it("deux semaines → deux ateliers", async () => {
    const posts = [post(1, "2026-10-22"), post(2, "2026-10-28")];
    const deps = fabrique(posts);
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    expect(creees(deps).filter((t: any) => t.taskType === "atelier_contenu").map((t: any) => t.actionData.semaine))
      .toEqual(["2026-10-19", "2026-10-26"]);
  });

  it("au-delà de 90 minutes : l'atelier est découpé en parties numérotées", async () => {
    const posts = [1, 2, 3, 4].map((i) => post(i, "2026-10-23", { postFormat: "carousel" }));
    const deps = fabrique(posts);
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    expect(resume(deps)).toEqual([
      "2026-10-20 90 Atelier contenu — semaine du 19 oct. (1/2)",
      "2026-10-21 30 Atelier contenu — semaine du 19 oct. (2/2)",
      "2026-10-22 13 Valider la semaine — 19 oct.",
    ]);
  });

  it("idempotent : un atelier déjà posé et à la bonne durée n'est ni recréé ni modifié", async () => {
    const posts = [post(1, "2026-10-22")];
    const existant = { id: 7, taskType: "atelier_contenu", completed: false, estimatedDuration: 15, title: "Atelier contenu — semaine du 19 oct.", scheduledTime: "09:00", actionData: { semaine: "2026-10-19", partie: 1, parties: 1, echeance: "2026-10-21", lien: "/atelier?semaine=2026-10-19" } };
    const validation = { id: 8, taskType: "atelier_validation", completed: false, estimatedDuration: 7, title: "Valider la semaine — 19 oct.", actionData: { semaine: "2026-10-19", echeance: "2026-10-21", lien: "/atelier?semaine=2026-10-19" } };
    const deps = fabrique(posts, { getTachesAtelier: vi.fn(async () => [existant, validation]) });
    const r = await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    expect(deps.createTask).not.toHaveBeenCalled();
    expect(deps.updateTask).not.toHaveBeenCalled();
    expect(r.creees).toBe(0);
  });

  it("un post ajouté avant l'atelier en allonge la durée (et celle de la validation)", async () => {
    const posts = [post(1, "2026-10-22"), post(2, "2026-10-23")];
    const existant = { id: 7, taskType: "atelier_contenu", completed: false, estimatedDuration: 15, title: "Atelier contenu — semaine du 19 oct.", scheduledTime: "10:00", actionData: { semaine: "2026-10-19", partie: 1, parties: 1, echeance: "2026-10-21" } };
    const validation = { id: 8, taskType: "atelier_validation", completed: false, estimatedDuration: 7, title: "Valider la semaine — 19 oct.", scheduledTime: null, actionData: { semaine: "2026-10-19", echeance: "2026-10-21" } };
    const deps = fabrique(posts, { getTachesAtelier: vi.fn(async () => [existant, validation]) });
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    expect(deps.createTask).not.toHaveBeenCalled();
    expect(deps.updateTask).toHaveBeenCalledWith(7, expect.objectContaining({ estimatedDuration: 30, scheduledEndTime: "10:30" }));
    expect(deps.updateTask).toHaveBeenCalledWith(8, expect.objectContaining({ estimatedDuration: 9 }));
  });

  it("l'échéance avance (post ajouté plus tôt) : l'atelier et la validation non faits reviennent avant elle", async () => {
    const posts = [post(1, "2026-10-19"), post(2, "2026-10-22")];
    const existant = { id: 7, taskType: "atelier_contenu", completed: false, estimatedDuration: 15, scheduledDate: "2026-10-19", scheduledTime: "09:00", title: "Atelier contenu — semaine du 19 oct.", actionData: { semaine: "2026-10-19", partie: 1, parties: 1, echeance: "2026-10-21", lien: "/atelier?semaine=2026-10-19" } };
    const validation = { id: 8, taskType: "atelier_validation", completed: false, estimatedDuration: 7, scheduledDate: "2026-10-20", scheduledTime: "09:00", title: "Valider la semaine — 19 oct.", actionData: { semaine: "2026-10-19", echeance: "2026-10-21", lien: "/atelier?semaine=2026-10-19" } };
    const deps = fabrique(posts, { getTachesAtelier: vi.fn(async () => [existant, validation]) });
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    // Premier post lundi 19 → échéance vendredi 16 ; atelier 3 jours travaillés avant = mercredi 14.
    expect(deps.updateTask).toHaveBeenCalledWith(7, expect.objectContaining({ scheduledDate: "2026-10-14", scheduledTime: null, scheduledEndTime: null }));
    expect(deps.updateTask).toHaveBeenCalledWith(8, expect.objectContaining({ scheduledDate: "2026-10-15", scheduledTime: null }));
  });

  it("atelier déjà fait : un post créé après lui ouvre un atelier de rattrapage, sans validation", async () => {
    const posts = [post(1, "2026-10-22", { contentStatus: "ready" }), post(2, "2026-10-23", { createdAt: new Date("2026-10-19T15:00:00Z") })];
    const fait = { id: 7, taskType: "atelier_contenu", completed: true, completedAt: new Date("2026-10-19T11:00:00Z"), estimatedDuration: 15, actionData: { semaine: "2026-10-19", partie: 1, parties: 1 } };
    const deps = fabrique(posts, { getTachesAtelier: vi.fn(async () => [fait]) });
    await placerTachesProductionPosts(deps, { userId: "u", posts: [posts[1]], aujourdhui: "2026-10-20" });
    expect(resume(deps)).toEqual(["2026-10-20 15 Atelier contenu — semaine du 19 oct. (rattrapage)"]);
    expect(creees(deps)[0].actionData).toMatchObject({ semaine: "2026-10-19", rattrapage: true, echeance: "2026-10-22", lien: "/atelier?semaine=2026-10-19" });
  });

  it("atelier déjà fait : un post non validé mais déjà là avant ne relance rien", async () => {
    const posts = [post(1, "2026-10-22")];
    const fait = { id: 7, taskType: "atelier_contenu", completed: true, completedAt: new Date("2026-10-19T11:00:00Z"), actionData: { semaine: "2026-10-19" } };
    const deps = fabrique(posts, { getTachesAtelier: vi.fn(async () => [fait]) });
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-20" });
    expect(deps.createTask).not.toHaveBeenCalled();
  });

  it("posts validés, programmés ou publiés : pas d'atelier", async () => {
    const posts = [post(1, "2026-10-22", { contentStatus: "ready" }), post(2, "2026-10-22", { autoPost: true }), post(3, "2026-10-22", { postStatus: "posted" })];
    const deps = fabrique(posts);
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    expect(deps.createTask).not.toHaveBeenCalled();
  });

  it("un post qui suit encore l'ancien parcours (étape d'écran non faite) n'entre pas dans l'atelier", async () => {
    const posts = [post(1, "2026-10-22"), post(2, "2026-10-22")];
    const liees = [{ contentId: 1, title: "Rédiger le texte — Post 1", completed: false, archivedAt: null }];
    const deps = fabrique(posts, { getTasksForContents: vi.fn(async () => liees) });
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    expect(resume(deps)[0]).toBe("2026-10-19 15 Atelier contenu — semaine du 19 oct.");
  });

  it("seulement des posts manuels (hors campagne) : pas d'atelier ; avec un post de campagne, ils comptent", async () => {
    const manuels = [post(1, "2026-10-22", { campaignId: null })];
    const d1 = fabrique(manuels);
    await placerTachesProductionPosts(d1, { userId: "u", posts: manuels, aujourdhui: "2026-10-14" });
    expect(d1.createTask).not.toHaveBeenCalled();

    const mixtes = [...manuels, post(2, "2026-10-23")];
    const d2 = fabrique(mixtes);
    await placerTachesProductionPosts(d2, { userId: "u", posts: [mixtes[1]], aujourdhui: "2026-10-14" });
    expect(resume(d2)[0]).toBe("2026-10-19 30 Atelier contenu — semaine du 19 oct.");
  });

  it("posts proposés pour la présence (hors campagne) : ils ouvrent l'atelier, le jour même s'ils sont pour demain", async () => {
    const proposes = [post(1, "2026-10-15", { campaignId: null, origine: "presence", consigne: "Idée", postFormat: "text" })];
    const deps = fabrique(proposes);
    await placerTachesProductionPosts(deps, { userId: "u", posts: proposes, aujourdhui: "2026-10-14" });
    expect(resume(deps)).toEqual(["2026-10-14 10 Atelier contenu — semaine du 12 oct."]);
  });

  it("vidéo : Tourner et Monter restent des tâches du post, jamais avant l'atelier ; pas de doublon au 2e passage", async () => {
    const posts = [post(1, "2026-10-23", { postFormat: "reel" })];
    const deps = fabrique(posts);
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    const t = creees(deps);
    expect(t.map((x: any) => `${x.scheduledDate} ${x.title}`)).toEqual([
      "2026-10-20 Atelier contenu — semaine du 19 oct.",
      "2026-10-21 Valider la semaine — 19 oct.",
      "2026-10-20 Tourner — Post 1",
      "2026-10-21 Monter — Post 1",
    ]);
    expect(t[2]).toMatchObject({ contentId: 1, type: "content", source: "campaign" });

    const deps2 = fabrique(posts, {
      getTasksForContents: vi.fn(async () => [{ contentId: 1, title: "Tourner — Post 1", completed: false }, { contentId: 1, title: "Monter — Post 1", completed: false }]),
    });
    await placerTachesProductionPosts(deps2, { userId: "u", posts, aujourdhui: "2026-10-14" });
    expect(creees(deps2).map((x: any) => x.title).filter((x: string) => !x.startsWith("Atelier") && !x.startsWith("Valider"))).toEqual([]);
  });

  it("un post passé ou sans date : rien", async () => {
    const posts = [post(1, "2026-10-01")];
    const deps = fabrique(posts);
    const r = await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    expect(r.creees).toBe(0);
    expect(deps.getPostsEntre).not.toHaveBeenCalled();
  });
});

describe("journées pleines (1er déc. 2026 : atelier posé à 21 h 15)", () => {
  it("aucune journée n'a la place : l'atelier garde son jour mais sans heure, jamais après la fin de journée", async () => {
    const posts = [post(1, "2026-10-22"), post(2, "2026-10-23")];
    // Du lundi au vendredi, 9 h – 18 h remplies, plus un créneau du soir à 20 h.
    const pleines = ["2026-10-14", "2026-10-15", "2026-10-16", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"]
      .flatMap((d) => [
        { scheduledDate: d, scheduledTime: "09:00", estimatedDuration: 165 },
        { scheduledDate: d, scheduledTime: "13:00", estimatedDuration: 285 },
        { scheduledDate: d, scheduledTime: "20:00", estimatedDuration: 60 },
      ]);
    const deps = fabrique(posts, { getTasksInRange: vi.fn(async () => pleines) });
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    const taches = creees(deps);
    expect(taches.length).toBeGreaterThan(0);
    for (const t of taches) {
      expect(t.scheduledTime).toBeNull();
      expect(t.scheduledEndTime).toBeNull();
    }
  });

  it("la base décale l'heure au-delà de la fin de journée : pas d'heure plutôt qu'une tâche le soir", async () => {
    const posts = [post(1, "2026-10-22")];
    const deps = fabrique(posts, { checkSlotAvailability: vi.fn(async () => ({ available: false, nextAvailableTime: "21:15" })) });
    await placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" });
    for (const t of creees(deps)) expect(t.scheduledTime).toBeNull();
  });
});

describe("placements simultanés (double clic, remplacement pendant le passage du matin)", () => {
  it("deux placements en même temps pour la même utilisatrice ne créent qu'un atelier", async () => {
    const posts = [post(1, "2026-10-22")];
    const base: any[] = [];
    const deps = fabrique(posts, {
      getTachesAtelier: vi.fn(async () => { await new Promise((r) => setTimeout(r, 5)); return base.filter((t) => !t.archivedAt); }),
      createTask: vi.fn(async (t: any) => { await new Promise((r) => setTimeout(r, 5)); const c = { id: base.length + 1, ...t }; base.push(c); return c; }),
    });
    await Promise.all([
      placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" }),
      placerTachesProductionPosts(deps, { userId: "u", posts, aujourdhui: "2026-10-14" }),
    ]);
    expect(base.filter((t) => t.taskType === "atelier_contenu")).toHaveLength(1);
  });
});

describe("l'article de la semaine dans l'atelier (chantier D)", () => {
  it("un article ouvre un atelier et compte 20 min de relecture", async () => {
    const { ouvreUnAtelier, dureeAtelierDuPost } = await import("./placement");
    expect(ouvreUnAtelier({ campaignId: null, origine: "article" } as any)).toBe(true);
    expect(ouvreUnAtelier({ campaignId: null, origine: null } as any)).toBe(false);
    expect(dureeAtelierDuPost({ origine: "article", sourceId: 5, postFormat: "article" } as any)).toBe(20);
  });
});
