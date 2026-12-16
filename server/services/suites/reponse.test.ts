import { describe, expect, it, vi } from "vitest";
import { deciderSuiteReponse, vueSuiteReponse, type DepsSuiteReponse, type SuiteReponse } from "./reponse";

const LE = "2026-12-15T09:00:00.000Z";
const MAINTENANT = new Date("2026-12-16T10:00:00Z");
const PREFS = { timezone: "Europe/Paris", workDays: "mon,tue,wed,thu,fri" };
const msg = (id: number, x: any = {}) => ({ id, conversationId: 1, sens: "entrant", nature: "reponse", body: "Merci pour votre message.", subject: null, sentAt: new Date(LE), ...x });
const suite = (x: Partial<SuiteReponse> = {}): SuiteReponse => ({ le: LE, tonalite: "positive", ...x });
const conv = (s: SuiteReponse | null, x: any = {}) => ({ id: 1, leadId: 7, projectId: 3, statut: "a_traiter", taskId: 40, etatAvantReponse: { status: "active", ...(s ? { suite: s } : {}) }, ...x }) as any;
const vue = (c: any, messages: any[] = [msg(5)], x: any = {}) => vueSuiteReponse(c, messages, { maintenant: MAINTENANT, prefs: PREFS, stage: "in_discussion", bloque: false, ...x });

describe("vueSuiteReponse", () => {
  it("le sens vient de la tonalité lue à la réception", () => {
    expect(vue(conv(suite()))).toEqual({ messageId: 5, sens: "oui", choisi: false, faite: false, dateRetour: "2027-03-16" });
    expect(vue(conv(suite({ tonalite: "negative" })))?.sens).toBe("non");
    expect(vue(conv(suite({ tonalite: "neutre" })))?.sens).toBe("incertain");
    expect(vue(conv(suite({ tonalite: null })))?.sens).toBe("incertain");
  });
  it("une date demandée : pas maintenant, et c'est cette date qui est proposée", () => {
    const m = msg(5, { body: "Pas le bon moment, revenez vers moi le 12 janvier 2027." });
    expect(vue(conv(suite({ tonalite: "neutre" })), [m])).toMatchObject({ sens: "pas_maintenant", dateRetour: "2027-01-12" });
  });
  it("le choix de l'utilisatrice l'emporte", () => {
    expect(vue(conv(suite({ tonalite: "positive", choix: "non" })))).toMatchObject({ sens: "non", choisi: true });
  });
  it("c'est la dernière réponse qui compte : la suite de la précédente ne vaut plus", () => {
    const messages = [msg(5), msg(6, { sentAt: new Date("2026-12-16T08:00:00Z") })];
    expect(vue(conv(suite()), messages)).toMatchObject({ messageId: 6, sens: "incertain" });
    expect(vue(conv(suite({ le: "2026-12-16T08:00:00.000Z", tonalite: "negative" })), messages)).toMatchObject({ messageId: 6, sens: "non" });
    // Un accusé automatique n'est pas une réponse.
    expect(vue(conv(suite()), [msg(5), msg(6, { nature: "accuse", sentAt: new Date("2026-12-16T08:00:00Z") })])).toMatchObject({ messageId: 5, sens: "oui" });
  });
  it("une conversation déjà traitée avant cette mise à jour : rien", () => {
    expect(vue(conv(null, { statut: "traitee" }))).toBeNull();
    expect(vue(conv(null))).toMatchObject({ sens: "incertain" }); // encore à traiter : elle choisit
    expect(vue(conv(suite(), { statut: "traitee" }))).toMatchObject({ sens: "oui" }); // répondue, la tâche reste à décider
  });
  it.each<[string, any, any]>([
    ["« Non merci »", suite({ statut: "refusee" }), {}],
    ["désinscrit", suite(), { bloque: true }],
    ["déjà signé", suite(), { stage: "signed" }],
    ["déjà clos", suite({ tonalite: "negative" }), { stage: "no_follow" }],
    ["la proposition est déjà partie", suite(), { stage: "proposal_sent" }],
  ])("%s : rien à proposer", (_n, s, x) => { expect(vue(conv(s), [msg(5)], x)).toBeNull(); });
  it("aucune réponse dans la conversation : rien", () => { expect(vue(conv(suite()), [])).toBeNull(); });
  it("pas maintenant : une relance déjà décidée pour ce message clôt la question", () => {
    const c = (statut: string) => conv(suite({ choix: "pas_maintenant" }), { etatAvantReponse: { suite: suite({ choix: "pas_maintenant" }), relances: { "5": { statut, le: MAINTENANT.toISOString(), taskId: 9 } } } });
    for (const s of ["en_cours", "refusee"]) expect(vue(c(s)), s).toBeNull();
    // Validée : la date est prise, mais la réponse courte reste à envoyer.
    expect(vue(c("validee"))).toMatchObject({ sens: "pas_maintenant", faite: true });
    expect(vue(c("annulee"))).toMatchObject({ sens: "pas_maintenant" });
  });
  it("validée : la carte le dit, même si le prospect est clos", () => {
    expect(vue(conv(suite({ statut: "faite", taskId: 9 })))).toMatchObject({ sens: "oui", faite: true });
    expect(vue(conv(suite({ tonalite: "negative", statut: "faite" })), [msg(5)], { stage: "no_follow" })).toMatchObject({ sens: "non", faite: true });
    // Un « oui » dont la fiche est passée « Sans suite » : sa tâche est partie, la carte ne dit plus le contraire.
    expect(vue(conv(suite({ statut: "faite", taskId: 9 })), [msg(5)], { stage: "no_follow" })).toBeNull();
  });
});

