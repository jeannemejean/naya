// La vue du fil : des lignes lues en base aux personnes affichées. Sans base.
import { describe, expect, it } from "vitest";
import { RAISON_VALIDATION_MANQUANTE } from "../prospection-validation";
import { construireFil, type DonneesFil, type LigneFil } from "./fil-vue";

const MAINTENANT = new Date("2027-01-02T10:00:00Z");
const fait = { fait: "Kemi Telford expose à Who's Next", source: "actualite", date: "2026-12-20" };
const ligne = (id: number, o: Partial<LigneFil> = {}): LigneFil => ({
  id, campagneId: 15, nom: `Personne ${id}`, poste: "Founder", entreprise: "Kemi Telford", marqueLinkedin: null, posteLinkedin: null,
  email: null, linkedinUrl: "https://linkedin.com/in/x", stage: "messages_ready", validatedAt: null, archivedAt: null, tags: [],
  enriched: true, enrichedAt: new Date("2026-12-26"), connecteLe: null, rechercheEmail: { statut: "introuvable" }, attention: null,
  briefPresent: true, declencheur: fait, briefEdite: false, briefGenereLe: "2026-12-26T10:00:00Z", briefRaison: "Premier salon.",
  verdict: null, confiance: null, verdictRaison: null, exclusionRaison: null, messageFiche: true, ...o,
});
const donnees = (lignes: LigneFil[], o: Partial<DonneesFil> = {}): DonneesFil => ({
  lignes, maintenant: MAINTENANT, rechercheOuverte: true,
  campagnes: [{ id: 15, salon: true }, { id: 9, salon: false }],
  etapes: [
    { campagneId: 15, stepOrder: 1, channel: "email", delayDays: 0, condition: "always" },
    { campagneId: 15, stepOrder: 2, channel: "linkedin", delayDays: 1, condition: "always" },
  ],
  messages: lignes.map((l) => ({ leadId: l.id, n: 4, edites: 0 })),
  sequences: [], touches: [], envois: [], aTraiter: [], ...o,
});
const une = (l: Partial<LigneFil>, o: Partial<DonneesFil> = {}) => construireFil(donnees([ligne(1, l)], o)).personnes[0];

