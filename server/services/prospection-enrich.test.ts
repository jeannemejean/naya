import { describe, it, expect, vi, beforeEach } from "vitest";

// Mocks : DB, provider Bright Data, Claude, garde d'accès. On garde la logique PURE
// (strategy/audit/priority) réelle.
vi.mock("../storage", () => ({
  storage: {
    getLead: vi.fn(),
    getProject: vi.fn(),
    getBrandDnaForProject: vi.fn(),
    getBrandDna: vi.fn(),
    getUser: vi.fn(),
    updateLead: vi.fn(),
    // Depuis le 18 septembre, la redaction des messages passe par callClaudeWithContext :
    // le generateur recevait auparavant DEUX lignes d'audit et aucun Brand DNA, d'ou des
    // messages qui ne disaient jamais ce que propose l'utilisatrice. buildNayaContext
    // reclame donc ces lectures supplementaires. Elles rendent du vide ici : ce test verifie
    // l'enrichissement et les couts, pas le contenu du contexte.
    getActiveGoalsForProject: vi.fn(async () => []),
    getGoalProgress: vi.fn(async () => null),
    getLatestPersonaAnalysis: vi.fn(async () => null),
    getMilestones: vi.fn(async () => []),
    getProjectStrategyProfile: vi.fn(async () => null),
    getTargetPersonas: vi.fn(async () => []),
    getUserPreferences: vi.fn(async () => null),
    // Depuis le 12 octobre : brief (preuves validées), rédaction unique (séquence, exemples,
    // règles apprises) et cache de la première touche.
    getProjectProofs: vi.fn(async () => []),
    getProjectProof: vi.fn(async () => undefined),
    getSequenceSteps: vi.fn(async () => []),
    getMessageFeedback: vi.fn(async () => []),
    getLearnedRules: vi.fn(async () => []),
    getEnvoisAccroches: vi.fn(async () => []),
    upsertLeadStepMessage: vi.fn(async () => {}),
    getLeadStepMessage: vi.fn(async () => undefined),
    getConnexionProjet: vi.fn(async () => undefined),
  },
}));
vi.mock("./prospection/relecture", () => ({ relire: vi.fn(async () => []) }));
vi.mock("./serp", async (io) => ({ ...(await io<any>()), serpConfigured: () => false }));
vi.mock("./brightdata-enrich", () => ({
  linkedinEnrichConfigured: () => true,
  instagramEnrichConfigured: () => false,
  webScrapeConfigured: () => false,
  scrapeLinkedInProfile: vi.fn(async () => ({
    headline: "Directrice marketing",
    company: "Maison X",
    about: "prépare un rebranding en 2026",
    raw: {},
  })),
  scrapeInstagramProfile: vi.fn(),
  scrapeAsMarkdown: vi.fn(),
}));
vi.mock("./claude", async (io) => {
  const actual = await io<any>();
  // callClaudeWithContext est mocke depuis le 18 septembre : la redaction des messages
  // passe par lui pour recevoir le Brand DNA, la voix et la langue du compte. Avant, elle
  // appelait callClaude sans aucun contexte — le generateur ignorait ce que propose
  // l'utilisatrice, d'ou des messages qui n'en parlaient jamais.
  return { ...actual, callClaude: vi.fn(), callClaudeWithContext: vi.fn() };
});
vi.mock("./prospection-access", async (io) => {
  const actual = await io<any>();
  return { ...actual, assertEnrichmentAccess: vi.fn(async () => {}), logProspectionUsage: vi.fn(async () => {}) };
});

// La tâche de validation du planning est synchronisée en fin d'enrichissement.
vi.mock("./prospection-verification", () => ({
  synchroniserValidationsProspection: vi.fn(async () => ({ creees: 1, majs: 0, closes: 0 })),
}));

import { storage } from "../storage";
import * as claude from "./claude";
import * as verification from "./prospection-verification";
import * as access from "./prospection-access";
import * as bd from "./brightdata-enrich";
import { ProspectionAccessError } from "./prospection-access";
import { enrichProspects, prospectionErrorResponse } from "./prospection-pipeline";

const campaign = {
  id: 5,
  projectId: 8,
  channel: "linkedin",
  buyingSignals: "rebranding, levée de fonds",
  name: "De Stratège à Scène",
  targetSector: "Mode & Beauté",
  messageAngle: "raconter les coulisses",
};

