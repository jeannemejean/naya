import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../storage", () => ({
  storage: {
    getLeadsByCampaign: vi.fn(), getLead: vi.fn(), updateLead: vi.fn(async () => ({})),
    getAllProspectionCampaignsEnCours: vi.fn(async () => []),
    getMessagesEcrits: vi.fn(async () => []), upsertLeadStepMessage: vi.fn(async () => {}),
  },
}));
vi.mock("../prospection-pipeline", () => ({ enrichProspects: vi.fn() }));
vi.mock("../prospection-access", async (io) => ({
  ...(await io<any>()),
  hasProspectionEnrichment: vi.fn(async () => true),
  getLinkedInRequestsThisWeek: vi.fn(async () => 3),
}));
vi.mock("../routines/garde", () => ({ gardeDepense: vi.fn(async () => null) }));
vi.mock("../prospection-verification", () => ({ synchroniserValidationsProspection: vi.fn(async () => ({})) }));
vi.mock("../email-finder", () => ({ emailFinderActif: vi.fn(() => false), chercherEmailPourLead: vi.fn(), noterAdresseIntrouvable: vi.fn(async () => {}) }));
const salons = vi.hoisted(() => ({ liste: [] as any[] }));
vi.mock("../salons/retenue-deps", () => ({ salonsDeRetenue: vi.fn(async () => salons.liste) }));
vi.mock("./ecrire-sequence", () => ({ ecrireSequence: vi.fn(async () => ({ steps: [], etapes: [] })) }));

import { storage } from "../../storage";
import * as pipeline from "../prospection-pipeline";
import * as access from "../prospection-access";
import * as garde from "../routines/garde";
import * as finder from "../email-finder";
import { ecrireSequence } from "./ecrire-sequence";
import { synchroniserValidationsProspection } from "../prospection-verification";
import { ADRESSES_PAR_PASSAGE, choisirAPreparer, daterLesMessages, preparerCampagne, redactionARefaire, relancerEcriture, passagePreparation, rechercherAdresses, _reinitialiser } from "./preparation-auto";

const MAINTENANT = new Date("2026-12-15T10:00:00Z");
const neuf = (id: number, o: any = {}) => ({ id, stage: "identified", enriched: false, archivedAt: null, validatedAt: null, tags: [], linkedinUrl: `https://linkedin.com/in/p${id}`, ...o });
const campagne = { id: 5, userId: "u1", name: "Angleterre", status: "active" };

describe("choisirAPreparer", () => {
  it("prend tous les prospects trouvés et pas encore préparés, sans quota par jour", () => {
    const r = choisirAPreparer([neuf(1), neuf(2), neuf(3), neuf(4), neuf(5)], 27, MAINTENANT, new Map());
    expect(r).toEqual({ ids: [1, 2, 3, 4, 5], enAttenteLimite: 0 });
  });
  it("ignore les déjà préparés, archivés, tests", () => {
    const r = choisirAPreparer([
      neuf(1, { enriched: true }), neuf(2, { stage: "messages_ready" }), neuf(3, { archivedAt: MAINTENANT }),
      neuf(4, { tags: ["naya_test"] }), neuf(5, { stage: null }),
    ], 27, MAINTENANT, new Map());
    expect(r.ids).toEqual([5]);
  });
  it("garde la limite LinkedIn de la semaine : ceux qui dépassent attendent", () => {
    const r = choisirAPreparer([neuf(1), neuf(2), neuf(3), neuf(4, { linkedinUrl: null })], 2, MAINTENANT, new Map());
    expect(r).toEqual({ ids: [1, 2, 4], enAttenteLimite: 1 });
  });
  it("limite atteinte : personne n'est préparé (l'enrichissement refuserait)", () => {
    const r = choisirAPreparer([neuf(1), neuf(2, { linkedinUrl: null })], 0, MAINTENANT, new Map());
    expect(r).toEqual({ ids: [], enAttenteLimite: 2 });
  });
  it("un prospect essayé il y a moins de 24 h n'est pas réessayé (pas de dépense en boucle)", () => {
    const essais = new Map([[1, MAINTENANT.getTime() - 3600_000], [2, MAINTENANT.getTime() - 25 * 3600_000]]);
    expect(choisirAPreparer([neuf(1), neuf(2)], 27, MAINTENANT, essais).ids).toEqual([2]);
  });
});