describe("construireFil", () => {
  it("à relire : ses moyens de contact, et l'adresse dite introuvable seulement après recherche", () => {
    expect(une({})).toMatchObject({ id: 1, etape: "a_toi", motif: "relire", email: null, linkedin: true, entreprise: "Kemi Telford", valide: false });
    expect(une({ rechercheEmail: null })).toMatchObject({ etape: "prepare", motif: "recherche_email" });
    expect(une({ rechercheEmail: null, email: "hello@kemi.com" })).toMatchObject({ etape: "a_toi", email: "hello@kemi.com" });
  });
  it("validée au téléphone sans recherche d'adresse : Naya ne la cherchera pas, elle attend seulement d'être programmée", () => {
    expect(une({ rechercheEmail: null, validatedAt: MAINTENANT })).toMatchObject({ etape: "a_toi", motif: "relire", valide: true });
  });
  it("programmée : le canal qui l'atteindra, et sa date", () => {
    const le = new Date("2027-01-04T08:00:00Z");
    const sequences = [{ leadId: 1, status: "active", nextRunAt: le, lastStepSentAt: null }];
    expect(une({ validatedAt: MAINTENANT }, { sequences })).toMatchObject({ etape: "en_route", motif: "programme", canal: "linkedin", le: le.toISOString() });
    expect(une({ validatedAt: MAINTENANT, email: "a@b.co" }, { sequences })).toMatchObject({ canal: "email" });
  });
  it("programmée, mais la suite dépend de l'invitation déjà partie : on attend l'acceptation, sans date", () => {
    const sequences = [{ leadId: 1, status: "active", nextRunAt: new Date("2027-01-04T08:00:00Z"), lastStepSentAt: null }];
    const o = {
      sequences, envois: [{ leadId: 1, stepOrder: 1 }],
      etapes: [{ campagneId: 15, stepOrder: 1, channel: "linkedin", delayDays: 0, condition: "always" }, { campagneId: 15, stepOrder: 2, channel: "linkedin", delayDays: 1, condition: "if_invite_accepted" }],
    };
    expect(une({ validatedAt: MAINTENANT }, o)).toMatchObject({ etape: "en_route", motif: "invitation", canal: "linkedin", le: null });
    // Acceptée : c'est un message qui part, à la date dite.
    expect(une({ validatedAt: MAINTENANT, connecteLe: MAINTENANT }, o)).toMatchObject({ motif: "programme", canal: "linkedin", connecte: true, le: "2027-01-04T08:00:00.000Z" });
  });
  it("arrêtée faute d'accord : « à relire » le dit déjà, pas de mise en garde en plus", () => {
    const sequences = [{ leadId: 1, status: "paused", nextRunAt: null, lastStepSentAt: MAINTENANT }];
    expect(une({ attention: RAISON_VALIDATION_MANQUANTE }, { sequences })).toMatchObject({ motif: "relire", raison: null });
    expect(une({ attention: "Ce message ressemble trop au précédent." }, { sequences }).raison).toBe("Ce message ressemble trop au précédent.");
  });
  it("partie : le dernier canal et sa date", () => {
    const d = new Date("2026-12-30T09:00:00Z");
    const sequences = [{ leadId: 1, status: "active", nextRunAt: null, lastStepSentAt: d }];
    const p = une({ validatedAt: MAINTENANT, stage: "connection_sent" }, { sequences, touches: [{ leadId: 1, canal: "linkedin" }] });
    expect(p).toMatchObject({ etape: "en_route", motif: "invitation", canal: "linkedin", le: d.toISOString() });
  });
  it("à trier : l'avis de Naya, d'après la marque de sa fiche, de son profil LinkedIn ou de son poste", () => {
    const sansFait = { stage: "identified", declencheur: null, messageFiche: false, verdict: "attention_particuliere", confiance: "moyenne", verdictRaison: "Aucun site trouvé." };
    expect(une(sansFait)).toMatchObject({ motif: "trier", avis: "garder", raison: "Aucun site trouvé." });
    expect(une({ ...sansFait, entreprise: null })).toMatchObject({ avis: "ecarter" });
    expect(une({ ...sansFait, entreprise: null, marqueLinkedin: "Hartley" })).toMatchObject({ avis: "garder", entreprise: "Hartley" });
  });
  it("gardée au tri : ses messages s'écrivent", () => {
    const p = une({ stage: "identified", messageFiche: false, declencheur: { fait: "Who's Next", source: "campagne" }, briefGenereLe: "2027-01-02T09:00:00Z" }, { messages: [] });
    expect(p).toMatchObject({ etape: "prepare", motif: "redaction" });
  });
  it("un fait trop vieux : les messages sont à réécrire, ils ne se relisent pas", () => {
    const vieux = { ...fait, date: "2026-08-01" };
    expect(une({ declencheur: vieux })).toMatchObject({ etape: "prepare", motif: "redaction" });
    expect(une({ declencheur: vieux, briefEdite: true })).toMatchObject({ etape: "a_toi" });
    expect(une({ declencheur: vieux }, { messages: [{ leadId: 1, n: 4, edites: 1 }] })).toMatchObject({ etape: "a_toi" });
  });
  it("écartée, et pourquoi", () => {
    expect(une({ stage: "no_follow", exclusionRaison: "Déjà une relation" })).toMatchObject({ etape: "termine", motif: "ecarte", raison: "Déjà une relation" });
  });
  it("réponse à traiter d'abord ; les comptes suivent ; ni archivés, ni tests, ni campagne d'ailleurs", () => {
    const v = construireFil(donnees([ligne(1), ligne(2), ligne(3, { archivedAt: MAINTENANT }), ligne(4, { campagneId: 77 })], { aTraiter: [2] }));
    expect(v.personnes.map((p) => [p.id, p.motif])).toEqual([[2, "reponse"], [1, "relire"]]);
    expect(v.comptes[15]).toMatchObject({ a_toi: 2, reponse: 1, relire: 1 });
    expect(v.comptes[77]).toBeUndefined();
  });
  it("en route : les prochains départs d'abord", () => {
    const seq = (leadId: number, le: string) => ({ leadId, status: "active", nextRunAt: new Date(le), lastStepSentAt: null });
    const v = construireFil(donnees([ligne(1, { validatedAt: MAINTENANT }), ligne(2, { validatedAt: MAINTENANT })], { sequences: [seq(1, "2027-01-05"), seq(2, "2027-01-04")] }));
    expect(v.personnes.map((p) => p.id)).toEqual([2, 1]);
  });
  it("dit si l'adresse a été cherchée : « introuvable » ne s'écrit que dans ce cas", () => {
    expect(une({ rechercheEmail: { statut: "introuvable" } }).emailCherche).toBe(true);
    expect(une({ rechercheEmail: null }).emailCherche).toBe(false);
  });
});