beforeEach(() => {
  vi.clearAllMocks();
  (storage.getLead as any).mockResolvedValue({
    id: 10, userId: "u1", name: "Marie Dupont", role: "Directrice marketing",
    company: "Maison X", linkedinUrl: "https://linkedin.com/in/marie", instagramUrl: null, profileUrl: null,
  });
  (storage.getProject as any).mockResolvedValue({ id: 8, name: "Agence JMD", type: "Agency" });
  (storage.getBrandDnaForProject as any).mockResolvedValue({ businessType: "agence de communication", businessName: "Agence JMD" });
  (storage.getBrandDna as any).mockResolvedValue({ businessType: "agence de communication", businessName: "Agence JMD" });
  (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
  (storage.updateLead as any).mockResolvedValue({});
  // Un seul point d'entrée IA, aiguillé par le contenu du prompt : audit, qualification,
  // brief, puis rédaction (depuis le 12 octobre, tout passe par callClaudeWithContext).
  (claude.callClaudeWithContext as any).mockImplementation(async ({ userMessage }: any) => {
    if (userMessage.includes("audit factuel")) {
      return JSON.stringify({
        contexteMarque: "Maison de mode.", audience: "…", contenu: "…",
        positionnement: "…", enjeux: "manque de coulisses", angle: "proposer un format coulisses",
      });
    }
    if (userMessage.includes("BRIEF d'une prise de contact")) {
      return JSON.stringify({
        declencheur: { fait: "Maison X prépare un rebranding en 2026", source: "profil", date: new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10) },
        raison: "Rebranding en cours.", proposition: { type: "idee", contenu: "un format coulisses" },
        angles: ["le rebranding", "un format coulisses", "clore"], langue: "fr", registre: "vous",
      });
    }
    if (userMessage.includes("DOCTRINE DE PROSPECTION")) return JSON.stringify({ body: MESSAGE });
    return JSON.stringify({ verdict: "retenu", raison: "Maison en rebranding.", confiance: "haute" });
  });
});

const MESSAGE = "Bonjour Marie, le rebranding de Maison X m'a parlé : je dirige l'Agence JMD, on raconte les coulisses des maisons de mode. Au plaisir d'échanger. Jeanne";

describe("enrichProspects — projet client (mode agence)", () => {
  it("sans signature du client : rien n'est rédigé (jamais la signature de l'utilisatrice), erreur 409 lisible", async () => {
    (storage.getProject as any).mockResolvedValue({ id: 8, name: "Client", projectKind: "client" });
    (storage.getConnexionProjet as any).mockResolvedValue({ senderEmail: "marc@client.fr" });
    const err = await enrichProspects("u1", { ...campaign, userId: "u1" }, [10]).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(prospectionErrorResponse(err)).toEqual({ status: 409, body: { message: "signature_client_manquante", code: "signature_client_manquante" } });
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
    expect(storage.upsertLeadStepMessage).not.toHaveBeenCalled();
  });
});

describe("enrichProspects — langue du prospect", () => {
  it("le profil qui vient d'être lu décide : anglais de naissance, brief et message en anglais dans une campagne en français", async () => {
    (bd.scrapeLinkedInProfile as any).mockResolvedValueOnce({
      headline: "CMO", company: "Maison X", about: "", raw: { country_code: "FR", languages: [{ title: "English", subtitle: "Native or bilingual proficiency" }] },
    });
    await enrichProspects("u1", { ...campaign, langue: "fr" }, [10]);
    const appels = (claude.callClaudeWithContext as any).mock.calls.map((c: any) => c[0]);
    expect(appels.find((a: any) => a.userMessage.includes("BRIEF d'une prise de contact")).userMessage).toContain('Langue : "en"');
    expect(appels.find((a: any) => a.userMessage.includes("DOCTRINE DE PROSPECTION")).langueMessage).toBe("en");
  });
});

describe("enrichProspects — prospect écarté par la qualification", () => {
  it("écarté avec certitude : rien n'est rédigé, il quitte la campagne", async () => {
    const appels: string[] = [];
    const ia = (claude.callClaudeWithContext as any).getMockImplementation();
    (claude.callClaudeWithContext as any).mockImplementation(async (a: any) => {
      appels.push(a.userMessage);
      if (a.userMessage.includes("audit factuel") || a.userMessage.includes("BRIEF d'une prise de contact")) return ia(a);
      return JSON.stringify({ verdict: "ecarte", raison: "Concurrent direct.", confiance: "haute" });
    });
    await enrichProspects("u1", campaign, [10]);
    expect(appels.some((m) => m.includes("DOCTRINE DE PROSPECTION"))).toBe(false);
    const ecrit = (storage.updateLead as any).mock.calls.at(-1)[2];
    expect(ecrit).toMatchObject({ prospectionCampaignId: null, stage: "identified" });
    expect(ecrit.linkedinMessage).toBeUndefined();
  });
});