describe("preparerCampagne", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _reinitialiser();
    (ecrireSequence as any).mockReset().mockResolvedValue({ steps: [], etapes: [] });
    (access.hasProspectionEnrichment as any).mockResolvedValue(true);
    (access.getLinkedInRequestsThisWeek as any).mockResolvedValue(3);
    (pipeline.enrichProspects as any).mockImplementation(async (_u: string, _c: any, ids: number[]) => ({ enriched: ids.length, failed: 0, linkedin_requests_used: ids.length }));
    (storage.getLeadsByCampaign as any).mockResolvedValue([neuf(1), neuf(2)]);
    (storage.getLead as any).mockImplementation(async (id: number) => neuf(id, { stage: "messages_ready", enriched: true }));
  });

  it("prépare tous les nouveaux puis écrit TOUS leurs messages", async () => {
    (storage.getLeadsByCampaign as any)
      .mockResolvedValueOnce([neuf(1), neuf(2)])
      .mockResolvedValueOnce([neuf(1, { stage: "messages_ready", enriched: true }), neuf(2, { stage: "messages_ready", enriched: true })]);
    const r = await preparerCampagne("u1", campagne, MAINTENANT);
    expect(pipeline.enrichProspects).toHaveBeenCalledWith("u1", campagne, [1, 2]);
    expect((ecrireSequence as any).mock.calls.map((c: any[]) => [c[2].id, c[3]])).toEqual([[1, false], [2, false]]);
    expect(r).toEqual({ prepares: 2, etat: "ok", enAttenteLimite: 0 });
  });

  it("complète aussi les prospects déjà à valider dont la séquence est incomplète, une seule fois", async () => {
    (storage.getLeadsByCampaign as any).mockResolvedValue([
      neuf(7, { stage: "messages_ready", enriched: true }),
      neuf(8, { stage: "messages_ready", enriched: true, validatedAt: MAINTENANT }),
    ]);
    await preparerCampagne("u1", campagne, MAINTENANT);
    await preparerCampagne("u1", campagne, MAINTENANT);
    expect(pipeline.enrichProspects).not.toHaveBeenCalled();
    expect((ecrireSequence as any).mock.calls.map((c: any[]) => c[2].id)).toEqual([7]);
  });

  it("réécrit des messages complets dont le fait a vieilli depuis : sinon la personne resterait en préparation", async () => {
    const brief = (date: string) => ({ declencheur: { fait: "Nouvelle boutique", source: "actualite", date }, angles: ["a"], raison: "r", genereLe: "2026-12-01T10:00:00Z" });
    (storage.getLeadsByCampaign as any).mockResolvedValue([neuf(7, { stage: "messages_ready", enriched: true, prospectBrief: brief("2026-12-10") })]);
    await preparerCampagne("u1", campagne, MAINTENANT);
    await preparerCampagne("u1", campagne, new Date(MAINTENANT.getTime() + 2 * 3600_000));
    expect(ecrireSequence).toHaveBeenCalledTimes(1);
    (storage.getLeadsByCampaign as any).mockResolvedValue([neuf(7, { stage: "messages_ready", enriched: true, prospectBrief: brief("2025-12-10") })]);
    await preparerCampagne("u1", campagne, new Date(MAINTENANT.getTime() + 4 * 3600_000));
    expect(ecrireSequence).toHaveBeenCalledTimes(2);
  });

  it("offre sans enrichissement : rien n'est préparé", async () => {
    (access.hasProspectionEnrichment as any).mockResolvedValue(false);
    const r = await preparerCampagne("u1", campagne, MAINTENANT);
    expect(r.etat).toBe("plan");
    expect(pipeline.enrichProspects).not.toHaveBeenCalled();
    expect(ecrireSequence).not.toHaveBeenCalled();
  });

  it("limite LinkedIn atteinte : en attente, état « limite »", async () => {
    (access.getLinkedInRequestsThisWeek as any).mockResolvedValue(30);
    const r = await preparerCampagne("u1", campagne, MAINTENANT);
    expect(pipeline.enrichProspects).not.toHaveBeenCalled();
    expect(r).toEqual({ prepares: 0, etat: "limite", enAttenteLimite: 2 });
  });

  it("une rédaction ratée n'arrête pas les autres prospects", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    (storage.getLeadsByCampaign as any).mockResolvedValue([neuf(7, { stage: "messages_ready", enriched: true }), neuf(9, { stage: "messages_ready", enriched: true })]);
    (ecrireSequence as any).mockRejectedValueOnce(new Error("signature"));
    await preparerCampagne("u1", campagne, MAINTENANT);
    expect((ecrireSequence as any).mock.calls.map((c: any[]) => c[2].id)).toEqual([7, 9]);
    err.mockRestore();
  });

  // 15 déc. 2026, prospect 129 : audit et brief prêts, rédaction refusée par l'IA. Il restait
  // « enrichi » sans message, et plus rien ne le reprenait.
  describe("rédaction ratée : reprise", () => {
    const BRIEF = { declencheur: { fait: "Ouvre une boutique" }, angles: ["la boutique"] };
    const PLUS_TARD = new Date(MAINTENANT.getTime() + 61 * 60_000);
    const sansMessage = (o: any = {}) => neuf(9, { enriched: true, enrichedAt: new Date(MAINTENANT.getTime() - 3600_000), prospectBrief: BRIEF, linkedinMessage: null, emailMessage: null, ...o });
    const ecrit = (o: any = {}) => ({
      steps: [{ id: 1, channel: "linkedin" }, { id: 2, channel: "email" }],
      etapes: [{ stepId: 1, body: "Bonjour", erreur: false }, { stepId: 2, body: "Objet et corps", erreur: false }], ...o,
    });

    it("enrichi sans message : les messages sont écrits sans nouvelle collecte, puis à valider", async () => {
      (storage.getLeadsByCampaign as any).mockResolvedValue([sansMessage()]);
      (ecrireSequence as any).mockResolvedValueOnce(ecrit());
      await preparerCampagne("u1", campagne, MAINTENANT);
      expect(pipeline.enrichProspects).not.toHaveBeenCalled();
      expect(storage.updateLead).toHaveBeenCalledWith(9, "u1", expect.objectContaining({
        stage: "messages_ready", linkedinMessage: "Bonjour", emailMessage: "Objet et corps", validatedAt: null,
      }));
      expect(synchroniserValidationsProspection).toHaveBeenCalledWith("u1", undefined, { campaignId: 5 });
    });

    it("toujours en échec : rien n'est écrit sur la fiche, nouvel essai après une heure, pas avant", async () => {
      (storage.getLeadsByCampaign as any).mockResolvedValue([sansMessage()]);
      (ecrireSequence as any).mockResolvedValue(ecrit({ etapes: [{ stepId: 1, body: null, erreur: true }, { stepId: 2, body: null, erreur: true }] }));
      await preparerCampagne("u1", campagne, MAINTENANT);
      await preparerCampagne("u1", campagne, new Date(MAINTENANT.getTime() + 5 * 60_000));
      expect(ecrireSequence).toHaveBeenCalledTimes(1);
      expect(storage.updateLead).not.toHaveBeenCalled();
      await preparerCampagne("u1", campagne, PLUS_TARD);
      expect(ecrireSequence).toHaveBeenCalledTimes(2);
    });

    it("une étape ratée sur un prospect à valider est reprise elle aussi", async () => {
      (storage.getLeadsByCampaign as any).mockResolvedValue([neuf(7, { stage: "messages_ready", enriched: true })]);
      (ecrireSequence as any).mockResolvedValueOnce(ecrit({ etapes: [{ stepId: 1, body: "Bonjour", erreur: false }, { stepId: 2, body: null, erreur: true }] }));
      await preparerCampagne("u1", campagne, MAINTENANT);
      await preparerCampagne("u1", campagne, PLUS_TARD);
      await preparerCampagne("u1", campagne, new Date(PLUS_TARD.getTime() + 2 * 3600_000));
      expect(ecrireSequence).toHaveBeenCalledTimes(2);
    });

    // 22 déc. 2026, prospect 268 : son troisième message, jugé trop proche de l'invitation, n'était
    // pas gardé ; la séquence passait pour complète et personne ne le réécrivait.
    it("un message écarté car trop proche est réécrit une heure après, puis la séquence est complète", async () => {
      (storage.getLeadsByCampaign as any).mockResolvedValue([neuf(7, { stage: "messages_ready", enriched: true })]);
      (ecrireSequence as any).mockResolvedValueOnce(ecrit({ etapes: [{ stepId: 1, body: "Bonjour", erreur: false }, { stepId: 2, body: "Bonjour", erreur: false, tropProche: true }] }));
      await preparerCampagne("u1", campagne, MAINTENANT);
      await preparerCampagne("u1", campagne, new Date(MAINTENANT.getTime() + 5 * 60_000));
      expect(ecrireSequence).toHaveBeenCalledTimes(1);
      await preparerCampagne("u1", campagne, PLUS_TARD);
      await preparerCampagne("u1", campagne, new Date(PLUS_TARD.getTime() + 2 * 3600_000));
      expect(ecrireSequence).toHaveBeenCalledTimes(2);
    });

    it("toujours trop proche : trois essais au plus, puis c'est signalé dans les journaux", async () => {
      const avertir = vi.spyOn(console, "warn").mockImplementation(() => {});
      (storage.getLeadsByCampaign as any).mockResolvedValue([neuf(7, { stage: "messages_ready", enriched: true })]);
      (ecrireSequence as any).mockResolvedValue(ecrit({ etapes: [{ stepId: 1, body: "Bonjour", erreur: false }, { stepId: 2, body: "Bonjour", erreur: false, tropProche: true }] }));
      for (let h = 0; h < 6; h++) await preparerCampagne("u1", campagne, new Date(MAINTENANT.getTime() + h * 2 * 3600_000));
      expect(ecrireSequence).toHaveBeenCalledTimes(3);
      expect(avertir).toHaveBeenCalledTimes(1);
      expect(avertir.mock.calls[0].join(" ")).toMatch(/prospect 7.*trop proche/);
      avertir.mockRestore();
    });

    it("sans déclencheur (à compléter par l'utilisatrice), archivé, ou enrichi il y a longtemps : pas de reprise", async () => {
      (storage.getLeadsByCampaign as any).mockResolvedValue([
        sansMessage({ prospectBrief: { declencheur: null, angles: [] } }), sansMessage({ id: 10, archivedAt: MAINTENANT }),
        sansMessage({ id: 11, enrichedAt: new Date(MAINTENANT.getTime() - 30 * 86_400_000) }), sansMessage({ id: 12, linkedinMessage: "déjà" }),
      ]);
      await preparerCampagne("u1", campagne, MAINTENANT);
      expect(ecrireSequence).not.toHaveBeenCalled();
    });

    it("brief jamais écrit (IA en panne) : repris aussi", async () => {
      (storage.getLeadsByCampaign as any).mockResolvedValue([sansMessage({ prospectBrief: null })]);
      (ecrireSequence as any).mockResolvedValueOnce(ecrit());
      await preparerCampagne("u1", campagne, MAINTENANT);
      expect(storage.updateLead).toHaveBeenCalledTimes(1);
    });
  });

  it("deux passages simultanés sur la même campagne : le second ne fait rien (pas de double dépense)", async () => {
    let fin!: () => void;
    (pipeline.enrichProspects as any).mockImplementation(() => new Promise((r) => { fin = () => r({ enriched: 2, failed: 0, linkedin_requests_used: 2 }); }));
    const a = preparerCampagne("u1", campagne, MAINTENANT);
    await new Promise((r) => setTimeout(r, 0));
    const b = await preparerCampagne("u1", campagne, MAINTENANT);
    expect(b).toEqual({ prepares: 0, etat: "ok", enAttenteLimite: 0 });
    fin();
    await a;
    expect(pipeline.enrichProspects).toHaveBeenCalledTimes(1);
  });
});

