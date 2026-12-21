import { describe, expect, it } from "vitest";
import { trierEnvoyes, MESSAGE_DISPARU, type EnvoyeNaya } from "./envoyes";
import type { PostPlanifieMc } from "../client";

const LU_LE = new Date("2026-12-21T07:00:00.000Z");
const FENETRE = { debut: new Date("2026-12-20T00:00:00Z"), fin: new Date("2027-01-04T23:00:00Z") };

function lu(p: Partial<PostPlanifieMc> & { id: string }): PostPlanifieMc {
  return { reseau: "instagram", statut: "PENDING", prevuLe: "2026-12-22T09:00:00.000Z", texte: "", media: null, format: "reel",
    essaiNews: false, typeLinkedin: null, uuid: null, detail: null, ...p };
}
function envoye(p: Partial<EnvoyeNaya> & { id: number; metricoolRef: string }): EnvoyeNaya {
  return { uuid: null, scheduledFor: "2026-12-22T09:00:00.000Z", postStatus: "pending", envoyeLe: "2026-12-20T10:00:00.000Z", ...p };
}

describe("trierEnvoyes (posts envoyés par Naya, lus dans Metricool)", () => {
  it("un post envoyé par Naya n'est jamais traité comme écrit hors de Naya : retiré de la lecture", () => {
    const t = trierEnvoyes([lu({ id: "901" }), lu({ id: "950" })], [envoye({ id: 7, metricoolRef: "901:instagram" })], FENETRE, LU_LE);
    expect(t.externes.map((p) => p.id)).toEqual(["950"]);
    expect(t).toMatchObject({ publies: [], erreurs: [], references: [], disparus: [], disparusSuspendus: 0 });
  });

  it("reconnu par son uuid quand Metricool a changé son id : la référence suit", () => {
    const t = trierEnvoyes([lu({ id: "933", uuid: "uuid-901" })], [envoye({ id: 7, metricoolRef: "901:instagram", uuid: "uuid-901" })], FENETRE, LU_LE);
    expect(t.externes).toEqual([]);
    expect(t.references).toEqual([{ id: 7, ref: "933:instagram" }]);
  });

  it("publié dans Metricool : marqué publié dans Naya, à l'heure prévue", () => {
    const t = trierEnvoyes([lu({ id: "901", statut: "PUBLISHED", prevuLe: "2026-12-20T09:00:00.000Z" })],
      [envoye({ id: 7, metricoolRef: "901:instagram", scheduledFor: "2026-12-20T09:00:00.000Z" })], FENETRE, LU_LE);
    expect(t.publies).toEqual([{ id: 7, le: "2026-12-20T09:00:00.000Z" }]);
  });

  it("en erreur dans Metricool : échec avec le détail de Metricool ; un échec déjà posé n'est pas répété", () => {
    const t = trierEnvoyes(
      [lu({ id: "901", statut: "ERROR", detail: "Media expired" }), lu({ id: "902", statut: "ERROR" })],
      [envoye({ id: 7, metricoolRef: "901:instagram" }), envoye({ id: 8, metricoolRef: "902:instagram", postStatus: "failed" })], FENETRE, LU_LE);
    expect(t.erreurs).toEqual([{ id: 7, message: "Metricool n'a pas pu le publier : Media expired" }]);
  });

  it("disparu de Metricool : en échec ; jamais un post envoyé après la lecture, hors fenêtre, ou déjà en échec", () => {
    const t = trierEnvoyes([], [
      envoye({ id: 1, metricoolRef: "901:instagram" }),
      envoye({ id: 2, metricoolRef: "902:instagram", envoyeLe: "2026-12-21T07:00:30.000Z" }),
      envoye({ id: 3, metricoolRef: "903:instagram", scheduledFor: "2027-02-01T09:00:00.000Z" }),
      envoye({ id: 4, metricoolRef: "904:instagram", postStatus: "failed" }),
      envoye({ id: 5, metricoolRef: "905:instagram", postStatus: "uploading" }),
    ], FENETRE, LU_LE);
    expect(t.disparus).toEqual([1]);
    expect(MESSAGE_DISPARU).toBe("Il n'est plus dans Metricool : il ne partira pas.");
  });

  it("plus de 3 disparus d'un coup : rien n'est marqué (lecture tronquée ?)", () => {
    const envoyes = [1, 2, 3, 4].map((id) => envoye({ id, metricoolRef: `90${id}:instagram` }));
    const t = trierEnvoyes([], envoyes, FENETRE, LU_LE);
    expect(t.disparus).toEqual([]);
    expect(t.disparusSuspendus).toBe(4);
  });

  it("un post en cours de mise à jour (uploading) : ni référence changée, ni état touché", () => {
    const t = trierEnvoyes([lu({ id: "933", uuid: "uuid-901", statut: "PUBLISHED" })],
      [envoye({ id: 7, metricoolRef: "901:instagram", uuid: "uuid-901", postStatus: "uploading" })], FENETRE, LU_LE);
    expect(t.externes).toEqual([]);
    expect(t).toMatchObject({ publies: [], erreurs: [], references: [], disparus: [] });
  });
});
