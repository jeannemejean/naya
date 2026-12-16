import { describe, expect, it } from "vitest";
import { assemblerProspects, type DonneesSuites } from "./lecture";

const fiche = (id: number, x: any = {}) => ({
  id, name: `P${id}`, company: null, email: `p${id}@ex.test`, linkedinUrl: null, linkedinProviderId: null, instagramUrl: null,
  stage: "messages_ready", archivedAt: null, prospectionCampaignId: 5, projectId: 3, tags: null, ...x,
});
const donnees = (x: Partial<DonneesSuites> = {}): DonneesSuites => ({
  fiches: [fiche(1)], etats: [{ leadId: 1, status: "completed" }], envoyes: [], repondus: new Set(), bloques: { emails: new Set(), linkedinIds: new Set() }, taches: [], ...x,
});
const un = (x: Partial<DonneesSuites>, id = 1) => assemblerProspects(donnees(x)).find((p) => p.leadId === id)!.fini;

describe("assemblerProspects", () => {
  it("les canaux déjà utilisés, du plus ancien au plus récent, sans répétition inutile", () => {
    const f = un({ envoyes: [
      { leadId: 1, canal: "email", le: new Date("2026-12-05") }, { leadId: 1, canal: "linkedin", le: new Date("2026-12-01") }, { leadId: 2, canal: "instagram", le: new Date("2026-12-01") },
    ] });
    expect(f.canauxUtilises).toEqual(["linkedin", "email"]);
    expect(f.dernierEnvoi).toBe("2026-12-05");
    expect(un({ envoyes: [{ leadId: 1, canal: "email", le: new Date("2026-12-05T23:30:00Z") }] }).dernierEnvoi).toBe("2026-12-06"); // minuit passé à Paris
    expect(un({}).dernierEnvoi).toBeNull();
  });
  it("désinscrit : sur « ne plus contacter », ou par une autre fiche de la même personne", () => {
    expect(un({}).desinscrit).toBe(false);
    expect(un({ bloques: { emails: new Set(["p1@ex.test"]), linkedinIds: new Set() } }).desinscrit).toBe(true);
    expect(un({
      fiches: [fiche(1), fiche(2, { email: " P1@ex.test " })], etats: [{ leadId: 1, status: "completed" }, { leadId: 2, status: "unsubscribed" }],
    }).desinscrit).toBe(true);
  });
  it("a répondu : dans la boîte, ou par une autre fiche de la même personne", () => {
    expect(un({}).aRepondu).toBe(false);
    expect(un({ repondus: new Set([1]) }).aRepondu).toBe(true);
    expect(un({ fiches: [fiche(1), fiche(2, { email: "p1@ex.test" })], etats: [{ leadId: 1, status: "completed" }, { leadId: 2, status: "stopped_replied" }] }).aRepondu).toBe(true);
  });
  it("les suites déjà validées : ouverte, faite (au jour de Paris), ou archivée", () => {
    const t = (x: any) => ({ id: 1, leadId: 1, completed: false, completedAt: null, archivedAt: null, suite: { type: "autre_canal" as const, canal: "email" as const }, ...x });
    expect(un({ taches: [t({})] }).suites).toEqual([{ type: "autre_canal", canal: "email", ouverte: true, faiteLe: null }]);
    expect(un({ taches: [t({ completed: true, completedAt: new Date("2026-12-10T23:30:00Z") })] }).suites[0]).toMatchObject({ ouverte: false, faiteLe: "2026-12-11" });
    expect(un({ taches: [t({ archivedAt: new Date() })] }).suites[0]).toMatchObject({ ouverte: false, faiteLe: null });
  });
  it("ne rend que les fiches demandées, mais reconnaît la personne dans toutes", () => {
    const p = assemblerProspects(donnees({ fiches: [fiche(1), fiche(2)], etats: [], seulement: new Set([2]) }));
    expect(p.map((x) => x.leadId)).toEqual([2]);
    expect(p[0].fini.sequence).toBeNull();
  });
});
