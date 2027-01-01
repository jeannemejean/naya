import { beforeEach, describe, expect, it } from "vitest";
import type { ReelEdito } from "@shared/schema";
import { fauxMetricool, type OptionsFaux } from "../../metricool/envoi/faux-metricool";
import { reseauxDesMarques } from "../../metricool/envoi/api";
import { annulerReel, passageReels, suivreReel, validerReel, type DepsDepart } from "./envoi";
import { reel } from "./faux-reel";

const a = (h: string, jour = "2027-01-05") => new Date(`${jour}T${h}:00+01:00`);
const MIN = 60_000;
const morceaux = [1, 2, 3, 4].map((n) => ({ rang: n, audioId: `a${n}`, titre: `T${n}`, artiste: `A${n}`, explicite: false }));

function monde(o: { faux?: OptionsFaux; direct?: boolean; actif?: boolean; marques?: any[]; top?: any } = {}) {
  const faux = fauxMetricool({ marques: { "1": { nom: "Agence", reseaux: ["instagram", "linkedin"], champs: { instagramConnectionType: "FACEBOOK_LOGIN" } } }, ...o.faux });
  const m = {
    faux, maintenant: a("08:10"), reels: new Map<number, ReelEdito>(), sujets: new Map<number, any>(), taches: [] as { id: number; message: string }[], prises: [] as Date[],
    direct: o.direct ?? false,
    poser(id: number, r: Partial<ReelEdito> = {}) {
      m.reels.set(id, reel({
        id, sujetId: id * 10, etat: "a_regarder", mediaId: id, versionTexte: 1, versionVideo: 1, videoLe: a("07:40"), legende: `Légende ${id}.\n\n@marque${id}\n\n#ReadingRoom`,
        texte: { titre: `TITRE ${id}`, sousTitre: "M", pages: ["Une."], fin: { formule: "FIN.", lignes: ["JMD"] } }, comptes: [{ nom: "M", compte: `marque${id}`, vu: true }, { nom: "X", compte: "pasvu", vu: false }], ...r,
      }));
      m.sujets.set(id * 10, { id: id * 10, rang: id, etat: r.etat === "valide" ? "valide" : "a_relire", jour: "2027-01-05" });
    },
  };
  const maj = async (id: number, _u: string, patch: Partial<ReelEdito>) => { const n = { ...m.reels.get(id)!, ...patch, updatedAt: m.maintenant }; m.reels.set(id, n); return n; };
  const cx = { jeton: "j", mcUserId: "42", marques: o.marques ?? [{ blogId: "1", nom: "Agence", projectId: 15 }] };
  const d: DepsDepart = {
    metricool: {
      f: faux.f, actif: () => o.actif !== false, connexion: async () => cx,
      profils: async () => { const r = await reseauxDesMarques("j", "42", faux.f); return r.ok ? r.parMarque : null; },
      comptes: async () => { const r = await reseauxDesMarques("j", "42", faux.f); return r.ok ? r.comptes : null; },
      top: async () => o.top ?? { jour: "2027-01-05", morceaux },
      musiquesRecentes: async () => new Set(Array.from(m.reels.values()).filter((r) => r.etat === "valide").flatMap((r) => r.envoiMetricool?.musique?.audioId ?? [])),
    },
    maintenant: () => m.maintenant, direct: () => m.direct,
    reel: async (_u, id) => m.reels.get(id) ?? null,
    ouverts: async () => Array.from(m.reels.values()).filter((r) => r.etat !== "publie" && r.etat !== "arrete").map((r) => ({ r, s: m.sujets.get(r.sujetId) })),
    maj, async verrouiller(id, u, patch) { const r = m.reels.get(id)!; return r.postStatus === "uploading" || !["a_regarder", "valide"].includes(r.etat) ? null : maj(id, u, patch); },
    video: async (_u, id) => `https://m/${id}.mp4`,
    sujet: async (id, etat) => { m.sujets.set(id, { ...m.sujets.get(id), etat }); },
    occupees: async () => [...m.prises, ...Array.from(m.reels.values()).filter((r) => r.etat === "valide").flatMap((r) => r.prevuLe ?? [])],
    signaler: async (_u, r, message) => { m.taches = [...m.taches.filter((t) => t.id !== r.id), { id: r.id, message }]; },
    apaiser: async (_u, r) => { m.taches = m.taches.filter((t) => t.id !== r.id); },
  };
  return Object.assign(m, { d, r: (id: number) => m.reels.get(id)!, s: (id: number) => m.sujets.get(id * 10).etat, mc: () => Array.from(faux.posts.values()), ecritures: () => faux.appels.filter((x) => x.methode !== "GET").map((x) => x.methode) });
}
let m: ReturnType<typeof monde>;
beforeEach(() => { m = monde(); [1, 2, 3].forEach((n) => m.poser(n)); });