describe("enrichProspects — la trace du chercheur d'adresse n'est pas une raison d'écrire", () => {
  it("sans déclencheur réel et avec cette seule « note » : aucun message, le prospect reste à compléter", async () => {
    (storage.getLead as any).mockResolvedValue({
      id: 10, userId: "u1", name: "Marie Dupont", company: "Maison X", linkedinUrl: "https://linkedin.com/in/marie",
      notes: "Aucun e-mail trouvé par Icypeas le 11/12/2026 (recherche sur maisonx.com).",
    });
    const ia = (claude.callClaudeWithContext as any).getMockImplementation();
    const prompts: string[] = [];
    (claude.callClaudeWithContext as any).mockImplementation(async (a: any) => {
      prompts.push(a.userMessage);
      return a.userMessage.includes("BRIEF d'une prise de contact") ? JSON.stringify({ declencheur: null, angles: [] }) : ia(a);
    });
    await enrichProspects("u1", campaign, [10]);
    expect(prompts.join("\n")).not.toContain("Icypeas");
    const ecrit = (storage.updateLead as any).mock.calls.at(-1)[2];
    expect(ecrit.stage).toBe("identified");
    expect(ecrit.linkedinMessage).toBeUndefined();
  });
});

describe("enrichProspects — état posé par le robot pendant l'analyse", () => {
  it("la pause « à valider » survit : sans elle, valider ne relançait plus la séquence", async () => {
    const lead = { id: 10, userId: "u1", name: "Marie Dupont", company: "Maison X", linkedinUrl: "https://linkedin.com/in/marie" };
    (storage.getLead as any).mockResolvedValueOnce({ ...lead, enrichedProfile: { rechercheEmail: { statut: "introuvable" } } })
      .mockResolvedValue({ ...lead, enrichedProfile: { rechercheEmail: { statut: "introuvable" }, nayaSequence: { attention: "à valider" } } });
    await enrichProspects("u1", campaign, [10]);
    const profil = (storage.updateLead as any).mock.calls.at(-1)[2].enrichedProfile;
    expect(profil).toMatchObject({ nayaSequence: { attention: "à valider" }, rechercheEmail: { statut: "introuvable" } });
    expect(profil.linkedin.company).toBe("Maison X");
  });
});

describe("enrichProspects — collecte en panne", () => {
  const ecarter = () => {
    const ia = (claude.callClaudeWithContext as any).getMockImplementation();
    (claude.callClaudeWithContext as any).mockImplementation(async (a: any) => {
      if (a.userMessage.includes("audit factuel") || a.userMessage.includes("BRIEF d'une prise de contact") || a.userMessage.includes("DOCTRINE DE PROSPECTION")) return ia(a);
      return JSON.stringify({ verdict: "ecarte", raison: "Aucune donnée sur ce prospect.", confiance: "haute" });
    });
  };
  it("rien n'a été collecté : le prospect reste dans sa campagne, signalé", async () => {
    (bd.scrapeLinkedInProfile as any).mockResolvedValueOnce(null);
    ecarter();
    await enrichProspects("u1", campaign, [10]);
    const ecrit = (storage.updateLead as any).mock.calls.at(-1)[2];
    expect(ecrit).not.toHaveProperty("prospectionCampaignId");
    expect(ecrit).toMatchObject({ qualificationVerdict: "ecarte", qualificationConfiance: "moyenne" });
  });

  it("nouvelle collecte en panne : ce qu'on savait déjà du prospect n'est pas effacé", async () => {
    (storage.getLead as any).mockResolvedValue({
      id: 10, userId: "u1", name: "Marie Dupont", company: "Maison X", linkedinUrl: "https://linkedin.com/in/marie",
      enrichedProfile: { linkedin: { headline: "Directrice", raw: { country_code: "FR" } } },
    });
    (bd.scrapeLinkedInProfile as any).mockResolvedValueOnce(null);
    await enrichProspects("u1", campaign, [10]);
    expect((storage.updateLead as any).mock.calls.at(-1)[2].enrichedProfile).toEqual({ linkedin: { headline: "Directrice", raw: { country_code: "FR" } } });
  });
});