describe("passagePreparation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _reinitialiser();
    (storage.getLeadsByCampaign as any).mockResolvedValue([]);
  });
  it("passe sur les campagnes actives ou en pause, jamais sans accès ni budget", async () => {
    (storage.getAllProspectionCampaignsEnCours as any).mockResolvedValue([campagne, { ...campagne, id: 6, userId: "u2" }]);
    (garde.gardeDepense as any).mockImplementation(async (u: string) => (u === "u2" ? { statut: "rien_a_faire", resume: "budget" } : null));
    await passagePreparation(MAINTENANT);
    expect((storage.getLeadsByCampaign as any).mock.calls.map((c: any[]) => c[0])).toEqual([5]);
  });
});

describe("rechercherAdresses : l'adresse se cherche pendant la préparation", () => {
  const lu = (id: number, o: any = {}) => neuf(id, { stage: "messages_ready", enriched: true, email: null, enrichedProfile: {}, ...o });
  const cherches = () => (finder.chercherEmailPourLead as any).mock.calls.map((c: any[]) => c[1]);
  beforeEach(() => {
    vi.clearAllMocks();
    _reinitialiser();
    (finder.emailFinderActif as any).mockReturnValue(true);
    (finder.chercherEmailPourLead as any).mockResolvedValue({ statut: "introuvable", domaine: "x" });
  });

  it("une fois par personne lue, sans attendre la validation", async () => {
    await rechercherAdresses("u1", [
      lu(1), lu(2, { stage: "identified" }), neuf(3), lu(4, { email: "a@b.com" }), lu(5, { enrichedProfile: { rechercheEmail: { statut: "introuvable" } } }),
      lu(6, { validatedAt: MAINTENANT }), lu(7, { archivedAt: MAINTENANT }), lu(8, { tags: ["naya_test"] }), lu(9, { stage: "no_follow" }),
      neuf(10, { stage: "messages_ready" }),
    ], MAINTENANT);
    expect(cherches()).toEqual([1, 2, 10]);
    expect((finder.chercherEmailPourLead as any).mock.calls[0]).toEqual(["u1", 1, { auto: true }]);
  });
  it("rien pour un compte où la recherche est fermée", async () => {
    (finder.emailFinderActif as any).mockReturnValue(false);
    await rechercherAdresses("u1", [lu(1)], MAINTENANT);
    expect(finder.chercherEmailPourLead).not.toHaveBeenCalled();
  });
  it("un nombre borné par passage", async () => {
    await rechercherAdresses("u1", Array.from({ length: ADRESSES_PAR_PASSAGE + 4 }, (_, i) => lu(i + 1)), MAINTENANT);
    expect(cherches()).toHaveLength(ADRESSES_PAR_PASSAGE);
  });
  it("service en panne : un essai par heure, et au troisième la personne n'attend plus", async () => {
    (finder.chercherEmailPourLead as any).mockResolvedValue({ statut: "erreur", message: "icypeas_500" });
    const a = (h: number) => new Date(MAINTENANT.getTime() + h * 3600_000);
    await rechercherAdresses("u1", [lu(1)], a(0));
    await rechercherAdresses("u1", [lu(1)], a(0.5));
    expect(cherches()).toHaveLength(1);
    await rechercherAdresses("u1", [lu(1)], a(1));
    expect(finder.noterAdresseIntrouvable).not.toHaveBeenCalled();
    await rechercherAdresses("u1", [lu(1)], a(2));
    expect(finder.noterAdresseIntrouvable).toHaveBeenCalledWith("u1", 1, "panne");
  });
  it("une exception compte comme une panne et n'arrête pas les autres", async () => {
    (finder.chercherEmailPourLead as any).mockRejectedValueOnce(new Error("coupé"));
    await rechercherAdresses("u1", [lu(1), lu(2)], MAINTENANT);
    expect(cherches()).toEqual([1, 2]);
  });
  it("préparer une campagne cherche les adresses avant d'écrire", async () => {
    (access.hasProspectionEnrichment as any).mockResolvedValue(true);
    (access.getLinkedInRequestsThisWeek as any).mockResolvedValue(30);
    (storage.getLeadsByCampaign as any).mockResolvedValue([lu(1)]);
    await preparerCampagne("u1", campagne, MAINTENANT);
    expect(cherches()).toEqual([1]);
    expect((finder.chercherEmailPourLead as any).mock.invocationCallOrder[0]).toBeLessThan((ecrireSequence as any).mock.invocationCallOrder[0]);
  });
});