describe("valider un Reel", () => {
  it("part en Reel d'essai, en brouillon, avec sa couverture, sa musique et les seuls comptes vérifiés", async () => {
    expect(await validerReel(m.d, "u1", 1)).toEqual({ ok: true, etat: "brouillon", le: a("17:00").toISOString() });
    expect(m.mc()).toHaveLength(1);
    expect(m.mc()[0]).toMatchObject({
      draft: true, text: expect.stringContaining("Légende 1."), videoCoverMilliseconds: 500, publicationDate: { dateTime: "2027-01-05T17:00:00", timezone: "Europe/Paris" },
      instagramData: { type: "TRIAL_REEL", shareTrialAutomatically: false, carouselTags: { "0": [{ username: "marque1" }] }, audioConfiguration: { audioId: "a1" } },
    });
    expect(m.r(1)).toMatchObject({ etat: "valide", postStatus: "pending", prevuLe: a("17:00"), lastError: null, envoiMetricool: { brouillon: true, blogId: "1", musique: { audioId: "a1" } } });
    expect(m.r(1).metricoolRef).toMatch(/^\d+:instagram$/);
    // Les comptes qu'elle n'a pas choisis restent calculés : une légende corrigée plus tard les change.
    expect(m.r(1).envoiMetricool).not.toHaveProperty("identifications");
    expect(m.s(1)).toBe("valide");
  });
  it("en direct, il part seul", async () => {
    m.direct = true;
    expect(await validerReel(m.d, "u1", 1)).toMatchObject({ ok: true, etat: "programme" });
    expect(m.mc()[0].draft).toBe(false);
  });
  it("trois validations en même temps : trois heures, trois musiques", async () => {
    const r = await Promise.all([3, 1, 2].map((n) => validerReel(m.d, "u1", n)));
    expect(r.every((x) => x.ok)).toBe(true);
    expect([1, 2, 3].map((n) => m.r(n).prevuLe!.toISOString())).toEqual(["17:00", "19:00", "21:00"].map((h) => a(h).toISOString()));
    expect(new Set([1, 2, 3].map((n) => m.r(n).envoiMetricool!.musique!.audioId)).size).toBe(3);
  });
  it("ce qui est affiché part, sauf si l'heure est prise entre-temps", async () => {
    expect(await validerReel(m.d, "u1", 1, { depart: a("19:00"), audioId: "a3" })).toMatchObject({ le: a("19:00").toISOString() });
    expect(m.r(1).envoiMetricool!.musique!.audioId).toBe("a3");
    expect(await validerReel(m.d, "u1", 2, { depart: a("19:00"), audioId: "a3" })).toMatchObject({ le: a("17:00").toISOString() });
    expect(m.r(2).envoiMetricool!.musique!.audioId).not.toBe("a3");
  });
  it("une publication déjà programmée dans Metricool, inconnue de Naya, décale le départ", async () => {
    m.faux.posts.set(5, { id: 5, uuid: "x", text: "Autre", publicationDate: { dateTime: "2027-01-05T17:20:00", timezone: "Europe/Paris" }, providers: [{ network: "instagram", status: "PENDING" }] });
    expect(await validerReel(m.d, "u1", 1)).toMatchObject({ le: a("19:00").toISOString() });
  });
  it("l'heure qu'elle a choisie est gardée, même près d'une autre ; passée, la première libre", async () => {
    m.prises = [a("12:10")];
    m.poser(1, { prevuLe: a("12:00") });
    expect(await validerReel(m.d, "u1", 1)).toMatchObject({ le: a("12:00").toISOString() });
    m.poser(2, { prevuLe: a("08:12") });
    expect(await validerReel(m.d, "u1", 2)).toMatchObject({ le: a("17:00").toISOString() });
  });
  it("« sans musique » part sans musique ; top vide : il part quand même", async () => {
    m.poser(1, { envoiMetricool: { musique: null } });
    await validerReel(m.d, "u1", 1);
    expect(m.mc()[0].instagramData.audioConfiguration).toBeUndefined();
    const vide = monde({ top: { jour: null, morceaux: [] } }); vide.poser(1);
    expect(await validerReel(vide.d, "u1", 1)).toMatchObject({ ok: true });
  });
  it("deux clics : un seul Reel dans Metricool", async () => {
    const [x, y] = await Promise.all([validerReel(m.d, "u1", 1), validerReel(m.d, "u1", 1)]);
    expect([x.ok, y.ok]).toEqual([true, true]);
    expect(m.mc()).toHaveLength(1);
  });
  it.each([
    ["une vidéo qui montre l'ancien texte", { versionTexte: 2 }], ["pas encore montée", { etat: "a_monter" as const, mediaId: null }], ["en montage", { etat: "en_montage" as const }], ["un envoi en cours", { etat: "valide" as const, postStatus: "uploading" }],
  ])("%s : refusé, rien ne part", async (_n, o) => {
    m.poser(1, o);
    expect(await validerReel(m.d, "u1", 1)).toMatchObject({ ok: false, etat: "refus" });
    expect(m.ecritures()).toEqual([]);
  });
  it("Metricool pas allumé, projet sans marque : refusé, et le Reel reste à regarder", async () => {
    for (const o of [{ actif: false }, { marques: [] }]) {
      const n = monde(o); n.poser(1);
      expect(await validerReel(n.d, "u1", 1)).toMatchObject({ ok: false, etat: "refus", message: expect.stringMatching(/Metricool/) });
      expect(n.r(1).etat).toBe("a_regarder");
      expect(n.s(1)).toBe("a_relire");
    }
  });
  it("Metricool le refuse : raté, dit dans une tâche ; valider de nouveau repart et la range", async () => {
    m.faux.options.refuse = "Vidéo trop lourde";
    expect(await validerReel(m.d, "u1", 1)).toMatchObject({ ok: false, etat: "echec", message: expect.stringContaining("Vidéo trop lourde") });
    expect(m.r(1)).toMatchObject({ etat: "valide", postStatus: "failed", lastError: expect.stringContaining("Vidéo trop lourde") });
    expect(m.taches).toHaveLength(1);
    m.faux.options.refuse = null;
    expect(await validerReel(m.d, "u1", 1)).toMatchObject({ ok: true });
    expect(m.mc()).toHaveLength(1);
    expect(m.taches).toEqual([]);
  });
  it("raté mais arrivé dans Metricool : l'ancien est retiré avant le nouveau", async () => {
    m.faux.options.perdMusique = true;
    expect(await validerReel(m.d, "u1", 1)).toMatchObject({ ok: false });
    expect(m.mc()).toHaveLength(1);
    m.faux.options.perdMusique = false;
    expect(await validerReel(m.d, "u1", 1)).toMatchObject({ ok: true });
    expect(m.mc()).toHaveLength(1);
  });
});