describe("enrichProspects — tâche de validation dans le planning", () => {
  it("synchronise la tâche « Valider les messages » de la campagne une fois les messages prêts", async () => {
    await enrichProspects("u1", campaign, [10]);
    expect(verification.synchroniserValidationsProspection).toHaveBeenCalledTimes(1);
    expect(verification.synchroniserValidationsProspection).toHaveBeenCalledWith("u1", undefined, { campaignId: 5 });
  });

  it("un échec de synchronisation ne fait pas échouer l'enrichissement", async () => {
    (verification.synchroniserValidationsProspection as any).mockRejectedValueOnce(new Error("db"));
    const res = await enrichProspects("u1", campaign, [10]);
    expect(res.enriched).toBe(1);
  });
});

describe("enrichProspects — condition 3 (données + coûts enregistrés)", () => {
  it("enrichit, détecte le signal d'achat, et logge chaque coût", async () => {
    const res = await enrichProspects("u1", campaign, [10]);

    expect(res).toEqual({ enriched: 1, failed: 0, linkedin_requests_used: 1 });

    // Coûts loggés dans prospection_usage
    const ops = (access.logProspectionUsage as any).mock.calls.map((c: any[]) => c[1]);
    expect(ops).toContain("bright_data_linkedin_enrich");
    expect(ops).toContain("claude_audit");
    expect(ops).toContain("claude_message");

    // CRM mis à jour avec données réelles + priorité + message
    const upd = (storage.updateLead as any).mock.calls[0][2];
    expect(upd.enriched).toBe(true);
    expect(upd.priority).toBe("hot"); // "rebranding" présent dans les données
    expect(upd.linkedinMessage.length).toBeLessThanOrEqual(300);
    expect(upd.linkedinMessage).not.toContain("—");
    expect(upd.stage).toBe("messages_ready");
    // Messages neufs : la validation donnée aux précédents est retirée.
    expect(upd).toHaveProperty("validatedAt", null);
    expect(upd.enrichedProfile.linkedin.company).toBe("Maison X");
    // Compat affichage : champs legacy remplis
    expect(upd.strategicNotes).toBe(upd.auditNotes);
    expect(upd.message1).toBe(upd.linkedinMessage);

    // Le brief est écrit sur la fiche, et la rédaction part du brief, signée du PRÉNOM.
    expect(upd.prospectBrief.declencheur.fait).toContain("rebranding");
    expect(upd.linkedinMessage).toBe(MESSAGE);
    const messagePrompt = (claude.callClaudeWithContext as any).mock.calls
      .map((c: any[]) => c[0]).find((a: any) => a.userMessage.includes("DOCTRINE DE PROSPECTION"));
    expect(messagePrompt.destinataire).toBe("tiers");
    expect(messagePrompt.userMessage).toContain("Jeanne");
    expect(messagePrompt.userMessage).toContain("Maison X prépare un rebranding");
    expect(messagePrompt.userMessage).not.toMatch(/Signature : Agence JMD/);
  });

  it("brief en échec mais note sur la fiche : la note sert de déclencheur", async () => {
    (storage.getLead as any).mockResolvedValue({
      id: 10, userId: "u1", name: "Marie Dupont", role: "Directrice marketing", company: "Maison X",
      linkedinUrl: "https://linkedin.com/in/marie", notes: "Rencontrée au salon Première Vision",
    });
    const defaut = (claude.callClaudeWithContext as any).getMockImplementation();
    (claude.callClaudeWithContext as any).mockImplementation(async (a: any) => {
      if (a.userMessage.includes("BRIEF d'une prise de contact")) throw new Error("panne");
      return defaut(a);
    });
    await enrichProspects("u1", campaign, [10]);
    const upd = (storage.updateLead as any).mock.calls.at(-1)[2];
    expect(upd.prospectBrief.declencheur).toEqual(expect.objectContaining({ fait: "Rencontrée au salon Première Vision", source: "note" }));
    expect(upd.linkedinMessage).toBe(MESSAGE);
  });

  it("ré-enrichir ne remplace ni un brief modifié par l'utilisatrice, ni un message qu'elle a édité", async () => {
    const briefEdite = { declencheur: { fait: "Vu au salon", source: "note" }, preuveId: null, raison: "r", proposition: { type: "idee", contenu: "c" }, angles: ["a"], langue: "fr", registre: "vous", genereLe: "x", edite: true };
    (storage.getLead as any).mockResolvedValue({
      id: 10, userId: "u1", name: "Marie Dupont", role: "Directrice marketing", company: "Maison X",
      linkedinUrl: "https://linkedin.com/in/marie", prospectBrief: briefEdite, linkedinMessage: "MON TEXTE",
    });
    (storage.getSequenceSteps as any).mockResolvedValue([{ id: 11, channel: "linkedin", condition: "always", role: "invitation" }]);
    (storage.getLeadStepMessage as any).mockResolvedValueOnce({ body: "MON TEXTE", edited: true });
    await enrichProspects("u1", campaign, [10]);
    const upd = (storage.updateLead as any).mock.calls.at(-1)[2];
    expect(upd.prospectBrief).toEqual(briefEdite);
    expect(upd.linkedinMessage).toBe("MON TEXTE");
    expect(storage.upsertLeadStepMessage).not.toHaveBeenCalled();
    (storage.getSequenceSteps as any).mockResolvedValue([]);
  });

  it("sans déclencheur réel : aucun message, le prospect reste à compléter", async () => {
    (claude.callClaudeWithContext as any).mockImplementation(async ({ userMessage }: any) => {
      if (userMessage.includes("BRIEF d'une prise de contact")) return JSON.stringify({ declencheur: null, angles: [] });
      if (userMessage.includes("DOCTRINE DE PROSPECTION")) throw new Error("ne doit pas rédiger");
      if (userMessage.includes("audit factuel")) return JSON.stringify({ angle: "x" });
      return JSON.stringify({ verdict: "retenu", raison: "x", confiance: "haute" });
    });
    await enrichProspects("u1", campaign, [10]);
    const upd = (storage.updateLead as any).mock.calls.at(-1)[2];
    expect(upd.linkedinMessage).toBeUndefined();
    expect(upd.stage).toBe("identified");
    expect(upd.prospectBrief.declencheur).toBeNull();
  });

  it("la garde d'accès bloque en entrée (plan base → throw, aucun scrape)", async () => {
    (access.assertEnrichmentAccess as any).mockRejectedValueOnce(new ProspectionAccessError());
    await expect(enrichProspects("u1", campaign, [10])).rejects.toBeInstanceOf(ProspectionAccessError);
    expect(storage.getLead).not.toHaveBeenCalled();
    expect(access.logProspectionUsage).not.toHaveBeenCalled();
  });
});