describe("redactionARefaire : quelqu'un que Jeanne vient de garder", () => {
  const brief = (source: string, genereLe: string) => ({ declencheur: { fait: "Who's Next", source, date: "2026-12-10" }, angles: ["a"], raison: "", genereLe });
  const vieux = (prospectBrief: any) => ({ id: 1, stage: "identified", enriched: true, enrichedAt: new Date("2026-11-01"), prospectBrief });
  it("s'écrit, même si son profil a été lu il y a un mois ; une semaine d'essais au plus", () => {
    expect(redactionARefaire(vieux(brief("campagne", "2026-12-14T10:00:00Z")), MAINTENANT)).toBe(true);
    expect(redactionARefaire(vieux(brief("note", "2026-12-14T10:00:00Z")), MAINTENANT)).toBe(true);
    expect(redactionARefaire(vieux(brief("campagne", "2026-12-01T10:00:00Z")), MAINTENANT)).toBe(false);
    expect(redactionARefaire(vieux(brief("actualite", "2026-12-14T10:00:00Z")), MAINTENANT)).toBe(false);
  });
  it("s'écrit tout de suite, même si un essai vient d'avoir lieu", async () => {
    vi.clearAllMocks(); _reinitialiser();
    (finder.emailFinderActif as any).mockReturnValue(false);
    (access.hasProspectionEnrichment as any).mockResolvedValue(true);
    (access.getLinkedInRequestsThisWeek as any).mockResolvedValue(30);
    (ecrireSequence as any).mockResolvedValue({ steps: [], etapes: [] });
    (storage.getLeadsByCampaign as any).mockResolvedValue([vieux(brief("campagne", "2026-12-15T09:00:00Z"))]);
    await preparerCampagne("u1", campagne, MAINTENANT);
    await preparerCampagne("u1", campagne, MAINTENANT);
    expect(ecrireSequence).toHaveBeenCalledTimes(1);
    relancerEcriture([1]);
    await preparerCampagne("u1", campagne, MAINTENANT);
    expect(ecrireSequence).toHaveBeenCalledTimes(2);
  });
});

