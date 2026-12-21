// Suppression d'une campagne de prospection : prospects archivés par défaut, ou supprimés
// définitivement (« ?prospects=supprimer ») — et alors la campagne ne part que si TOUS ses
// prospects sont partis. Aucune base ni réseau : stockage simulé, dépendance injectée.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, afterAll, beforeEach } from "vitest";

vi.mock("./storage", () => ({ storage: {} }));
vi.mock("./auth", () => ({ isAuthenticated: (q: any, _r: any, next: any) => { q.userId = "u1"; next(); } }));

const { registerSuppressionCampagneRoutes } = await import("./routes-suppression-campagne");
const deps = {
  getProspectionCampaign: vi.fn(),
  getLeadIdsOfProspectionCampaign: vi.fn(),
  deleteLeads: vi.fn(),
  deleteProspectionCampaign: vi.fn(),
};
const app = express();
app.use(express.json());
registerSuppressionCampagneRoutes(app, deps as any);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
afterAll(() => server.close());
const supprimer = (path: string) => fetch(`http://127.0.0.1:${port}${path}`, { method: "DELETE" });

beforeEach(() => {
  for (const f of Object.values(deps)) f.mockReset();
  deps.getProspectionCampaign.mockResolvedValue({ id: 7, userId: "u1", name: "Test" });
  deps.getLeadIdsOfProspectionCampaign.mockResolvedValue([151, 153, 154]);
  deps.deleteProspectionCampaign.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("DELETE /api/prospection/campaigns/:id", () => {
  it("par défaut : la campagne part, ses prospects sont archivés (aucune suppression de prospect)", async () => {
    const r = await supprimer("/api/prospection/campaigns/7");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, prospects: "archives" });
    expect(deps.deleteLeads).not.toHaveBeenCalled();
    expect(deps.deleteProspectionCampaign).toHaveBeenCalledWith(7, "u1");
  });

  it("?prospects=supprimer : chaque prospect de la campagne est supprimé, puis la campagne", async () => {
    const ordre: string[] = [];
    deps.deleteLeads.mockImplementation(async () => { ordre.push("prospects"); return { supprimes: [151, 153, 154], refuses: [], bloques: 1 }; });
    deps.deleteProspectionCampaign.mockImplementation(async () => { ordre.push("campagne"); });
    const r = await supprimer("/api/prospection/campaigns/7?prospects=supprimer");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, prospects: "supprimes", supprimes: 3, bloques: 1 });
    expect(deps.getLeadIdsOfProspectionCampaign).toHaveBeenCalledWith(7, "u1");
    expect(deps.deleteLeads).toHaveBeenCalledWith([151, 153, 154], "u1");
    expect(ordre).toEqual(["prospects", "campagne"]);
  });

  it("un prospect refusé (envoi en cours) → 409, la campagne est gardée", async () => {
    deps.deleteLeads.mockResolvedValue({ supprimes: [151, 153], refuses: [{ id: 154, raison: "envoi_en_cours" }], bloques: 0 });
    const r = await supprimer("/api/prospection/campaigns/7?prospects=supprimer");
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ message: "prospects_restants", supprimes: 2, refuses: [{ id: 154, raison: "envoi_en_cours" }] });
    expect(deps.deleteProspectionCampaign).not.toHaveBeenCalled();
  });

  it("campagne sans prospect + supprimer : la campagne part sans appel de suppression de prospects", async () => {
    deps.getLeadIdsOfProspectionCampaign.mockResolvedValue([]);
    const r = await supprimer("/api/prospection/campaigns/7?prospects=supprimer");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, prospects: "supprimes", supprimes: 0, bloques: 0 });
    expect(deps.deleteLeads).not.toHaveBeenCalled();
    expect(deps.deleteProspectionCampaign).toHaveBeenCalledWith(7, "u1");
  });

  it("campagne d'une autre utilisatrice ou inexistante → 404, rien n'est touché", async () => {
    deps.getProspectionCampaign.mockResolvedValueOnce({ id: 7, userId: "u2" });
    expect((await supprimer("/api/prospection/campaigns/7?prospects=supprimer")).status).toBe(404);
    deps.getProspectionCampaign.mockResolvedValueOnce(undefined);
    expect((await supprimer("/api/prospection/campaigns/7")).status).toBe(404);
    expect(deps.getLeadIdsOfProspectionCampaign).not.toHaveBeenCalled();
    expect(deps.deleteLeads).not.toHaveBeenCalled();
    expect(deps.deleteProspectionCampaign).not.toHaveBeenCalled();
  });

  it("id invalide → 400 sans toucher au stockage", async () => {
    expect((await supprimer("/api/prospection/campaigns/abc")).status).toBe(400);
    expect(deps.getProspectionCampaign).not.toHaveBeenCalled();
  });

  it("exception → 500 sans détail", async () => {
    deps.deleteProspectionCampaign.mockRejectedValue(new Error("secret"));
    const r = await supprimer("/api/prospection/campaigns/7");
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ message: "delete_failed" });
  });
});