describe("enrichProspects — l'idée de notre post comme angle (chantier C)", () => {
  const IDEE = "Une saison se prépare six mois avant, pas six semaines";
  const briefs = () => (claude.callClaudeWithContext as any).mock.calls.map((c: any[]) => c[0].userMessage).filter((m: string) => m.includes("BRIEF d'une prise de contact"));
  const briefEnregistre = () => (storage.updateLead as any).mock.calls.map((c: any[]) => c[2]?.prospectBrief).find(Boolean);

  it("l'idée du post n'entre dans le prompt que si elle est fournie", async () => {
    await enrichProspects("u1", campaign, [10]);
    expect(briefs()[0]).not.toContain("NOTRE POST");
    vi.clearAllMocks();
    (storage.getLead as any).mockResolvedValue({ id: 10, userId: "u1", name: "Marie Dupont", role: "Directrice marketing", company: "Maison X", linkedinUrl: "https://linkedin.com/in/marie" });
    await enrichProspects("u1", campaign, [10], { angleNotrePost: { 10: IDEE } });
    expect(briefs()[0]).toContain("NOTRE POST");
    expect(briefs()[0]).toContain(IDEE);
  });

  it("brief sans déclencheur + idée → déclencheur notre_post", async () => {
    const ia = (claude.callClaudeWithContext as any).getMockImplementation();
    (claude.callClaudeWithContext as any).mockImplementation(async (a: any) => {
      if (a.userMessage.includes("BRIEF d'une prise de contact")) {
        return JSON.stringify({ declencheur: null, raison: "r", proposition: { type: "echange", contenu: "c" }, angles: ["a", "b", "c"], langue: "fr", registre: "vous" });
      }
      return ia(a);
    });
    await enrichProspects("u1", campaign, [10], { angleNotrePost: { 10: IDEE } });
    expect(briefEnregistre()?.declencheur).toMatchObject({ fait: IDEE, source: "notre_post" });
  });

  it("brief avec un déclencheur du prospect : gardé, l'idée ne le remplace pas", async () => {
    await enrichProspects("u1", campaign, [10], { angleNotrePost: { 10: IDEE } });
    expect(briefEnregistre()?.declencheur).toMatchObject({ source: "profil" });
  });
});
