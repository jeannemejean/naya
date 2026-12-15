import { describe, it, expect } from "vitest";
import { construireAFaire, etatProspect } from "./a-faire";

const V = new Date("2026-12-09T09:00:00Z");
const p = (o: Partial<Parameters<typeof etatProspect>[0]> = {}) =>
  ({ stage: "messages_ready", validatedAt: null, archivedAt: null, sequence: null, conversationATraiter: false, ...o });

describe("etatProspect", () => {
  it("archivé → autres", () => expect(etatProspect(p({ archivedAt: V }))).toBe("autres"));
  it("sans suite ou hors public → écartés", () => {
    expect(etatProspect(p({ stage: "no_follow" }))).toBe("ecartes");
    expect(etatProspect(p({ sequence: "excluded_audience", validatedAt: V }))).toBe("ecartes");
  });
  it("réponse à traiter ou séquence arrêtée par une réponse → ont répondu", () => {
    expect(etatProspect(p({ conversationATraiter: true, sequence: "active", validatedAt: V }))).toBe("ont_repondu");
    expect(etatProspect(p({ sequence: "stopped_replied", validatedAt: V }))).toBe("ont_repondu");
  });
  it("séquence finie → terminés", () => {
    for (const s of ["completed", "bounced", "failed", "unsubscribed"]) expect(etatProspect(p({ sequence: s, validatedAt: V }))).toBe("termines");
  });
  it("séquence qui tourne → en cours", () => {
    for (const s of ["active", "awaiting_linkedin", "paused"]) expect(etatProspect(p({ sequence: s, validatedAt: V }))).toBe("en_cours");
  });
  it("reprise après réponse : conversation traitée, séquence active → en cours", () => {
    expect(etatProspect(p({ sequence: "active", validatedAt: V, conversationATraiter: false }))).toBe("en_cours");
  });
  it("messages prêts non validés → à valider ; validé jamais inscrit → prêts", () => {
    expect(etatProspect(p())).toBe("a_valider");
    expect(etatProspect(p({ validatedAt: V }))).toBe("prets");
  });
  it("identifié sans messages → à préparer", () => {
    expect(etatProspect(p({ stage: "identified" }))).toBe("a_preparer");
    expect(etatProspect(p({ stage: null }))).toBe("a_preparer");
  });
  it("validé mais sorti de « messages prêts » : pas prêt (la salve ne le prendrait pas)", () => {
    expect(etatProspect(p({ stage: "connected", validatedAt: V }))).toBe("autres");
  });
});

const CAMPAGNES = [{ id: 9, nom: "Angleterre", active: true }, { id: 7, nom: "Lyon", active: false }];
const prospect = (id: number, campagneId: number | null, o: any = {}) =>
  ({ id, campagneId, stage: "messages_ready", validatedAt: null, archivedAt: null, test: false, sequence: null, conversationATraiter: false, ...o });

describe("construireAFaire", () => {
  const a = construireAFaire({
    campagnes: CAMPAGNES,
    prospects: [
      prospect(1, 9), prospect(2, 9), prospect(3, 9, { test: true }),
      prospect(4, 9, { validatedAt: V }), prospect(5, 7, { validatedAt: V }),
      prospect(6, 9, { validatedAt: V, sequence: "active", conversationATraiter: true }),
      prospect(7, 9, { validatedAt: V, sequence: "awaiting_linkedin" }),
      prospect(8, 7, { sequence: "paused" }),
      prospect(10, null), prospect(11, null, { archivedAt: V }),
    ],
    linkedinAEnvoyer: [{ leadId: 7, campagneId: 9, bloquant: true }, { leadId: 6, campagneId: 9, bloquant: false }],
    salves: [{ id: 3, campagneId: 9, parJour: 3, enAttente: 6, prochainEnvoi: new Date("2026-12-15T09:00:00Z") }, { id: 2, campagneId: 9, parJour: 5, enAttente: 0, prochainEnvoi: null }],
  });
  const ligne = (type: string, c: number) => a.lignes.find((l) => l.type === type && l.campagneId === c);

  it("messages à valider, hors prospect test", () => {
    expect(ligne("a_valider", 9)).toEqual({ type: "a_valider", campagneId: 9, campagneNom: "Angleterre", nombre: 2, prospectIds: [1, 2] });
  });
  it("prêts pour une salve seulement sur une campagne active", () => {
    expect(ligne("prets_pour_salve", 9)?.prospectIds).toEqual([4]);
    expect(ligne("prets_pour_salve", 7)).toBeUndefined();
  });
  it("réponses à traiter et LinkedIn bloquants", () => {
    expect(ligne("reponses_a_traiter", 9)?.prospectIds).toEqual([6]);
    expect(ligne("linkedin_a_envoyer", 9)?.prospectIds).toEqual([7]);
  });
  it("séquence retenue faute de validation", () => {
    expect(ligne("retenus_sans_validation", 7)?.prospectIds).toEqual([8]);
  });
  it("aucune ligne à zéro, ordre des types", () => {
    expect(a.lignes.every((l) => l.nombre > 0)).toBe(true);
    const ordre = ["a_valider", "linkedin_a_envoyer", "reponses_a_traiter", "retenus_sans_validation", "prets_pour_salve"];
    const types = a.lignes.map((l) => ordre.indexOf(l.type));
    expect([...types].sort((x, y) => x - y)).toEqual(types);
  });
  it("comptes par état hors test, états de chaque prospect test compris", () => {
    expect(a.comptes[9]).toMatchObject({ a_valider: 2, prets: 1, ont_repondu: 1, en_cours: 1 });
    expect(a.etats[3]).toBe("a_valider");
  });
  it("salve en cours et prospects sans campagne", () => {
    expect(a.salvesEnCours).toEqual([{ campagneId: 9, campagneNom: "Angleterre", salveId: 3, parJour: 3, enAttente: 6, prochainEnvoi: "2026-12-15T09:00:00.000Z" }]);
    expect(a.sansCampagne).toBe(1);
  });
});

describe("à préparer", () => {
  it("une ligne « à préparer » par campagne, en dernier", () => {
    const a = construireAFaire({
      campagnes: [{ id: 9, nom: "Angleterre", active: true }],
      prospects: [prospect(1, 9), prospect(2, 9, { stage: "identified" }), prospect(3, 9, { stage: "identified", test: true })],
      linkedinAEnvoyer: [], salves: [],
    });
    expect(a.lignes.map((l) => l.type)).toEqual(["a_valider", "a_preparer"]);
    expect(a.lignes[1].prospectIds).toEqual([2]);
    expect(a.comptes[9].a_preparer).toBe(1);
  });
});
