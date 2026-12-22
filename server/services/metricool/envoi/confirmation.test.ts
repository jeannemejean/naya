import { describe, expect, it } from "vitest";
import { confirmerEnvoi } from "./confirmation";

const ENVOYE = {
  publicationDate: { dateTime: "2026-12-22T14:00:00", timezone: "Europe/Paris" },
  text: "Le texte", providers: [{ network: "instagram" }],
  media: ["https://media.naya.test/v.mp4"], autoPublish: true, draft: false,
  instagramData: { type: "REEL", audioConfiguration: { audioId: "2111814179306968", audioType: "music" } },
};
// Ce que Metricool rend : ses propres adresses de fichiers, son id, son uuid.
const LU = (p: Record<string, any> = {}) => ({
  id: 901, uuid: "u-1", draft: false,
  publicationDate: { dateTime: "2026-12-22T14:00:00", timezone: "Europe/Paris" },
  providers: [{ network: "instagram", status: "PENDING" }],
  media: ["https://static.metricool.com/x/v.mp4"],
  instagramData: { type: "REEL", audioConfiguration: { audioId: "2111814179306968", audioType: "music", title: "silly cat" } },
  ...p,
});

describe("confirmerEnvoi", () => {
  it("tout y est : programmé, avec l'id et l'uuid de Metricool", () => {
    expect(confirmerEnvoi(ENVOYE, "901", [LU({ id: 900 }), LU()])).toEqual({ ok: true, id: "901", uuid: "u-1" });
  });

  it("retrouvé par son uuid quand Metricool a changé l'id (modification)", () => {
    expect(confirmerEnvoi(ENVOYE, { uuid: "u-1" }, [LU({ id: 955 })])).toEqual({ ok: true, id: "955", uuid: "u-1" });
  });

  it("absent de la relecture : dit clairement", () => {
    expect(confirmerEnvoi(ENVOYE, "901", [])).toEqual({ ok: false, manques: ["Metricool ne montre pas le post après l'envoi."] });
  });

  it("chaque écart est dit, en clair", () => {
    const r = confirmerEnvoi(ENVOYE, "901", [LU({
      publicationDate: { dateTime: "2026-12-22T15:00:00", timezone: "Europe/Paris" },
      media: [], providers: [{ network: "facebook" }],
      instagramData: { type: "POST" },
    })]);
    expect(r).toEqual({
      ok: false, id: "901", uuid: "u-1",
      manques: [
        "Metricool l'a programmé à une autre heure (22/12 à 15:00).",
        "Instagram n'est pas dans les réseaux du post.",
        "Metricool n'a gardé aucun des fichiers (1 envoyé).",
        "Metricool l'a programmé en post au lieu de Reel.",
        "Metricool n'a pas gardé la musique.",
      ],
    });
  });

  it("le volume de la musique : dit s'il revient changé ; absent de la réponse, ou gardé, rien à dire", () => {
    const avec = (o: object) => ({ type: "REEL", audioConfiguration: { audioId: "2111814179306968", audioType: "music", ...o } });
    const envoye = { ...ENVOYE, instagramData: avec({ audioVolume: 35, videoVolume: 100 }) };
    const lu = (o: object) => confirmerEnvoi(envoye, "901", [LU({ instagramData: avec(o) })]);
    expect(lu({ audioVolume: 100, videoVolume: 100 })).toMatchObject({ ok: false, manques: ["Metricool n'a pas gardé le volume de la musique."] });
    expect(lu({ audioVolume: 35, videoVolume: 100 }).ok).toBe(true);
    expect(lu({}).ok).toBe(true);
  });

  it("même heure écrite dans un autre fuseau : pas d'écart", () => {
    expect(confirmerEnvoi(ENVOYE, "901", [LU({ publicationDate: { dateTime: "2026-12-22T13:00:00", timezone: "UTC" } })]).ok).toBe(true);
  });

  it("un fichier gardé sans adresse est un écart (il partirait vide)", () => {
    const r = confirmerEnvoi(ENVOYE, "901", [LU({ media: [""] })]);
    expect(r).toMatchObject({ ok: false, manques: ["Metricool a gardé un fichier sans adresse."] });
  });

  it("un réseau en erreur chez Metricool est un écart", () => {
    const r = confirmerEnvoi(ENVOYE, "901", [LU({ providers: [{ network: "instagram", status: "ERROR", detailedStatus: "Media upload failed" }] })]);
    expect(r).toMatchObject({ ok: false, manques: ["Metricool signale une erreur : Media upload failed"] });
  });
});