describe("daterLesMessages : « in three weeks » écrit en décembre", () => {
  const pret = (id: number, o: any = {}) => neuf(id, { stage: "messages_ready", enriched: true, langue: "en", emailMessage: "Kemi Telford is at Who's Next in three weeks.", ...o });
  const message = (leadId: number, o: any = {}) => ({ leadId, stepId: 50, subject: null, body: "Kemi Telford is at Who's Next in three weeks.", edited: false, qualite: "ok", defauts: null, generatedAt: new Date("2026-12-26T10:00:00Z"), ...o });
  beforeEach(() => {
    vi.clearAllMocks(); _reinitialiser();
    salons.liste = [{ nom: "Who's Next", statut: "suivi", jours: ["2027-01-16"], debut: "2027-01-16", fin: "2027-01-16", changement: null }];
  });
  it("donne la date, et garde la trace de ce qui a changé", async () => {
    (storage.getMessagesEcrits as any).mockResolvedValue([message(1)]);
    await daterLesMessages("u1", campagne, [pret(1)]);
    const m = (storage.upsertLeadStepMessage as any).mock.calls[0][0];
    expect(m).toMatchObject({ leadId: 1, stepId: 50, body: "Kemi Telford is at Who's Next on 16 January.", edited: false, qualite: "ok" });
    expect(m.defauts).toEqual([expect.objectContaining({ code: "duree_corrigee", avant: "in three weeks", apres: "on 16 January" })]);
    expect(storage.updateLead).toHaveBeenCalledWith(1, "u1", { emailMessage: "Kemi Telford is at Who's Next on 16 January." });
  });
  it("ne touche ni un message écrit à la main, ni une personne déjà validée, ni un salon annulé", async () => {
    (storage.getMessagesEcrits as any).mockResolvedValue([message(1, { edited: true })]);
    await daterLesMessages("u1", campagne, [pret(1), pret(2, { validatedAt: MAINTENANT })]);
    expect((storage.getMessagesEcrits as any).mock.calls[0][0]).toEqual([1]);
    salons.liste[0].statut = "annule"; _reinitialiser();
    (storage.getMessagesEcrits as any).mockResolvedValue([message(1)]);
    await daterLesMessages("u1", campagne, [pret(1)]);
    expect(storage.upsertLeadStepMessage).not.toHaveBeenCalled();
  });
  it("validée pendant que Naya cherchait les adresses : ses messages ne bougent plus", async () => {
    (storage.getMessagesEcrits as any).mockResolvedValue([message(1)]);
    (storage.getLead as any).mockResolvedValue(pret(1, { validatedAt: MAINTENANT }));
    await daterLesMessages("u1", campagne, [pret(1)]);
    expect(storage.upsertLeadStepMessage).not.toHaveBeenCalled();
    expect(storage.updateLead).not.toHaveBeenCalled();
  });
  it("ne relit pas les mêmes personnes à chaque passage", async () => {
    await daterLesMessages("u1", campagne, [pret(1)]);
    await daterLesMessages("u1", campagne, [pret(1)]);
    expect(storage.getMessagesEcrits).toHaveBeenCalledTimes(1);
  });
});
