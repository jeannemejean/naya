// Garde de publication de la validation client (lot 8) : attente pendant la grâce de 3 h,
// puis échec « validation_manquante » / « validation_refusee » avec l'alerte habituelle.
import { describe, it, expect, vi } from "vitest";

vi.mock("../../db", () => ({ db: {} }));
const { traiterAttentesValidation, sqlBloqueParValidation, sqlValideDansLaGrace } = await import("./garde-publication");
const { PgDialect } = await import("drizzle-orm/pg-core");

const MAINTENANT = new Date("2026-11-23T12:00:00Z");
const ilYa = (min: number) => new Date(MAINTENANT.getTime() - min * 60_000);
const post = (id: number, min: number, statut = "a_valider", postFormat: string | null = "feed_image") => ({ id, userId: "u1", title: `Post ${id}`, platform: "instagram", postFormat, scheduledFor: ilYa(min), validationStatut: statut });

function fauxDeps(posts: any[], echoue = true) {
  return {
    enAttente: vi.fn(async () => posts),
    echouer: vi.fn(async () => echoue),
    journaliser: vi.fn(async () => {}),
    signalerEchec: vi.fn(async () => {}),
  };
}

describe("traiterAttentesValidation", () => {
  it("pendant la grâce : le post attend, rien n'est écrit", async () => {
    const deps = fauxDeps([post(1, 5), post(2, 179)]);
    expect(await traiterAttentesValidation(MAINTENANT, deps)).toEqual({ attente: 2, echecs: 0 });
    expect(deps.echouer).not.toHaveBeenCalled();
    expect(deps.signalerEchec).not.toHaveBeenCalled();
  });
  it("grâce écoulée : échec « validation_manquante », historique et alerte", async () => {
    const deps = fauxDeps([post(1, 5), post(2, 181)]);
    expect(await traiterAttentesValidation(MAINTENANT, deps)).toEqual({ attente: 1, echecs: 1 });
    expect(deps.echouer).toHaveBeenCalledWith(2, "validation_manquante", MAINTENANT);
    expect(deps.journaliser).toHaveBeenCalledWith("u1", 2, "echec", { raison: "validation_manquante" });
    expect(deps.signalerEchec).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }), "validation_manquante");
  });
  it("une story attend le client jusqu'à la fin de sa journée, au-delà des 3 h", async () => {
    // MAINTENANT = 13 h à Paris : une story de 9 h (240 min) attend encore ; une photo de 9 h échoue.
    const deps = fauxDeps([post(5, 240, "a_valider", "story"), post(6, 240)]);
    expect(await traiterAttentesValidation(MAINTENANT, deps)).toEqual({ attente: 1, echecs: 1 });
    expect(deps.echouer).toHaveBeenCalledWith(6, "validation_manquante", MAINTENANT);
  });
  it("refusé : « validation_refusee »", async () => {
    const deps = fauxDeps([post(3, 240, "refusee")]);
    await traiterAttentesValidation(MAINTENANT, deps);
    expect(deps.signalerEchec).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), "validation_refusee");
  });
  it("validé ou modifié entre-temps (la mise à jour conditionnelle ne touche rien) : ni historique ni alerte", async () => {
    const deps = fauxDeps([post(4, 300)], false);
    expect(await traiterAttentesValidation(MAINTENANT, deps)).toEqual({ attente: 0, echecs: 0 });
    expect(deps.journaliser).not.toHaveBeenCalled();
    expect(deps.signalerEchec).not.toHaveBeenCalled();
  });
});

describe("sqlBloqueParValidation", () => {
  it("ne vise que « à valider » / « refusé » d'une marque dont la validation est active", () => {
    const chunks = JSON.stringify((sqlBloqueParValidation as any).queryChunks.filter((c: any) => c?.value).map((c: any) => c.value));
    expect(chunks).toContain("'a_valider', 'refusee'");
    expect(chunks).toContain("validation_projet");
    expect(chunks).toContain("vp.actif = true");
  });
});

describe("sqlValideDansLaGrace", () => {
  it("la grâce de 3 h ne vaut que si la validation de la marque est active", () => {
    const q = new PgDialect().sqlToQuery(sqlValideDansLaGrace(MAINTENANT)).sql;
    expect(q).toContain("'validee'");
    expect(q).toContain("validation_projet");
    expect(q).toContain("vp.actif = true");
  });
  it("une story validée par le client part encore jusqu'à la fin de sa journée", () => {
    const q = new PgDialect().sqlToQuery(sqlValideDansLaGrace(MAINTENANT));
    expect(q.sql).toContain(`coalesce("content"."post_format", '') = 'story'`);
    expect(q.params).toContainEqual(new Date("2026-11-22T23:00:00.000Z"));
  });
});
