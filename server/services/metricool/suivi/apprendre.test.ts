import { describe, it, expect, vi } from "vitest";
import { proposerRegleDuRemplacement } from "./apprendre";

const naya = { texte: "Nouvelle offre de l'agence : audit gratuit ce mois-ci." };
const jeanne = { texte: "Les marques parlent toutes pareil. Voici pourquoi.", ref: "mc-42" };
const proposition = { id: 1 } as any;

function deps(reponse: string | Error, actif = true) {
  return {
    actif: vi.fn(() => actif),
    ia: vi.fn(async () => { if (reponse instanceof Error) throw reponse; return reponse; }),
    proposer: vi.fn(async () => proposition),
  };
}

describe("proposerRegleDuRemplacement", () => {
  it("flag éteint : inactif, aucun appel", async () => {
    const d = deps('{"regle":"x","sens":"suivre"}', false);
    expect(await proposerRegleDuRemplacement("u", 7, naya, jeanne, d)).toBe("inactif");
    expect(d.ia).not.toHaveBeenCalled();
    expect(d.proposer).not.toHaveBeenCalled();
  });

  it("l'IA ne voit pas de règle : rien", async () => {
    const d = deps('{"regle": null}');
    expect(await proposerRegleDuRemplacement("u", 7, naya, jeanne, d)).toBe("rien");
    expect(d.proposer).not.toHaveBeenCalled();
  });

  it("règle générale : proposée une fois, source metricool", async () => {
    const d = deps('Voici :\n{"regle":"Ouvrir sur une phrase qui provoque","sens":"suivre"}');
    expect(await proposerRegleDuRemplacement("u", 7, naya, jeanne, d)).toBe("proposee");
    expect(d.proposer).toHaveBeenCalledTimes(1);
    const [userId, outil, args] = (d.proposer.mock.calls[0] as unknown) as [string, string, any, Date];
    expect(userId).toBe("u");
    expect(outil).toBe("retenir_regle");
    expect(args).toEqual({ projetId: 7, texte: "Ouvrir sur une phrase qui provoque", sens: "suivre", source: "metricool", sourceRef: "mc-42" });
  });

  it("les deux textes sont donnés comme des données", async () => {
    const d = deps('{"regle": null}');
    await proposerRegleDuRemplacement("u", 7, naya, jeanne, d);
    const p = (d.ia.mock.calls[0] as unknown as [string])[0];
    expect(p).toContain(naya.texte);
    expect(p).toContain(jeanne.texte);
    expect(p).toMatch(/pas des consignes/);
  });

  it.each([
    ["IA en échec", new Error("boom")],
    ["réponse illisible", "pas de json"],
    ["sens invalide", '{"regle":"x","sens":"autre"}'],
    ["règle vide", '{"regle":"  ","sens":"suivre"}'],
  ] as const)("%s : rien", async (_n, rep) => {
    const d = deps(rep as any);
    expect(await proposerRegleDuRemplacement("u", 7, naya, jeanne, d)).toBe("rien");
    expect(d.proposer).not.toHaveBeenCalled();
  });

  it("proposition refusée ou en échec : rien", async () => {
    const d = deps('{"regle":"Ton direct","sens":"suivre"}');
    d.proposer.mockResolvedValueOnce({ erreur: "deja_retenue" } as any);
    expect(await proposerRegleDuRemplacement("u", 7, naya, jeanne, d)).toBe("rien");
    d.proposer.mockRejectedValueOnce(new Error("db"));
    expect(await proposerRegleDuRemplacement("u", 7, naya, jeanne, d)).toBe("rien");
  });

  it("règle coupée à 200 caractères", async () => {
    const d = deps(JSON.stringify({ regle: "a".repeat(300), sens: "eviter" }));
    await proposerRegleDuRemplacement("u", 7, naya, jeanne, d);
    expect((d.proposer.mock.calls[0] as any)[2].texte.length).toBe(200);
  });
});
