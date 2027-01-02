// « Relire » : une personne à la fois, avec les messages qui l'atteindront vraiment. Sans base.
import { describe, expect, it } from "vitest";
import type { PersonneFil } from "@shared/fil-prospection";
import { construireRelire, type DonneesRelire } from "./fil-relire";

const MAINTENANT = new Date("2027-01-02T10:00:00Z");
const etape = (id: number, channel: string, o: any = {}) => ({ id, stepOrder: id - 50, channel, delayDays: 0, condition: "always", role: null, ...o });
const ETAPES = [
  etape(51, "email"),
  etape(52, "linkedin", { delayDays: 1, role: "invitation" }),
  etape(53, "linkedin", { delayDays: 1, condition: "if_invite_accepted", role: "premier_message" }),
  etape(54, "email", { delayDays: 6, condition: "if_invite_not_accepted", role: "relance" }),
];
const personne = (id: number, o: Partial<PersonneFil> = {}): PersonneFil => ({
  id, nom: `Personne ${id}`, poste: "Founder", entreprise: "Hartley", campagneId: 15, etape: "a_toi", motif: "relire", canal: null, le: null,
  email: "a@hartley.co", linkedin: true, valide: false, raison: null, avis: null, emailCherche: true, ...o,
});
const fiche = (id: number, o: any = {}) => ({
  id, company: "Hartley", stage: "messages_ready", validatedAt: null, linkedinConnectedAt: null, enrichedProfile: { langueMessages: "en" },
  prospectBrief: { declencheur: { fait: "Hartley ouvre à Bath", source: "actualite", date: "2026-12-20" }, angles: ["a"], raison: "Première boutique.", genereLe: "2026-12-26T10:00:00Z" }, ...o,
});
const texte = (leadId: number, stepId: number, o: any = {}) => ({
  leadId, stepId, subject: stepId === 51 ? "Bath" : null, body: "Hello, I saw that you are opening a shop in Bath and wanted to share one idea with you.", edited: true, qualite: "ok", defauts: null, ...o,
});
const vue = (o: Partial<DonneesRelire> = {}) => construireRelire({
  personnes: [personne(1)], fiches: [fiche(1)], campagne: { id: 15, langue: "en" }, etapes: ETAPES,
  messages: ETAPES.map((e) => texte(1, e.id)), partis: new Map(), maintenant: MAINTENANT, ...o,
});

describe("construireRelire", () => {
  it("les messages dans l'ordre où ils partent, chacun avec son délai et sa condition", () => {
    const [p] = vue();
    expect(p).toMatchObject({ id: 1, nom: "Personne 1", pourquoi: "Première boutique.", email: "a@hartley.co" });
    expect(p.messages.map((m) => [m.stepId, m.canal, m.invitation, m.apresJours, m.condition])).toEqual([
      [51, "email", false, null, null], [52, "linkedin", true, 1, null], [53, "linkedin", false, 1, "si_acceptee"], [54, "email", false, 6, "si_non_acceptee"],
    ]);
    expect(p.messages[0]).toMatchObject({ sujet: "Bath", ecrit: true, defauts: [], correction: null });
  });
  it("sans adresse e-mail, aucun e-mail à relire : l'invitation devient le premier message", () => {
    const [p] = vue({ personnes: [personne(1, { email: null })] });
    expect(p.messages.map((m) => [m.stepId, m.apresJours])).toEqual([[52, null], [53, 1]]);
  });
  it("ce qui est déjà parti ne se relit pas ; invitation acceptée, plus de condition", () => {
    const [p] = vue({ partis: new Map([[1, new Set([1, 2])]]), fiches: [fiche(1, { linkedinConnectedAt: MAINTENANT })] });
    expect(p.messages.map((m) => [m.stepId, m.condition])).toEqual([[53, null]]);
  });
  it("déjà dans ses relations : c'est un message qui part, pas une invitation", () => {
    const [p] = vue({ fiches: [fiche(1, { linkedinConnectedAt: MAINTENANT })] });
    expect(p.messages.every((m) => !m.invitation)).toBe(true);
  });
  it("sans profil LinkedIn, aucun e-mail ne dépend d'une invitation", () => {
    const [p] = vue({ personnes: [personne(1, { linkedin: false })] });
    expect(p.messages.map((m) => [m.stepId, m.condition])).toEqual([[51, null], [54, null]]);
  });
  it("la date mise par Naya se dit, sans passer pour un défaut", () => {
    const correction = { code: "duree_corrigee", raison: "…", avant: "in three weeks", apres: "on 16 January" };
    const [p] = vue({ messages: [texte(1, 51, { edited: false, defauts: [correction] })] });
    expect(p.messages[0]).toMatchObject({ correction: { avant: "in three weeks", apres: "on 16 January" }, defauts: [] });
  });
  it("ce qui bloque l'envoi se voit sur le message ; une simple réserve, non", () => {
    const objet = { code: "objet", raison: "Objet trop long." }, reserve = { code: "ton", raison: "Un peu froid." };
    const lu = (defauts: any[]) => vue({ messages: [texte(1, 51, { edited: false, qualite: "a_revoir", subject: "Un objet beaucoup trop long pour un premier e-mail envoyé à une inconnue", defauts })] })[0].messages[0].defauts;
    expect(lu([objet]).map((d) => d.code)).toContain("objet");
    expect(vue({ messages: [texte(1, 51, { defauts: [reserve] })] })[0].messages[0].defauts).toEqual([]);
  });
  it("un message pas encore écrit s'annonce comme tel", () => {
    const [p] = vue({ messages: [texte(1, 51)] });
    expect(p.messages.map((m) => m.ecrit)).toEqual([true, false, false, false]);
  });
  it("pourquoi lui écrire : le fait à défaut de raison ; rien quand la campagne est la seule raison", () => {
    const brief = (o: any) => vue({ fiches: [fiche(1, { prospectBrief: { ...fiche(1).prospectBrief, raison: "", ...o } })] })[0].pourquoi;
    expect(brief({})).toBe("Hartley ouvre à Bath");
    expect(brief({ declencheur: { fait: "Who's Next", source: "campagne" } })).toBeNull();
    expect(vue({ fiches: [fiche(1, { prospectBrief: null })] })[0].pourquoi).toBeNull();
  });
  it("une suite arrêtée repart tout de suite : elle ne prend pas de jour de départ", () => {
    expect(vue()[0].reprise).toBe(false);
    expect(vue({ personnes: [personne(1, { le: "2026-12-28T09:00:00Z" })] })[0].reprise).toBe(true);
  });
  it("garde si l'adresse a été cherchée", () => {
    expect(vue({ personnes: [personne(1, { email: null, emailCherche: false })] })[0].emailCherche).toBe(false);
  });
});