describe("annuler un départ", () => {
  beforeEach(async () => { await validerReel(m.d, "u1", 1); });
  it("avant : retiré de Metricool, de nouveau à regarder", async () => {
    expect(await annulerReel(m.d, "u1", 1)).toEqual({ ok: true, etat: "retire", le: null });
    expect(m.mc()).toEqual([]);
    expect(m.r(1)).toMatchObject({ etat: "a_regarder", metricoolRef: null, postStatus: "pending" });
    expect(m.s(1)).toBe("a_relire");
    expect(await validerReel(m.d, "u1", 1)).toMatchObject({ ok: true, le: a("17:00").toISOString() });
  });
  it.each(["PUBLISHED", "PUBLISHING"])("%s : en ligne, rien n'est retiré", async (status) => {
    m.mc()[0].providers[0].status = status;
    expect(await annulerReel(m.d, "u1", 1)).toEqual({ ok: true, etat: "en_ligne", le: a("17:00").toISOString() });
    expect(m.ecritures()).not.toContain("DELETE");
    expect(m.r(1)).toMatchObject({ etat: "publie", publieLe: a("17:00"), postStatus: "posted" });
  });
  it("Metricool ne veut pas le retirer : il reste validé, et c'est dit", async () => {
    m.faux.options.refuseSuppression = true;
    expect(await annulerReel(m.d, "u1", 1)).toMatchObject({ ok: false, etat: "echec", message: expect.stringContaining("Reel") });
    expect(m.r(1).etat).toBe("valide");
    expect(m.s(1)).toBe("valide");
  });
  it("déjà annulé : rien ; jamais envoyé, raté : redevient à regarder", async () => {
    await annulerReel(m.d, "u1", 1);
    expect(await annulerReel(m.d, "u1", 1)).toMatchObject({ ok: true, etat: "retire" });
    m.poser(2, { etat: "valide", postStatus: "failed", lastError: "x", prevuLe: a("17:00") });
    m.taches = [{ id: 2, message: "x" }];
    expect(await annulerReel(m.d, "u1", 2)).toMatchObject({ ok: true });
    expect(m.r(2)).toMatchObject({ etat: "a_regarder", lastError: null, postStatus: "pending" });
    expect(m.taches).toEqual([]);
  });
});

