import { describe, expect, it, vi } from "vitest";
import { relireSemaine, type DepsRelecture } from "./relire";
import type { PiecePlan } from "../budget/pieces";
import type { CampagneSemaine } from "../budget/ecrire-semaine";
import type { PostPublie } from "./signaux";

const piece = (o: Partial<PiecePlan> = {}): PiecePlan => ({
  phase: 1, week: "Week 2", platform: "instagram", format: "Carousel", angle: "A", pillar: "regard", goal: "", copyDirections: "c", ...o,
});
// Campagne débutant le 30 nov. 2026 : la semaine du 7 déc. est sa semaine 2.
const campagne = (plan: PiecePlan[] = [piece({ angle: "A" }), piece({ week: "Week 4", angle: "C" })]): CampagneSemaine => ({
  id: 6, projectId: 15, startDate: "2026-11-30", endDate: null, channels: null, contentPlan: plan, phases: null,
});
const publie = (id: number, texte: string): PostPublie => ({
  id, titre: `Post ${id}`, format: "Carousel", pilier: null, forme: null, plateforme: "instagram", campagneId: 6,
  publieLe: "2026-12-02T09:00:00Z", texte, platformPostId: null,
});
const MAINTENANT = new Date("2026-12-04T07:00:00Z");

function deps(over: Partial<DepsRelecture> = {}): DepsRelecture {
  return {
    campagne: vi.fn(async () => ({ nom: "Saisons", objectif: "Signer 3 clients", coreMessage: "Le regard", phases: [{ number: 1, name: "Éveil", objective: "Se faire voir" }], messagingFramework: { proofPoints: ["preuve"] }, lectures: [] })),
    postsPublies: vi.fn(async () => [publie(1, "premier post de la semaine sur le luxe"), publie(2, "second post de la semaine sur la beauté")]),
    stats: vi.fn(async () => [
      { reseau: "instagram", publieLe: "2026-12-02T10:00:00Z", texte: "premier post de la semaine sur le luxe", url: null, portee: 1, vues: 100, interactions: 1, enregistrements: 5, partages: 1 },
    ]),
    messages: vi.fn(async () => [{ contentId: 2, type: "message_prive", prospect: true, categorie: "a_toi" }]),
    engagement: vi.fn(async () => ({ posts: [], personnes: [] })),
    formes: vi.fn(async () => ["regard"]),
    ecrire: vi.fn(async () => JSON.stringify({ lecture: "Le second post a ouvert une conversation.", pieces: [{ index: 0, decision: "adapter", angle: "A bis", pourquoi: "Le post 2 a ouvert une conversation avec un prospect." }] })),
    enregistrer: vi.fn(async () => true),
    titresPrevus: vi.fn(async () => new Set<string>()),
    ...over,
  };
}

