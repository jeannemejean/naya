import { describe, expect, it, vi } from "vitest";
import { ProspectDesinscritError } from "./brouillon";
import { brouillonDeSuite, suiteEnvoyee, suitesAVenir, tacheDuProspect, validerSuites, type DepsSequences, type ProspectLu, type TacheSuite } from "./sequences";

const prospect = (leadId: number, x: any = {}, f: any = {}): ProspectLu => ({
  leadId, nom: "Claire Martin", entreprise: "Maison Martin", campagneId: 5, projectId: 3, ...x,
  fini: { email: "c@ex.test", linkedinUrl: "https://linkedin.com/in/c", instagramUrl: null, stage: "messages_ready", sequence: "completed",
    archive: false, test: false, desinscrit: false, aRepondu: false, canauxUtilises: ["linkedin"], dernierEnvoi: "2026-12-01", suites: [], ...f },
});
const repos = (id: number) => prospect(id, {}, { canauxUtilises: ["linkedin", "email"] });
const mort = (id: number) => prospect(id, {}, { sequence: "bounced", linkedinUrl: null, canauxUtilises: ["email"] });
const tache = (x: Partial<TacheSuite> = {}): TacheSuite => ({ id: 50, leadId: 1, ouverte: true, date: "2026-12-16", suite: { type: "autre_canal", canal: "email" }, ...x });

function deps(prospects: ProspectLu[], x: Partial<DepsSequences> = {}) {
  const taches: any[] = [];
  const d: DepsSequences = {
    actif: () => true, maintenant: () => new Date("2026-12-16T10:00:00Z"),
    jours: vi.fn(async () => ({ aujourdhui: "2026-12-16", joursTravail: new Set(["mon", "tue", "wed", "thu", "fri"]) })),
    prospects: vi.fn(async (_u, f) => prospects.filter((p) => (f.leadIds ? f.leadIds.includes(p.leadId) : f.campagneId ? p.campagneId === f.campagneId : true))
      .map((p) => ({ ...p, fini: { ...p.fini, suites: [...p.fini.suites, ...taches.filter((t) => t.leadId === p.leadId).map(() => ({ type: "autre_canal" as const, canal: "email" as const, ouverte: true, faiteLe: null }))] } }))),
    desinscrit: vi.fn(async () => false),
    creerTache: vi.fn(async (_u, t: any) => { await new Promise((r) => setTimeout(r, 2)); taches.push(t); return { ok: true as const, tache: { id: taches.length, scheduledDate: t.scheduledDate } }; }),
    clore: vi.fn(async () => true),
    tache: vi.fn(async () => tache()), tachesOuvertes: vi.fn(async () => []),
    garderBrouillon: vi.fn(async () => {}), rediger: vi.fn(async () => ({ sujet: "Vos réseaux", texte: "Bonjour Claire" })),
    iaBloquee: vi.fn(async () => false), noterEnvoi: vi.fn(async () => {}), cocher: vi.fn(async () => {}),
    ...x,
  };
  return { d, taches };
}

describe("les suites à venir", () => {
  it("une par prospect qui en a besoin, avec de quoi l'afficher", async () => {
    const { d } = deps([prospect(1), repos(2), mort(3), prospect(4, {}, { aRepondu: true })]);
    expect(await suitesAVenir("u", { campagneId: 5 }, d)).toEqual([
      { leadId: 1, nom: "Claire Martin", entreprise: "Maison Martin", campagneId: 5, suite: { type: "autre_canal", canal: "email", date: "2026-12-17" } },
      expect.objectContaining({ leadId: 2, suite: { type: "reposer", canal: "email", date: "2027-03-16" } }),
      expect.objectContaining({ leadId: 3, suite: { type: "clore", raison: "injoignable" } }),
    ]);
  });
  it("hors du fil : rien, aucune lecture", async () => {
    const { d } = deps([prospect(1)], { actif: () => false });
    expect(await suitesAVenir("u", {}, d)).toEqual([]);
    expect(d.prospects).not.toHaveBeenCalled();
  });
});