describe("corriger après la validation", () => {
  it("la légende part dans Metricool en une fois, et l'id suit", async () => {
    await validerReel(m.d, "u1", 1);
    const avant = m.r(1).metricoolRef;
    await m.d.maj(1, "u1", { legende: "Autre légende.", comptes: [] });
    expect(await suivreReel(m.d, "u1", 1)).toMatchObject({ ok: true, etat: "brouillon" });
    expect(m.ecritures()).toEqual(["POST", "PUT"]);
    expect(m.mc()).toHaveLength(1);
    expect(m.mc()[0]).toMatchObject({ text: "Autre légende.", draft: true });
    expect(m.mc()[0].instagramData.carouselTags).toBeUndefined();
    expect(m.r(1).metricoolRef).not.toBe(avant);
    await suivreReel(m.d, "u1", 1);
    expect(m.ecritures()).toEqual(["POST", "PUT"]);
  });
  it("Metricool refuse : dit, et l'ancienne version y est toujours", async () => {
    await validerReel(m.d, "u1", 1);
    await m.d.maj(1, "u1", { legende: "Autre." });
    m.faux.options.refuse = "non";
    expect(await suivreReel(m.d, "u1", 1)).toMatchObject({ ok: false, etat: "echec", message: expect.stringContaining("ancienne version") });
    expect(m.r(1).postStatus).toBe("failed");
  });
});

describe("le passage de toutes les deux minutes", () => {
  const lectures = () => m.faux.appels.filter((x) => x.methode === "GET" && x.chemin === "/v2/scheduler/posts").length;
  const passer = async (quand: Date) => { m.maintenant = quand; const n = lectures(); await passageReels(m.d, "u1"); return lectures() - n; };
  beforeEach(async () => { m.direct = true; await validerReel(m.d, "u1", 1); });

  it("relit Metricool à 10 minutes, puis une heure, pas entre les deux", async () => {
    expect(await passer(a("16:59"))).toBe(0);
    expect(await passer(a("17:09"))).toBe(0);
    expect(await passer(a("17:10"))).toBe(1);
    expect(await passer(a("17:12"))).toBe(0);
    expect(await passer(a("18:00"))).toBe(1);
  });
  it("publié : en ligne, à l'heure de Metricool", async () => {
    m.mc()[0].providers[0].status = "PUBLISHED";
    await passer(a("17:10"));
    expect(m.r(1)).toMatchObject({ etat: "publie", postStatus: "posted", publieLe: a("17:00") });
    expect(await passer(a("18:10"))).toBe(0);
  });
  it("en erreur : raté, avec sa raison et une tâche", async () => {
    Object.assign(m.mc()[0].providers[0], { status: "ERROR", detailedStatus: "Compte déconnecté" });
    await passer(a("17:10"));
    expect(m.r(1)).toMatchObject({ postStatus: "failed", lastError: expect.stringContaining("Compte déconnecté") });
    expect(m.taches).toHaveLength(1);
  });
  it("disparu de Metricool : dit en direct, pas pour un brouillon", async () => {
    m.faux.posts.clear();
    await passer(a("17:10"));
    expect(m.r(1).postStatus).toBe("failed");
    const b = monde(); b.poser(1); await validerReel(b.d, "u1", 1);
    b.faux.posts.clear(); b.maintenant = a("17:10");
    await passageReels(b.d, "u1");
    expect(b.r(1)).toMatchObject({ postStatus: "pending", lastError: null });
    expect(b.taches).toEqual([]);
  });
  it("un brouillon jamais publié : aucune alerte", async () => {
    const b = monde(); b.poser(1); await validerReel(b.d, "u1", 1);
    for (const h of ["17:10", "18:00", "23:10"]) { b.maintenant = a(h); await passageReels(b.d, "u1"); }
    expect(b.taches).toEqual([]);
    expect(b.r(1).postStatus).toBe("pending");
  });
  it("Metricool ne répond pas : rien ne change, relu au passage suivant, puis plus après trois jours", async () => {
    m.faux.options.jetonRefuse = true;
    expect(await passer(a("17:10"))).toBe(1);
    expect(m.r(1)).toMatchObject({ etat: "valide", postStatus: "pending", reluLe: null });
    expect(await passer(a("17:12"))).toBe(1);
    expect(await passer(a("17:12", "2027-01-09"))).toBe(0);
  });
  it("un envoi interrompu depuis 15 minutes est dit, jamais renvoyé", async () => {
    m.poser(2, { etat: "a_regarder" });
    m.reels.set(2, { ...m.r(2), etat: "valide", postStatus: "uploading", prevuLe: a("19:00"), updatedAt: a("08:10") });
    await passer(new Date(a("08:10").getTime() + 14 * MIN));
    expect(m.r(2).postStatus).toBe("uploading");
    await passer(new Date(a("08:10").getTime() + 16 * MIN));
    expect(m.r(2)).toMatchObject({ postStatus: "failed", lastError: expect.stringContaining("interrompu") });
    expect(m.s(2)).toBe("valide");
    expect(m.ecritures()).toEqual(["POST"]);
  });
});
