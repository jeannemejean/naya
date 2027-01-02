// « L'objectif a changé » : elle le réécrit et lui donne une date. Dépendances en mémoire.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { changerObjectif, type DepsObjectifChange, type ObjectifLu } from "./objectif-change";

const ANCIEN: ObjectifLu = { id: 8, projetId: 16, titre: "Publier régulièrement.", description: "Photos", cible: "3", actuel: "1", periode: "6 mois", echeance: null, statut: "active", strategie: false };
let d: { [K in keyof DepsObjectifChange]: ReturnType<typeof vi.fn> };
let ordre: string[];
beforeEach(() => {
  ordre = [];
  const note = (nom: string) => vi.fn(async () => { ordre.push(nom); });
  d = {
    projet: vi.fn(async (_u, id) => (id === 16 ? { id: 16, nom: "Marque personnelle" } : null)),
    objectif: vi.fn(async (_u, id) => (id === 8 ? ANCIEN : id === 99 ? { ...ANCIEN, id: 99, projetId: 17 } : null)),
    retenir: note("retenir"), oublier: note("oublier"), maj: note("maj"),
  };
});
const changer = (titre: string, echeance: string | null = "2027-06-30", x: object = {}) =>
  changerObjectif(d as unknown as DepsObjectifChange, { userId: "u1", projetId: 16, objectifId: 8, titre, echeance, aujourdhui: "2027-01-02", ...x });

describe("changerObjectif", () => {
  it("le même objectif prend son nouveau texte et sa date ; ce qui mesurait l'ancien repart de zéro", async () => {
    expect(await changer("  Signer deux\n conférences ")).toEqual({ ok: true, titre: "Signer deux conférences" });
    expect(d.maj).toHaveBeenCalledWith(8, {
      title: "Signer deux conférences", dueDate: new Date("2027-06-30T12:00:00Z"), description: null, targetValue: null, currentValue: null, timeframe: null,
    });
  });
  it("l'ancien n'est pas perdu : gardé en mémoire, avec son chiffre, et dit comme remplacé", async () => {
    await changer("Signer deux conférences");
    const [u, projet, contenu, fil, type] = d.retenir.mock.calls[0];
    expect([u, projet, fil, type]).toEqual(["u1", 16, "founder", "ancien_objectif:o8"]);
    expect(contenu).toMatch(/^Ancien objectif, remplacé le 2 janvier 2027 \(Marque personnelle\) :\n/);
    for (const x of ["Publier régulièrement.", "Photos", "chiffre visé : 3", "où il en était : 1", "Nouvel objectif : Signer deux conférences"]) expect(contenu).toContain(x);
  });
  it("ses réponses sur l'ancien (chiffre, date) ne valent plus pour le nouveau, et sont écartées avant le changement", async () => {
    await changer("Signer deux conférences");
    expect(d.oublier).toHaveBeenCalledWith("u1", 16, ["reponse:objectif_cible:o8", "reponse:objectif_actuel:o8", "reponse:objectif_echeance:o8"]);
    // Une panne au milieu laisse l'ancien en place : elle recommence, et rien ne manque.
    expect(ordre).toEqual(["retenir", "oublier", "maj"]);
  });
  it("sans date : l'ancienne ne reste pas sur le nouvel objectif, Naya la redemandera", async () => {
    d.objectif.mockResolvedValue({ ...ANCIEN, echeance: new Date("2027-03-01T12:00:00Z") });
    await changer("Signer deux conférences", null);
    expect(d.maj).toHaveBeenCalledWith(8, expect.objectContaining({ dueDate: null }));
  });
  it("même texte, une date : seule la date change, son chiffre reste", async () => {
    expect(await changer(" Publier régulièrement. ")).toEqual({ ok: true, titre: "Publier régulièrement." });
    expect(d.maj).toHaveBeenCalledWith(8, { dueDate: new Date("2027-06-30T12:00:00Z") });
    expect(d.oublier).not.toHaveBeenCalled();
    expect(d.retenir).not.toHaveBeenCalled();
  });
  it("même texte et pas de date : rien n'a changé, rien n'est écrit", async () => {
    expect(await changer("Publier régulièrement.", null)).toEqual({ erreur: "rien_de_change" });
  });
  it("date illisible ou déjà passée : refusée, rien n'est écrit ; aujourd'hui est accepté", async () => {
    expect(await changer("Autre chose", "2027-02-30")).toEqual({ erreur: "date_invalide" });
    expect(await changer("Autre chose", "2027-01-01")).toEqual({ erreur: "date_passee" });
    expect(d.maj).not.toHaveBeenCalled();
    expect(await changer("Autre chose", "2027-01-02")).toMatchObject({ ok: true });
  });
  it("projet ou objectif d'une autre, objectif d'un autre projet : introuvable", async () => {
    expect(await changer("Autre", null, { projetId: 3 })).toEqual({ erreur: "projet_introuvable" });
    expect(await changer("Autre", null, { objectifId: 4 })).toEqual({ erreur: "objectif_introuvable" });
    expect(await changer("Autre", null, { objectifId: 99 })).toEqual({ erreur: "objectif_introuvable" });
  });
  it("fenêtre restée ouverte : un objectif déjà atteint ou porté par une stratégie n'est pas réécrit", async () => {
    d.objectif.mockResolvedValue({ ...ANCIEN, statut: "completed" });
    expect(await changer("Autre")).toEqual({ erreur: "objectif_termine" });
    d.objectif.mockResolvedValue({ ...ANCIEN, strategie: true });
    expect(await changer("Autre")).toEqual({ erreur: "strategie_en_cours" });
    for (const f of [d.retenir, d.oublier, d.maj]) expect(f).not.toHaveBeenCalled();
  });
});