describe("relireSemaine", () => {
  it("lit la réception, demande à l'IA, applique et enregistre plan + lecture", async () => {
    const d = deps();
    const r = await relireSemaine("u", campagne(), "2026-12-07", MAINTENANT, d);
    expect(r.contentPlan[0].angle).toBe("A bis");
    const prompt = (d.ecrire as any).mock.calls[0][2] as string;
    expect(prompt).toContain("1 conversation");
    expect(prompt.indexOf("Post 2")).toBeLessThan(prompt.indexOf("Post 1")); // la conversation d'abord
    const [cid, plan, lecture, avant] = (d.enregistrer as any).mock.calls[0];
    expect(cid).toBe(6);
    expect(plan[0].angle).toBe("A bis");
    expect(avant[0].angle).toBe("A");
    expect(lecture).toMatchObject({ lundi: "2026-12-07", texte: "Le second post a ouvert une conversation.", postsLus: 2, metricool: "ok" });
    expect(lecture.changements).toHaveLength(1);
  });

  it("déjà lue pour ce lundi : rien, pas d'IA", async () => {
    const d = deps({ campagne: vi.fn(async () => ({ nom: "S", objectif: "", coreMessage: null, phases: null, messagingFramework: null, lectures: [{ lundi: "2026-12-07", texte: "", changements: [], postsLus: 0, metricool: "ok" as const }] })) });
    const c = campagne();
    expect(await relireSemaine("u", c, "2026-12-07", MAINTENANT, d)).toBe(c);
    expect(d.ecrire).not.toHaveBeenCalled();
    expect(d.enregistrer).not.toHaveBeenCalled();
  });

  it("aucune pièce à écrire cette semaine : rien", async () => {
    const d = deps();
    const c = campagne([piece({ week: "Week 4" })]);
    expect(await relireSemaine("u", c, "2026-12-07", MAINTENANT, d)).toBe(c);
    expect(d.postsPublies).not.toHaveBeenCalled();
  });

  it("moins de 2 posts mesurés : note « sans recul », plan inchangé, pas d'IA", async () => {
    const d = deps({ postsPublies: vi.fn(async () => [publie(1, "premier post de la semaine sur le luxe")]) });
    const c = campagne();
    expect(await relireSemaine("u", c, "2026-12-07", MAINTENANT, d)).toBe(c);
    expect(d.ecrire).not.toHaveBeenCalled();
    const [, plan, lecture] = (d.enregistrer as any).mock.calls[0];
    expect(plan).toEqual(c.contentPlan);
    expect(lecture).toMatchObject({ sansRecul: true, postsLus: 1, changements: [] });
  });

  it("Metricool illisible : lit le reste et le dit", async () => {
    const d = deps({
      stats: vi.fn(async () => "illisible" as const),
      messages: vi.fn(async () => [
        { contentId: 1, type: "commentaire", prospect: false, categorie: "simple" },
        { contentId: 2, type: "message_prive", prospect: true, categorie: "a_toi" },
      ]),
    });
    await relireSemaine("u", campagne(), "2026-12-07", MAINTENANT, d);
    expect((d.ecrire as any).mock.calls[0][2]).toMatch(/Metricool/);
    expect((d.enregistrer as any).mock.calls[0][2].metricool).toBe("illisible");
  });

  it("une réponse illisible de l'IA ne retouche rien et n'enregistre rien (nouvel essai le lendemain)", async () => {
    const d = deps({ ecrire: vi.fn(async () => "désolée") });
    const c = campagne();
    expect(await relireSemaine("u", c, "2026-12-07", MAINTENANT, d)).toBe(c);
    expect(d.enregistrer).not.toHaveBeenCalled();
  });

  it("si le plan a changé entre-temps, l'enregistrement refuse et la campagne reste telle quelle", async () => {
    const d = deps({ enregistrer: vi.fn(async () => false) });
    const c = campagne();
    expect(await relireSemaine("u", c, "2026-12-07", MAINTENANT, d)).toBe(c);
  });

  it("rapproche les réactions LinkedIn lues par l'engagement", async () => {
    const d = deps({
      postsPublies: vi.fn(async () => [publie(1, "premier post de la semaine sur le luxe"), { ...publie(3, "post linkedin sur les marques de mode"), plateforme: "linkedin" }]),
      engagement: vi.fn(async () => ({ posts: [{ cle: "urn:9", texte: "post linkedin sur les marques de mode et la suite", publieLe: "2026-12-02T08:00:00Z" }], personnes: [{ postCle: "urn:9", statut: "retenu" }] })),
    });
    await relireSemaine("u", campagne(), "2026-12-07", MAINTENANT, d);
    expect((d.ecrire as any).mock.calls[0][2]).toContain("1 personne de la cible");
  });
});

describe("relireSemaine (corrections)", () => {
  it("une pièce déjà postée n'est ni relue ni offerte ; toutes déjà postées : pas d'IA", async () => {
    const d = deps({ titresPrevus: vi.fn(async () => new Set(["A"])) });
    const c = campagne();
    expect(await relireSemaine("u", c, "2026-12-07", MAINTENANT, d)).toBe(c);
    expect(d.ecrire).not.toHaveBeenCalled();
  });

  it("demande les sujets dans la langue de la pièce", async () => {
    const d = deps();
    await relireSemaine("u", campagne([piece({ angle: "A", langue: "en" }), piece({ week: "Week 4", angle: "C" })]), "2026-12-07", MAINTENANT, d);
    const prompt = (d.ecrire as any).mock.calls[0][2] as string;
    expect(prompt).toContain('"langue": "en"');
    expect(prompt).toMatch(/langue de la pièce/);
  });
});