function deps(c: any, x: Partial<DepsSuiteReponse> = {}) {
  const taches: any[] = [];
  const d: DepsSuiteReponse = {
    maintenant: () => MAINTENANT,
    conversation: vi.fn(async () => c), messages: vi.fn(async () => [msg(5)] as any),
    lead: vi.fn(async () => ({ id: 7, name: "Claire Martin", company: "Maison Martin", stage: "in_discussion", projectId: 3 }) as any),
    prefs: vi.fn(async () => PREFS), desinscrit: vi.fn(async () => false),
    ecrire: vi.fn(async (_id, s) => { c.etatAvantReponse = { ...c.etatAvantReponse, suite: s }; }),
    conclure: vi.fn(async (_id, s) => {
      if (c.etatAvantReponse.suite?.le === s.le && c.etatAvantReponse.suite?.statut) return false;
      c.etatAvantReponse = { ...c.etatAvantReponse, suite: s }; return true;
    }),
    creerTache: vi.fn(async (_u, t: any) => { await new Promise((r) => setTimeout(r, 2)); taches.push(t); return { ok: true as const, tache: { id: 90 + taches.length, scheduledDate: t.scheduledDate } }; }),
    clore: vi.fn(async () => true), marquerTraitee: vi.fn(async () => {}),
    ...x,
  };
  return { d, taches };
}

