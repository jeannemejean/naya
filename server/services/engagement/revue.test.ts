import { describe, expect, it, vi } from "vitest";
import { validerRevue, vueRevue, type DepsRevue } from "./revue";

const ligne = (id: number, leadId: number, x: any = {}) => ({
  id, cle: `li:${id}`, nom: `Nom ${id}`, titre: "Fondatrice", profilUrl: "u", reseau: "linkedin", compte: "perso", reaction: "like",
  postCle: "li:p", postForme: "regard", raison: "dans la cible", campagneId: 6, leadId, ...x,
});
const lead = (id: number, x: any = {}) => ({ id, prospectionCampaignId: 6, archivedAt: null, validatedAt: null, linkedinMessage: `msg ${id}`, emailMessage: null, ...x });

function deps(lignes: any[], leads: any[]): DepsRevue & Record<string, any> {
  return {
    enAttente: vi.fn(async () => lignes),
    leads: vi.fn(async (_u: string, ids: number[]) => new Map(leads.filter((l) => ids.includes(l.id)).map((l) => [l.id, l]))),
    messages: vi.fn(async (_u: string, l: any) => [{ canal: "linkedin" as const, stepId: 1, texte: l.linkedinMessage, aRevoir: false }]),
    campagnes: vi.fn(async () => [{ id: 6, nom: "Saisons" }, { id: 7, nom: "Autre" }]),
    extraits: vi.fn(async () => new Map([["li:p", "Notre regard sur la saison"]])),
    majPersonne: vi.fn(async () => {}),
    deplacer: vi.fn(async () => true),
    accepterARevoir: vi.fn(async () => {}),
    valider: vi.fn(async () => {}),
    archiverLead: vi.fn(async () => {}),
    cocherRevue: vi.fn(async () => {}),
  };
}

describe("vueRevue", () => {
  it("la revue liste les personnes en attente avec leurs messages", async () => {
    const v = await vueRevue("u", deps([ligne(1, 11)], [lead(11)]));
    expect(v.personnes[0]).toMatchObject({ id: 1, nom: "Nom 1", postExtrait: "Notre regard sur la saison", campagneId: 6, leadId: 11, dejaValide: false });
    expect(v.personnes[0].messages).toEqual([{ canal: "linkedin", stepId: 1, texte: "msg 11", aRevoir: false }]);
    expect(v.campagnes).toHaveLength(2);
  });
  it("un prospect supprimé ailleurs n'apparaît plus", async () => {
    const v = await vueRevue("u", deps([ligne(1, 11), ligne(2, 12), ligne(3, 13)], [lead(11), lead(13, { archivedAt: new Date() })]));
    expect(v.personnes.map((p) => p.id)).toEqual([1]);
  });
  it("un prospect validé ailleurs est montré comme déjà validé", async () => {
    const v = await vueRevue("u", deps([ligne(1, 11)], [lead(11, { validatedAt: new Date() })]));
    expect(v.personnes[0].dejaValide).toBe(true);
  });
});

describe("validerRevue", () => {
  it("valider : cochées validées, autres écartées et archivées", async () => {
    const d = deps([ligne(1, 11), ligne(2, 12)], [lead(11), lead(12)]);
    const r = await validerRevue("u", { retenus: [1] }, d);
    expect(r).toEqual({ retenus: 1, ecartes: 1, aRelire: 0, campagnes: [{ id: 6, nom: "Saisons" }] });
    expect(d.accepterARevoir).toHaveBeenCalledWith("u", 11);
    expect(d.valider).toHaveBeenCalledWith("u", 11);
    expect(d.majPersonne).toHaveBeenCalledWith(1, { statut: "retenu" });
    expect(d.majPersonne).toHaveBeenCalledWith(2, { statut: "ecarte" });
    expect(d.archiverLead).toHaveBeenCalledWith("u", 12);
    expect(d.valider).not.toHaveBeenCalledWith("u", 12);
    expect(d.cocherRevue).toHaveBeenCalled();
  });
  it("changer de campagne : messages réécrits, la personne reste à relire, rien n'est validé", async () => {
    const d = deps([ligne(1, 11)], [lead(11)]);
    const r = await validerRevue("u", { retenus: [1], campagnes: { 1: 7 } }, d);
    expect(d.deplacer).toHaveBeenCalledWith("u", 11, 7);
    expect(d.valider).not.toHaveBeenCalled();
    expect(d.majPersonne).toHaveBeenCalledWith(1, { campagneId: 7 });
    expect(r).toEqual({ retenus: 0, ecartes: 0, aRelire: 1, campagnes: [] });
  });
  it("un déplacement qui échoue : la personne reste en attente, rien n'est validé", async () => {
    const d = deps([ligne(1, 11)], [lead(11)]);
    d.deplacer.mockResolvedValue(false);
    const r = await validerRevue("u", { retenus: [1], campagnes: { 1: 7 } }, d);
    expect(d.valider).not.toHaveBeenCalled();
    expect(r).toEqual({ retenus: 0, ecartes: 0, aRelire: 1, campagnes: [] });
  });
  it("une campagne inconnue est ignorée", async () => {
    const d = deps([ligne(1, 11)], [lead(11)]);
    await validerRevue("u", { retenus: [1], campagnes: { 1: 999 } }, d);
    expect(d.deplacer).not.toHaveBeenCalled();
    expect(d.valider).toHaveBeenCalledWith("u", 11);
  });
  it("un id d'une autre utilisatrice est ignoré", async () => {
    const d = deps([ligne(1, 11)], [lead(11)]);
    const r = await validerRevue("u", { retenus: [1, 999] }, d);
    expect(r.retenus).toBe(1);
    expect(d.valider).toHaveBeenCalledTimes(1);
  });
  it("un prospect déjà validé ailleurs et non coché n'est pas écarté", async () => {
    const d = deps([ligne(1, 11)], [lead(11, { validatedAt: new Date() })]);
    const r = await validerRevue("u", { retenus: [] }, d);
    expect(r).toEqual({ retenus: 0, ecartes: 0, aRelire: 0, campagnes: [] });
    expect(d.archiverLead).not.toHaveBeenCalled();
    expect(d.majPersonne).toHaveBeenCalledWith(1, { statut: "retenu" });
  });
  it("le bilan nomme les campagnes où l'envoi reste à ouvrir : une fois chacune, seulement celles des retenues", async () => {
    const d = deps([ligne(1, 11), ligne(2, 12), ligne(3, 13), ligne(4, 14)], [lead(11), lead(12), lead(13, { prospectionCampaignId: 7 }), lead(14, { prospectionCampaignId: 8 })]);
    const r = await validerRevue("u", { retenus: [1, 2, 3] }, d);
    expect(r.campagnes).toEqual([{ id: 6, nom: "Saisons" }, { id: 7, nom: "Autre" }]);
  });
});