describe("valider", () => {
  it("autre canal : une tâche datée qui ouvre la fiche, rien d'envoyé ni d'écrit", async () => {
    const { d, taches } = deps([prospect(1)]);
    expect(await validerSuites("u", [{ leadId: 1, type: "autre_canal" }], d)).toEqual({ faites: [{ leadId: 1, type: "autre_canal", date: "2026-12-17" }], refus: [] });
    expect(taches[0]).toMatchObject({
      title: "Écrire à Claire (Maison Martin) par e-mail", type: "outreach", leadId: 1, projectId: 3, scheduledDate: "2026-12-17", source: "relance_prospect",
      actionData: { lien: "/outreach?lead=1", suite: { type: "autre_canal", canal: "email" } },
    });
    expect(d.rediger).not.toHaveBeenCalled();
  });
  it("reposer : sa date choisie est respectée", async () => {
    const { d, taches } = deps([repos(2)]);
    await validerSuites("u", [{ leadId: 2, type: "reposer", date: "2027-02-01" }], d);
    expect(taches[0]).toMatchObject({ title: "Relancer Claire (Maison Martin)", scheduledDate: "2027-02-01" });
  });
  it.each(["2026-12-15", "2026-12-19", "2031-01-01", "pas une date", "2026-02-31"])("date %s : refusée, rien de créé", async (date) => {
    const { d, taches } = deps([repos(2)]);
    expect((await validerSuites("u", [{ leadId: 2, type: "reposer", date }], d)).refus).toEqual([{ leadId: 2, raison: "date_invalide" }]);
    expect(taches).toHaveLength(0);
  });
  it("clore : le prospect est clos, aucune tâche", async () => {
    const { d, taches } = deps([mort(3)]);
    expect((await validerSuites("u", [{ leadId: 3, type: "clore" }], d)).faites).toEqual([{ leadId: 3, type: "clore" }]);
    expect(d.clore).toHaveBeenCalledWith("u", 3);
    expect(taches).toHaveLength(0);
  });
  it("elle peut préférer reposer ou clore, mais pas un canal que Naya ne propose pas", async () => {
    const { d } = deps([prospect(1), repos(2), mort(3)]);
    const r = await validerSuites("u", [{ leadId: 1, type: "reposer" }, { leadId: 2, type: "autre_canal" }, { leadId: 3, type: "reposer" }], d);
    expect(r.faites).toEqual([{ leadId: 1, type: "reposer", date: "2027-03-16" }]);
    expect(r.refus).toEqual([{ leadId: 2, raison: "pas_proposee" }, { leadId: 3, raison: "pas_proposee" }]);
  });
  it("toute la campagne : sept messages s'étalent, cinq puis deux", async () => {
    const { d, taches } = deps([1, 2, 3, 4, 5, 6, 7].map((i) => prospect(i)));
    await validerSuites("u", [1, 2, 3, 4, 5, 6, 7].map((leadId) => ({ leadId, type: "autre_canal" as const })), d);
    expect(taches.map((t) => t.scheduledDate)).toEqual([...Array(5).fill("2026-12-17"), "2026-12-18", "2026-12-18"]);
  });
  it("deux validations simultanées : une seule tâche par prospect", async () => {
    const { d, taches } = deps([prospect(1), prospect(2)]);
    const demandes = [1, 2].map((leadId) => ({ leadId, type: "autre_canal" as const }));
    const [a, b] = await Promise.all([validerSuites("u", demandes, d), validerSuites("u", demandes, d)]);
    expect(taches).toHaveLength(2);
    expect([...a.faites, ...b.faites]).toHaveLength(2);
    expect([...a.refus, ...b.refus].every((x) => x.raison === "deja_decidee")).toBe(true);
  });
  it("le même prospect deux fois dans la demande : une tâche", async () => {
    const { d, taches } = deps([prospect(1)]);
    await validerSuites("u", [{ leadId: 1, type: "autre_canal" }, { leadId: 1, type: "reposer" }], d);
    expect(taches).toHaveLength(1);
  });
  it("le prospect d'une autre : introuvable", async () => {
    const { d } = deps([]);
    expect((await validerSuites("u", [{ leadId: 99, type: "clore" }], d)).refus).toEqual([{ leadId: 99, raison: "introuvable" }]);
    expect(d.clore).not.toHaveBeenCalled();
  });
  it.each<[string, () => Promise<boolean>]>([["désinscrit", async () => true], ["désinscription illisible", async () => { throw new Error("base"); }]])("%s : refus, aucune tâche", async (_n, desinscrit) => {
    const { d, taches } = deps([prospect(1)], { desinscrit });
    expect((await validerSuites("u", [{ leadId: 1, type: "autre_canal" }], d)).refus).toEqual([{ leadId: 1, raison: "desinscrit" }]);
    expect(taches).toHaveLength(0);
  });
  it("un échec n'arrête pas les autres", async () => {
    const creerTache = vi.fn().mockRejectedValueOnce(new Error("base")).mockResolvedValueOnce({ ok: false, status: 404, message: "x" }).mockResolvedValue({ ok: true, tache: { id: 9, scheduledDate: "2026-12-17" } });
    const { d } = deps([prospect(1), prospect(2), prospect(3)], { creerTache });
    const r = await validerSuites("u", [1, 2, 3].map((leadId) => ({ leadId, type: "autre_canal" as const })), d);
    expect(r.refus).toEqual([{ leadId: 1, raison: "echec" }, { leadId: 2, raison: "tache_refusee" }]);
    expect(r.faites).toEqual([{ leadId: 3, type: "autre_canal", date: "2026-12-17" }]);
  });
});