describe("deciderSuiteReponse", () => {
  it("oui validé : une tâche pour préparer la proposition, rien d'envoyé", async () => {
    const c = conv(suite());
    const { d, taches } = deps(c);
    expect(await deciderSuiteReponse("u", 1, { action: "valider" }, d)).toEqual({ ok: true, taskId: 91, date: "2026-12-17" });
    expect(taches[0]).toMatchObject({
      title: "Préparer la proposition pour Claire (Maison Martin)", leadId: 7, projectId: 3, scheduledDate: "2026-12-17", source: "proposition_prospect", actionData: { lien: "/outreach?lead=7" },
    });
    expect(c.etatAvantReponse.suite).toMatchObject({ le: LE, tonalite: "positive", statut: "faite", taskId: 91 });
    expect(c.etatAvantReponse.status).toBe("active");
    expect(d.clore).not.toHaveBeenCalled();
  });
  it("deux clics : une seule tâche", async () => {
    const { d, taches } = deps(conv(suite()));
    const r = await Promise.all([deciderSuiteReponse("u", 1, { action: "valider" }, d), deciderSuiteReponse("u", 1, { action: "valider" }, d)]);
    expect(taches).toHaveLength(1);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.find((x) => !x.ok)).toMatchObject({ raison: "deja_decidee" });
  });
  it("la tâche refusée ou en échec : la suite reste à décider", async () => {
    const c = conv(suite());
    const { d } = deps(c, { creerTache: vi.fn(async () => ({ ok: false as const, status: 404, message: "x" })) });
    expect(await deciderSuiteReponse("u", 1, { action: "valider" }, d)).toEqual({ ok: false, raison: "tache_refusee" });
    expect(c.etatAvantReponse.suite.statut).toBeUndefined();
    d.creerTache = vi.fn(async () => { throw new Error("base"); });
    await expect(deciderSuiteReponse("u", 1, { action: "valider" }, d)).rejects.toThrow("base");
    expect(c.etatAvantReponse.suite.statut).toBeUndefined();
  });
  it("non validé : le prospect est clos et la conversation traitée, aucune tâche", async () => {
    const c = conv(suite({ tonalite: "negative" }));
    const { d, taches } = deps(c);
    expect(await deciderSuiteReponse("u", 1, { action: "valider" }, d)).toEqual({ ok: true });
    expect(d.clore).toHaveBeenCalledWith("u", 7);
    expect(d.marquerTraitee).toHaveBeenCalledWith(c);
    expect(taches).toHaveLength(0);
  });
  it("elle corrige le sens : son choix est gardé, la tonalité lue aussi", async () => {
    const c = conv(suite({ tonalite: "negative" }));
    const { d } = deps(c);
    expect(await deciderSuiteReponse("u", 1, { sens: "oui" }, d)).toEqual({ ok: true });
    expect(c.etatAvantReponse.suite).toEqual({ le: LE, tonalite: "negative", choix: "oui" });
    await deciderSuiteReponse("u", 1, { action: "valider" }, d);
    expect(d.clore).not.toHaveBeenCalled();
  });
  it("sans suite enregistrée (réponse d'avant la mise à jour) : son choix en crée une", async () => {
    const c = conv(null);
    const { d } = deps(c);
    await deciderSuiteReponse("u", 1, { sens: "non" }, d);
    expect(c.etatAvantReponse.suite).toEqual({ le: LE, tonalite: null, choix: "non" });
  });
  it("« Non merci » : plus rien n'est proposé", async () => {
    const c = conv(suite());
    const { d, taches } = deps(c);
    expect(await deciderSuiteReponse("u", 1, { action: "refuser" }, d)).toEqual({ ok: true });
    expect(vue(c)).toBeNull();
    expect(await deciderSuiteReponse("u", 1, { action: "valider" }, d)).toEqual({ ok: false, raison: "deja_decidee" });
    expect(taches).toHaveLength(0);
  });
  it.each<[string, any, Partial<DepsSuiteReponse>, string]>([
    ["ton incertain", suite({ tonalite: "neutre" }), {}, "sens_a_choisir"],
    ["pas maintenant : la date passe par la relance", suite({ choix: "pas_maintenant" }), {}, "sens_a_choisir"],
    ["désinscription illisible", suite(), { desinscrit: vi.fn(async () => { throw new Error("base"); }) }, "deja_decidee"],
    ["prospect introuvable", suite(), { lead: vi.fn(async () => undefined) }, "introuvable"],
    ["conversation d'une autre", suite(), { conversation: vi.fn(async () => undefined) }, "introuvable"],
  ])("%s : refus, rien de créé", async (_n, s, x, raison) => {
    const { d, taches } = deps(conv(s), x);
    expect(await deciderSuiteReponse("u", 1, { action: "valider" }, d)).toEqual({ ok: false, raison });
    expect(taches).toHaveLength(0);
    expect(d.clore).not.toHaveBeenCalled();
  });
});