describe("le jour venu", () => {
  it("la fiche montre la suite validée, prête ou pas", async () => {
    const { d } = deps([], { tachesOuvertes: vi.fn(async () => [tache({ date: "2026-12-20" })]) });
    expect(await tacheDuProspect("u", 1, d)).toEqual({ id: 50, type: "autre_canal", canal: "email", date: "2026-12-20", prete: false, brouillon: null });
    d.tachesOuvertes = vi.fn(async () => [tache({ date: "2026-12-10" })]);
    expect(await tacheDuProspect("u", 1, d)).toMatchObject({ prete: true });
  });
  it.each<[string, () => Promise<boolean>]>([["désinscrit", async () => true], ["désinscription illisible", async () => { throw new Error("base"); }]])(
    "%s depuis : plus de carte, et le message déjà écrit n'est plus rendu", async (_n, desinscrit) => {
      const t = tache({ suite: { type: "autre_canal", canal: "email", brouillon: { sujet: null, texte: "Gardé" } } });
      const { d } = deps([], { desinscrit, tachesOuvertes: vi.fn(async () => [t]), tache: vi.fn(async () => t) });
      expect(await tacheDuProspect("u", 1, d)).toBeNull();
      expect(await brouillonDeSuite("u", 50, d)).toEqual({ ok: false, raison: "desinscrit" });
      expect(d.rediger).not.toHaveBeenCalled();
    });
  it("le message s'écrit une fois, puis il est gardé", async () => {
    const { d } = deps([]);
    expect(await brouillonDeSuite("u", 50, d)).toEqual({ ok: true, brouillon: { sujet: "Vos réseaux", texte: "Bonjour Claire" } });
    expect(d.garderBrouillon).toHaveBeenCalledWith(50, { sujet: "Vos réseaux", texte: "Bonjour Claire" });
    const garde = deps([], { tache: vi.fn(async () => tache({ suite: { type: "autre_canal", canal: "email", brouillon: { sujet: null, texte: "Gardé" } } })) }).d;
    expect(await brouillonDeSuite("u", 50, garde)).toEqual({ ok: true, brouillon: { sujet: null, texte: "Gardé" } });
    expect(garde.rediger).not.toHaveBeenCalled();
  });
  it("deux ouvertures en même temps : une seule rédaction", async () => {
    const { d } = deps([]);
    await Promise.all([brouillonDeSuite("u", 50, d), brouillonDeSuite("u", 50, d)]);
    expect(d.rediger).toHaveBeenCalledTimes(1);
  });
  it.each<[string, Partial<DepsSequences>, string]>([
    ["avant son jour", { tache: vi.fn(async () => tache({ date: "2026-12-20" })) }, "trop_tot"],
    ["tâche d'une autre", { tache: vi.fn(async () => undefined) }, "introuvable"],
    ["tâche déjà faite", { tache: vi.fn(async () => tache({ ouverte: false })) }, "deja_faite"],
    ["plafond IA", { iaBloquee: vi.fn(async () => true) }, "limite_ia"],
    ["désinscrit", { rediger: vi.fn(async () => { throw new ProspectDesinscritError(); }) }, "desinscrit"],
    ["IA en panne", { rediger: vi.fn(async () => { throw new Error("503"); }) }, "echec"],
  ])("%s : pas de message", async (_n, x, raison) => {
    const { d } = deps([], x);
    expect(await brouillonDeSuite("u", 50, d)).toEqual({ ok: false, raison });
    expect(d.garderBrouillon).not.toHaveBeenCalled();
  });
  it("« Je l'ai envoyé » : le message rejoint le fil, la tâche est cochée", async () => {
    const { d } = deps([]);
    expect(await suiteEnvoyee("u", 50, { sujet: "Vos réseaux", texte: " Bonjour Claire, " }, d)).toEqual({ ok: true });
    expect(d.noterEnvoi).toHaveBeenCalledWith("u", { leadId: 1, canal: "email", sujet: "Vos réseaux", texte: "Bonjour Claire," }, expect.any(Date));
    expect(d.cocher).toHaveBeenCalledWith(50);
  });
  it("double clic sur « Je l'ai envoyé » : un seul message noté", async () => {
    const { d } = deps([], { noterEnvoi: vi.fn(() => new Promise<void>((r) => setTimeout(r, 3))) });
    const r = await Promise.all([suiteEnvoyee("u", 50, { sujet: null, texte: "a" }, d), suiteEnvoyee("u", 50, { sujet: null, texte: "a" }, d)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(d.noterEnvoi).toHaveBeenCalledTimes(1);
  });
  it("texte vide ou démesuré : refus", async () => {
    const { d } = deps([]);
    expect(await suiteEnvoyee("u", 50, { sujet: null, texte: "  " }, d)).toEqual({ ok: false, raison: "texte_vide" });
    expect(await suiteEnvoyee("u", 50, { sujet: null, texte: "x".repeat(8001) }, d)).toEqual({ ok: false, raison: "texte_trop_long" });
    expect(d.cocher).not.toHaveBeenCalled();
  });
});
