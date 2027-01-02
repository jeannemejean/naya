import { describe, it, expect, vi, beforeEach } from "vitest";

// Mocks pour le test de garde de generateStepMessage : DB + Claude. On garde
// buildStepPrompt réel (testé en pur juste en dessous).
vi.mock("../storage", () => ({
  storage: {
    getLeadStepMessage: vi.fn(),
    upsertLeadStepMessage: vi.fn(),
    getOutreachMessages: vi.fn(),
    getProjectProof: vi.fn(async () => undefined),
    getMessageFeedback: vi.fn(async () => []),
    getLearnedRules: vi.fn(async () => []),
    getEnvoisAccroches: vi.fn(async () => []),
    getProjectProofs: vi.fn(async () => []),
    updateLead: vi.fn(async () => ({})),
    purgeUneditedLeadStepMessages: vi.fn(async () => {}),
    deleteLeadStepMessage: vi.fn(async () => {}),
  },
}));
vi.mock("./prospection/brief", async (io) => ({ ...(await io<any>()), genererBrief: vi.fn() }));
// Relecture IA (couche 2) : neutre par défaut, pilotée test par test.
vi.mock("./prospection/relecture", () => ({ relire: vi.fn(async () => []) }));
const salons = vi.hoisted(() => ({ liste: [] as any[] }));
vi.mock("./salons/retenue-deps", () => ({ salonsDeRetenue: vi.fn(async () => salons.liste) }));
vi.mock("./claude", async (io) => {
  const actual = await io<any>();
  return { ...actual, callClaudeWithContext: vi.fn() };
});

import { articleDeStructure } from "./prospection/nom-structure";
import { buildStepPrompt, generateStepMessage, combineInstructions, contexteProspect, neutresDuProspect, roleDeTouche, BriefIncompletError } from "./sequence-message";
import { storage } from "../storage";
import * as claude from "./claude";
import * as relecture from "./prospection/relecture";
import * as briefMod from "./prospection/brief";
import { raisonHorsLangue } from "@shared/language";

const BRIEF = {
  // Daté de 5 jours : un déclencheur sans date (ou trop vieux) est périmé et fait refaire le brief.
  declencheur: { fait: "Petit Bivouac lance une collection réparable", source: "post", date: new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10) },
  preuveId: null, raison: "Collection en cours de lancement.", proposition: { type: "idee", contenu: "une série courte sur la réparation" },
  angles: ["la collection réparable", "une idée de série courte", "le rayon outdoor saturé", "clore proprement"],
  langue: "fr", registre: "vous", genereLe: "2026-10-12", edite: false,
};

describe("buildStepPrompt", () => {
  const base = {
    founderName: "Jeanne", projectName: "Agence JMD", intention: "Se présenter et proposer l'idée",
    lead: { name: "Fred Renaud", role: "Cofondateur", company: "Petit Bivouac" },
    audit: { angle: "le nom crée une pause", observations: "marque outdoor grenobloise" },
    brief: BRIEF as any, angle: "une idée de série courte",
  };
  it("contient la doctrine, le rôle, l'angle de la touche et le déclencheur", () => {
    const p = buildStepPrompt({ ...base, channel: "linkedin", role: "premier_message" });
    expect(p).toContain("DOCTRINE DE PROSPECTION");
    expect(p).toContain("PREMIER MESSAGE");
    expect(p).toContain("une idée de série courte");
    expect(p).toContain("Petit Bivouac lance une collection réparable");
    expect(p).toContain("Jeanne");
  });
  it("n'exige plus de question ouverte ni un ton « jamais commercial »", () => {
    const p = buildStepPrompt({ ...base, channel: "linkedin", role: "premier_message" });
    expect(p).not.toMatch(/termine par une (seule )?question ouverte/i);
    expect(p).not.toContain("jamais commercial");
  });
  it("injecte la preuve résolue et les exemples de l'utilisatrice", () => {
    const p = buildStepPrompt({ ...base, channel: "email", role: "email_ouverture", preuveTexte: "Client : ne pas nommer ce client", exemples: ["Bonjour Claire, je dirige JMD…"] });
    expect(p).toContain("PREUVE À UTILISER");
    expect(p).toContain("ne pas nommer ce client");
    expect(p).toContain("Bonjour Claire, je dirige JMD");
    expect(p).toContain('"subject"');
  });
  it("sans preuve, interdit d'en évoquer une", () => {
    const p = buildStepPrompt({ ...base, channel: "linkedin", role: "relance" });
    expect(p).toMatch(/aucune preuve/i);
  });
  it("injecte les consignes et les défauts à corriger", () => {
    const p = buildStepPrompt({ ...base, channel: "linkedin", role: "relance", instructions: "Toujours vouvoyer", defautsACorriger: [{ code: "tic", raison: "Formule d'IA : « resonner »" }] });
    expect(p).toContain("Toujours vouvoyer");
    expect(p).toContain("À CORRIGER");
    expect(p).toContain("resonner");
  });
  it("n'ajoute aucun bloc de consignes quand instructions est absent ou vide", () => {
    const p = buildStepPrompt({ ...base, channel: "linkedin", role: "relance", instructions: "  " });
    expect(p).not.toContain("CONSIGNES DE RÉDACTION");
  });
});

describe("buildStepPrompt — signature et mise en forme", () => {
  const base = {
    founderName: "Jeanne", projectName: "", intention: "", audit: {},
    lead: { name: "Fred Renaud", role: "Cofondateur", company: "Petit Bivouac" },
    brief: BRIEF as any, angle: "une idée",
  };
  it("email : demande des paragraphes (\\n\\n en JSON) et AUCUNE signature", () => {
    const p = buildStepPrompt({ ...base, channel: "email", role: "email_ouverture" });
    expect(p).toContain("MISE EN FORME DE L'EMAIL");
    expect(p).toContain("ligne vide");
    expect(p).toContain('"\\n\\n"');
    expect(p).toMatch(/AUCUNE signature/);
    expect(p).not.toContain("Signature :");
  });
  it("email sans projet : ni parenthèses vides ni nom de campagne", () => {
    const p = buildStepPrompt({ ...base, channel: "email", role: "email_ouverture" });
    expect(p).toContain("l'email de prospection de Jeanne pour cette touche");
    expect(p).not.toContain("()");
  });
  it("LinkedIn : signe toujours du prénom, sans consigne de paragraphes", () => {
    const p = buildStepPrompt({ ...base, projectName: "Agence JMD", channel: "linkedin", role: "premier_message" });
    expect(p).toContain("Signature : Jeanne.");
    expect(p).toContain("de Jeanne (Agence JMD)");
    expect(p).not.toContain("MISE EN FORME DE L'EMAIL");
  });
  it("redigerTouche n'emploie jamais le nom de la campagne comme projet ou signature", async () => {
    vi.clearAllMocks();
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (storage.getOutreachMessages as any).mockResolvedValue([]);
    (claude.callClaudeWithContext as any).mockResolvedValue('{"subject":"Petit Bivouac réparable","body":"Bonjour Fred,\\n\\nPetit Bivouac lance une collection réparable.\\n\\nC\'est un sujet pour vous ?"}');
    const lead = { id: 43, name: "Fred Renaud", role: "Cofondateur", company: "Petit Bivouac", prospectBrief: BRIEF };
    const res = await generateStepMessage("u1", { lead, campaign: { name: "Test", founderName: "Jeanne" }, step: { id: 8, channel: "email", intention: "" } });
    const prompt = (claude.callClaudeWithContext as any).mock.calls[0][0].userMessage as string;
    expect(prompt).not.toContain("Test");
    expect(res.body).toBe("Bonjour Fred,\n\nPetit Bivouac lance une collection réparable.\n\nC'est un sujet pour vous ?");
  });
});

describe("roleDeTouche", () => {
  it("lit le rôle porté par l'étape", () => {
    expect(roleDeTouche([{ channel: "email", role: "cloture" }] as any, 0)).toBe("cloture");
  });
  it("déduit le rôle des séquences anciennes", () => {
    const steps = [
      { channel: "linkedin", condition: "always" },
      { channel: "email", condition: "if_invite_not_accepted" },
      { channel: "linkedin", condition: "if_invite_accepted" },
      { channel: "email", condition: "if_not_opened" },
      { channel: "linkedin", condition: "if_invite_accepted" },
    ] as any;
    expect([0, 1, 2, 3, 4].map((i) => roleDeTouche(steps, i))).toEqual(["invitation", "email_ouverture", "premier_message", "relance", "relance"]);
  });
});

describe("combineInstructions", () => {
  it("combine les deux quand global et campagne sont fournis", () => {
    expect(combineInstructions("Jamais de tiret long.", "Mentionne notre offre early-bird.")).toBe(
      "Jamais de tiret long.\nMentionne notre offre early-bird.",
    );
  });
  it("retourne uniquement le global quand la campagne est absente", () => {
    expect(combineInstructions("Jamais de tiret long.", undefined)).toBe("Jamais de tiret long.");
    expect(combineInstructions("Jamais de tiret long.", null)).toBe("Jamais de tiret long.");
    expect(combineInstructions("Jamais de tiret long.", "   ")).toBe("Jamais de tiret long.");
  });
  it("retourne uniquement la campagne quand le global est absent", () => {
    expect(combineInstructions(undefined, "Mentionne notre offre early-bird.")).toBe("Mentionne notre offre early-bird.");
    expect(combineInstructions(null, "Mentionne notre offre early-bird.")).toBe("Mentionne notre offre early-bird.");
  });
  it("retourne une chaîne vide quand ni l'un ni l'autre n'est fourni", () => {
    expect(combineInstructions(undefined, undefined)).toBe("");
    expect(combineInstructions(null, null)).toBe("");
    expect(combineInstructions("  ", "  ")).toBe("");
  });
});

describe("generateStepMessage — garde anti-cache-vide", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lève une erreur et ne met JAMAIS en cache un corps vide quand la réponse IA n'est pas parsable", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined); // cache miss
    (claude.callClaudeWithContext as any).mockResolvedValue("désolé je n'ai pas compris");

    const lead = { id: 42, name: "Fred Renaud", role: "Cofondateur", company: "Petit Bivouac", prospectBrief: BRIEF };
    const campaign = { name: "Agence JMD", founderName: "Jeanne" };
    const step = { id: 7, channel: "linkedin", intention: "Invitation d'ouverture" };

    await expect(
      generateStepMessage("u1", { lead, campaign, step }),
    ).rejects.toThrow(/corps vide/);

    expect(storage.upsertLeadStepMessage).not.toHaveBeenCalled();
  });
});


describe("buildStepPrompt — textes antérieurs", () => {
  const base = {
    founderName: "Jeanne", projectName: "Agence JMD", channel: "linkedin", intention: "", role: "relance" as const,
    lead: { name: "Fred Renaud", role: "Cofondateur", company: "Petit Bivouac" }, audit: {}, brief: BRIEF as any, angle: "x",
  };
  it("intègre les textes antérieurs sous un intitulé clair", () => {
    const p = buildStepPrompt({ ...base, previousTexts: ["Premier texte envoyé"] });
    expect(p).toContain("MESSAGES DÉJÀ RÉDIGÉS OU ENVOYÉS");
    expect(p).toContain("Premier texte envoyé");
  });
  it("aucun bloc de textes antérieurs quand il n'y en a pas", () => {
    expect(buildStepPrompt(base)).not.toContain("MESSAGES DÉJÀ RÉDIGÉS");
  });
  it("conflit : cite le texte trop proche et exige un message radicalement différent", () => {
    const p = buildStepPrompt({ ...base, conflit: "Texte en conflit" });
    expect(p).toContain("beaucoup trop proche");
    expect(p).toContain("RADICALEMENT");
  });
});

describe("contexteProspect", () => {
  it("expose les données propres au prospect (profil enrichi, audit, notes)", () => {
    const c = contexteProspect({
      sector: "Outdoor", notes: "Rencontré au salon",
      enrichedProfile: { linkedin: { headline: "Fondateur de Petit Bivouac", location: "Grenoble", about: "Tentes réparables", raw: { posts: [{ title: "Pourquoi on répare" }] } } },
    }, { contextePersonne: "Ancien guide", angle: "x" });
    expect(c).toContain("Fondateur de Petit Bivouac");
    expect(c).toContain("Grenoble");
    expect(c).toContain("Tentes réparables");
    expect(c).toContain("Pourquoi on répare");
    expect(c).toContain("Ancien guide");
    expect(c).toContain("Rencontré au salon");
    expect(c).not.toContain("Audit · angle");
  });
  it("vide si aucune donnée", () => {
    expect(contexteProspect({}, {})).toBe("");
  });
});

describe("generateStepMessage — messages distincts", () => {
  const lead = { id: 42, name: "Fred Renaud", role: "Cofondateur", company: "Petit Bivouac", prospectBrief: BRIEF };
  const campaign = { name: "Agence JMD", founderName: "Jeanne" };
  const steps = [
    { id: 1, channel: "linkedin", intention: "Invitation", condition: "always" },
    { id: 2, channel: "linkedin", intention: null, condition: "if_invite_accepted" },
  ];
  const invitation = "Fred, le nom Petit Bivouac crée une vraie pause dans un rayon outdoor saturé. J'aimerais suivre votre travail. Jeanne";
  const distinct = "Merci Fred. Je dirige JMD, on accompagne des marques outdoor sur leurs contenus. Votre collection réparable m'a donné une idée de série courte. Je vous l'envoie ? Jeanne";

  beforeEach(() => {
    vi.clearAllMocks();
    (storage.getOutreachMessages as any).mockResolvedValue([]);
    (storage.getLeadStepMessage as any).mockImplementation(async (_l: number, stepId: number) =>
      stepId === 1 ? { body: invitation, subject: null, edited: false } : undefined);
  });

  it("charge le texte de l'invitation et l'injecte dans le prompt de l'étape 2", async () => {
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: distinct }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[1], steps });
    expect(r).toEqual({ subject: null, redige: true, body: distinct });
    const prompt = (claude.callClaudeWithContext as any).mock.calls[0][0].userMessage;
    expect(prompt).toContain(invitation);
    expect(prompt).toContain("PREMIER MESSAGE");
    expect(storage.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({ stepId: 2, body: distinct }));
  });

  it("trop proche une fois : régénère UNE fois avec le texte en conflit cité, puis met en cache", async () => {
    (claude.callClaudeWithContext as any)
      .mockResolvedValueOnce(JSON.stringify({ body: invitation }))
      .mockResolvedValueOnce(JSON.stringify({ body: distinct }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[1], steps });
    expect(claude.callClaudeWithContext).toHaveBeenCalledTimes(2);
    const prompt2 = (claude.callClaudeWithContext as any).mock.calls[1][0].userMessage;
    expect(prompt2).toContain("beaucoup trop proche");
    expect(r.tropProche).toBeUndefined();
    expect(r.body).toBe(distinct);
    expect(storage.upsertLeadStepMessage).toHaveBeenCalledTimes(1);
  });

  it("toujours trop proche après régénération : signale tropProche et ne met JAMAIS en cache", async () => {
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: invitation }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[1], steps });
    expect(claude.callClaudeWithContext).toHaveBeenCalledTimes(2);
    expect(r.tropProche).toBe(true);
    expect(r.body).toBe(invitation);
    expect(storage.upsertLeadStepMessage).not.toHaveBeenCalled();
  });

  it("compare aussi aux messages réellement envoyés (outreach_messages), hors l'étape courante", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (storage.getOutreachMessages as any).mockResolvedValue([
      { messageType: "step_1_invitation", body: invitation, sentAt: new Date() },
      { messageType: "step_2", body: "texte de l'étape courante elle-même, ancien", sentAt: new Date() },
      { messageType: "step_1", body: "brouillon jamais parti", sentAt: null },
    ]);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: distinct }));
    await generateStepMessage("u1", { lead, campaign, step: steps[1], steps });
    const prompt = (claude.callClaudeWithContext as any).mock.calls[0][0].userMessage;
    expect(prompt).toContain(invitation);
    expect(prompt).not.toContain("texte de l'étape courante elle-même");
    expect(prompt).not.toContain("brouillon jamais parti");
  });

  it("cache trop proche (généré, non édité) : ignoré et régénéré", async () => {
    (storage.getLeadStepMessage as any).mockImplementation(async (_l: number, stepId: number) =>
      ({ body: invitation, subject: null, edited: false, stepId }));
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: distinct }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[1], steps });
    expect(r.body).toBe(distinct);
    expect(claude.callClaudeWithContext).toHaveBeenCalledTimes(1);
  });

  it("cache édité à la main : toujours respecté", async () => {
    (storage.getLeadStepMessage as any).mockImplementation(async (_l: number, stepId: number) =>
      ({ body: invitation, subject: null, edited: stepId === 2 }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[1], steps });
    expect(r.body).toBe(invitation);
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
  });

  it("invitation : note jusqu'à 300 caractères conservée (pas tronquée à 200)", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    const longue = `Fred, ${"votre manière de penser le bivouac réparable ".repeat(6)}`.slice(0, 280).trim();
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: longue }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(r.body.length).toBeGreaterThan(200);
    expect(r.body.length).toBeLessThanOrEqual(300);
    const prompt = (claude.callClaudeWithContext as any).mock.calls[0][0].userMessage;
    expect(prompt).toContain("NOTE D'INVITATION");
  });

  it("branche opposée exclue : l'étape if_invite_not_accepted ne se compare pas au message if_invite_accepted", async () => {
    const branches = [
      { id: 1, channel: "linkedin", intention: "Invitation", condition: "always" },
      { id: 2, channel: "linkedin", intention: null, condition: "if_invite_accepted" },
      { id: 3, channel: "email", intention: "Email si pas accepté", condition: "if_invite_not_accepted" },
    ];
    (storage.getLeadStepMessage as any).mockImplementation(async (_l: number, stepId: number) =>
      stepId === 1 ? { body: invitation, edited: false } : stepId === 2 ? { body: "TEXTE BRANCHE ACCEPTEE", edited: false } : undefined);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ subject: "Objet", body: distinct }));
    await generateStepMessage("u1", { lead, campaign, step: branches[2], steps: branches });
    const prompt = (claude.callClaudeWithContext as any).mock.calls[0][0].userMessage;
    expect(prompt).toContain(invitation);
    expect(prompt).not.toContain("TEXTE BRANCHE ACCEPTEE");
  });

  it("deux messages courts qui ne partagent que noms/entreprise/signature ne sont pas bloqués", async () => {
    const leadM = { id: 43, name: "Marie Dupont", role: "Gérante", company: "Lumen Concept Store", prospectBrief: BRIEF,
      enrichedProfile: { linkedin: { location: "Lyon" } } };
    (storage.getLeadStepMessage as any).mockImplementation(async (_l: number, stepId: number) =>
      stepId === 1 ? { body: "Bonjour Marie Dupont, votre boutique Lumen Concept Store Lyon m'intrigue. Jeanne Mejean", edited: false } : undefined);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: "Bonjour Marie Dupont, une question sur Lumen Concept Store Lyon : la saison ? Jeanne Mejean" }));
    const r = await generateStepMessage("u1", { lead: leadM, campaign, step: steps[1], steps, senderLastName: "Mejean" });
    expect(r.tropProche).toBeUndefined();
    expect(claude.callClaudeWithContext).toHaveBeenCalledTimes(1);
    expect(storage.upsertLeadStepMessage).toHaveBeenCalledTimes(1);
  });

  it("textes antérieurs fournis par l'appelant (aperçu) pris en compte", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: invitation }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[1], steps, previousTexts: [invitation] });
    expect(r.tropProche).toBe(true);
    expect(storage.upsertLeadStepMessage).not.toHaveBeenCalled();
  });
});

describe("generateStepMessage — brief et contrôle qualité", () => {
  const lead = { id: 42, name: "Fred Renaud", role: "Cofondateur", company: "Petit Bivouac", prospectBrief: BRIEF };
  const campaign = { name: "Agence JMD", founderName: "Jeanne", projectId: 7 };
  const steps = [{ id: 1, channel: "linkedin", intention: "Invitation", condition: "always", role: "invitation" }];
  const bon = "Fred, la collection réparable de Petit Bivouac m'a parlé : je dirige JMD, on accompagne des marques outdoor. Au plaisir d'échanger. Jeanne";
  const mauvais = "Fred, la façon dont votre marque pense le bivouac m'a frappée. Comment pensez-vous l'équilibre entre héritage et renouveau ? Jeanne";

  beforeEach(() => {
    vi.clearAllMocks();
    (storage.getOutreachMessages as any).mockResolvedValue([]);
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (storage.getMessageFeedback as any).mockResolvedValue([]);
    (storage.getLearnedRules as any).mockResolvedValue([]);
    (relecture.relire as any).mockResolvedValue([]);
  });

  it("sans brief actionnable ni cache : aucun appel IA de rédaction, BriefIncompletError", async () => {
    (briefMod.genererBrief as any).mockResolvedValue({ ...BRIEF, declencheur: null });
    await expect(generateStepMessage("u1", { lead: { ...lead, prospectBrief: null }, campaign, step: steps[0], steps }))
      .rejects.toBeInstanceOf(BriefIncompletError);
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
  });

  it("sans brief, un message édité à la main est quand même servi", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ body: "écrit par Jeanne", subject: null, edited: true });
    const r = await generateStepMessage("u1", { lead: { ...lead, prospectBrief: null }, campaign, step: steps[0], steps });
    expect(r.body).toBe("écrit par Jeanne");
  });

  it("un message qui viole la doctrine est réécrit une fois avec les raisons", async () => {
    (claude.callClaudeWithContext as any)
      .mockResolvedValueOnce(JSON.stringify({ body: mauvais }))
      .mockResolvedValueOnce(JSON.stringify({ body: bon }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(r.body).toBe(bon);
    expect(r.aRevoir).toBeUndefined();
    const prompt2 = (claude.callClaudeWithContext as any).mock.calls[1][0].userMessage;
    expect(prompt2).toContain("À CORRIGER");
    expect(storage.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({ body: bon, qualite: "ok" }));
  });

  it("toujours fautif après réécriture : mis en cache « à revoir » avec ses défauts", async () => {
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: mauvais }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(claude.callClaudeWithContext).toHaveBeenCalledTimes(2);
    expect(r.aRevoir).toBe(true);
    expect(r.defauts?.map((d) => d.code)).toContain("question_reflexion");
    expect(storage.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({ qualite: "a_revoir" }));
  });

  it("une réserve de la relecture fait réécrire une fois ; si elle reste, elle est gardée sans retenir l'envoi", async () => {
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: bon }));
    (relecture.relire as any).mockResolvedValue([{ code: "relecture", raison: "Le déclencheur n'est pas utilisé." }]);
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(claude.callClaudeWithContext).toHaveBeenCalledTimes(2);
    expect(r.aRevoir).toBeUndefined();
    expect(storage.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({
      qualite: "ok", defauts: [{ code: "relecture", raison: "Le déclencheur n'est pas utilisé." }],
    }));
  });

  it("réécrit pour une simple réserve et devenu fautif : la première version, envoyable, reste", async () => {
    const reserve = [{ code: "relecture", raison: "Ton trop vague." }];
    (claude.callClaudeWithContext as any)
      .mockResolvedValueOnce(JSON.stringify({ body: bon }))
      .mockResolvedValueOnce(JSON.stringify({ body: mauvais }));
    (relecture.relire as any).mockResolvedValue(reserve);
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(r).toEqual({ subject: null, body: bon, redige: true });
    expect(storage.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({ body: bon, qualite: "ok", defauts: reserve }));
  });

  it("un ancien message retenu pour une simple réserve part, sans nouvel appel", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ body: bon, subject: null, edited: false, qualite: "a_revoir", defauts: [{ code: "relecture", raison: "x" }] });
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(r).toEqual({ subject: null, body: bon });
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
  });

  it("un reproche périmé ne retient pas l'envoi", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ body: bon, subject: null, edited: false, qualite: "a_revoir", defauts: [{ code: "question_reflexion", raison: "ancienne règle" }] });
    expect(await generateStepMessage("u1", { lead, campaign, step: steps[0], steps })).toEqual({ subject: null, body: bon });
  });

  it("la relecture reçoit la consigne de l'étape, celle que l'auteur a suivie", async () => {
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: bon }));
    await generateStepMessage("u1", { lead, campaign, step: { ...steps[0], intention: "Demander qui voir sur le stand" }, steps });
    expect(relecture.relire).toHaveBeenCalledWith(expect.objectContaining({ intention: "Demander qui voir sur le stand" }));
  });

  it("un cache « à revoir » non édité est resservi avec son drapeau, sans nouvel appel", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ body: mauvais, subject: null, edited: false, qualite: "a_revoir", defauts: [{ code: "tic", raison: "x" }] });
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(r.aRevoir).toBe(true);
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
  });

  it("rédige en mode tiers, avec les exemples et les règles apprises du projet", async () => {
    (storage.getMessageFeedback as any).mockResolvedValue([
      { id: 1, role: "invitation", action: "modifie", original: "o", final: "EXEMPLE DE JEANNE", aRepondu: null },
    ]);
    (storage.getLearnedRules as any).mockResolvedValue([{ id: 1, texte: "REGLE APPRISE", statut: "acceptee" }]);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: bon }));
    await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    const appel = (claude.callClaudeWithContext as any).mock.calls[0][0];
    expect(appel.destinataire).toBe("tiers");
    expect(appel.userMessage).toContain("EXEMPLE DE JEANNE");
    expect(appel.userMessage).toContain("REGLE APPRISE");
    expect(storage.getMessageFeedback).toHaveBeenCalledWith("u1", 7, expect.objectContaining({ role: "invitation" }));
  });

  it("ce qui marche : le bilan des réponses du projet entre dans la consigne quand il y a assez d'envois", async () => {
    const env = (source: string, positive: boolean) => ({ accroche: { source, proposition: "idee", ageJours: 5, role: "invitation" }, responseReceived: positive, reponseTonalite: positive ? "positive" : null });
    (storage.getEnvoisAccroches as any).mockResolvedValue([
      ...Array.from({ length: 10 }, (_, i) => env("actualite", i < 4)),
      ...Array.from({ length: 10 }, () => env("profil", false)),
    ]);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: bon }));
    await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(storage.getEnvoisAccroches).toHaveBeenCalledWith("u1", 7);
    expect((claude.callClaudeWithContext as any).mock.calls[0][0].userMessage).toContain("actualité de la marque : 4 sur 10");
    (storage.getEnvoisAccroches as any).mockResolvedValue([]);
  });

  it("une preuve non validée n'est jamais injectée", async () => {
    (storage.getProjectProof as any).mockResolvedValue({ id: 4, projectId: 7, status: "proposed", clientLabel: "SECRET", whatWasDone: "x", citable: true });
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: bon }));
    await generateStepMessage("u1", { lead: { ...lead, prospectBrief: { ...BRIEF, preuveId: 4 } }, campaign, step: steps[0], steps });
    expect((claude.callClaudeWithContext as any).mock.calls[0][0].userMessage).not.toContain("SECRET");
  });
});

describe("generateStepMessage — prospects sans brief (antérieurs) et notes", () => {
  const campaign = { id: 5, name: "Agence JMD", founderName: "Jeanne", projectId: 7 };
  const steps = [{ id: 1, channel: "linkedin", intention: "Invitation", condition: "always", role: "invitation" }];
  const bon = "Fred, la collection réparable de Petit Bivouac m'a parlé : je dirige JMD, on accompagne des marques outdoor. Au plaisir d'échanger. Jeanne";
  const ancien = { id: 42, name: "Fred Renaud", role: "Cofondateur", company: "Petit Bivouac", prospectBrief: null, auditNotes: "{}" };

  beforeEach(() => {
    vi.clearAllMocks();
    (storage.getOutreachMessages as any).mockResolvedValue([]);
    (storage.getMessageFeedback as any).mockResolvedValue([]);
    (storage.getLearnedRules as any).mockResolvedValue([]);
    (relecture.relire as any).mockResolvedValue([]);
  });

  it("un vieux message en cache n'est PAS servi sans brief : le brief est créé, le cache non édité purgé, le message réécrit", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ body: "vieux texte sans déclencheur", subject: null, edited: false, qualite: "ok" });
    (briefMod.genererBrief as any).mockResolvedValue(BRIEF);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: bon }));
    const r = await generateStepMessage("u1", { lead: { ...ancien }, campaign, step: steps[0], steps });
    expect(r.body).toBe(bon);
    expect(storage.updateLead).toHaveBeenCalledWith(42, "u1", expect.objectContaining({ prospectBrief: expect.objectContaining({ declencheur: BRIEF.declencheur }) }));
    expect(storage.purgeUneditedLeadStepMessages).toHaveBeenCalledWith(42);
  });

  it("brief créé sans déclencheur : rien n'est servi ni rédigé", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ body: "vieux texte", subject: null, edited: false, qualite: "ok" });
    (briefMod.genererBrief as any).mockResolvedValue({ ...BRIEF, declencheur: null });
    await expect(generateStepMessage("u1", { lead: { ...ancien }, campaign, step: steps[0], steps })).rejects.toBeInstanceOf(BriefIncompletError);
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
  });

  it("une note ajoutée sur la fiche devient le déclencheur au passage suivant", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: bon }));
    const lead = { ...ancien, notes: "Vue au salon Outdoor Days", prospectBrief: { ...BRIEF, declencheur: null } };
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(r.body).toBe(bon);
    expect(storage.updateLead).toHaveBeenCalledWith(42, "u1", expect.objectContaining({
      prospectBrief: expect.objectContaining({ declencheur: expect.objectContaining({ fait: "Vue au salon Outdoor Days", source: "note" }) }),
    }));
    expect((claude.callClaudeWithContext as any).mock.calls[0][0].userMessage).toContain("Vue au salon Outdoor Days");
    expect(briefMod.genererBrief).not.toHaveBeenCalled();
  });

  it("un déclencheur périmé (« printemps 2025 ») : brief refait, cache purgé, rien d'écrit si rien de récent", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ body: "Avec les lancements printemps 2025…", subject: null, edited: false, qualite: "ok" });
    (briefMod.genererBrief as any).mockResolvedValue({ ...BRIEF, declencheur: null });
    const lead = { ...ancien, prospectBrief: { ...BRIEF, declencheur: { fait: "le printemps 2025, moment de pression", source: "actualite", date: "2025" } } };
    await expect(generateStepMessage("u1", { lead, campaign, step: steps[0], steps })).rejects.toBeInstanceOf(BriefIncompletError);
    expect(briefMod.genererBrief).toHaveBeenCalledTimes(1);
    expect(storage.purgeUneditedLeadStepMessages).toHaveBeenCalledWith(42);
    expect(storage.updateLead).toHaveBeenCalledWith(42, "u1", expect.objectContaining({ prospectBrief: expect.objectContaining({ declencheur: null }) }));
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
  });

  it("un brief corrigé à la main garde son déclencheur, même ancien", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ body: "texte", subject: null, edited: false, qualite: "ok" });
    const lead = { ...ancien, prospectBrief: { ...BRIEF, edite: true, declencheur: { fait: "Défilé de mars", source: "actualite", date: "2025-03-01" } } };
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(r.body).toBe("texte");
    expect(briefMod.genererBrief).not.toHaveBeenCalled();
  });

  it("un message ÉDITÉ reste servi même sans brief", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ body: "écrit par Jeanne", subject: null, edited: true });
    const r = await generateStepMessage("u1", { lead: { ...ancien }, campaign, step: steps[0], steps });
    expect(r.body).toBe("écrit par Jeanne");
    expect(briefMod.genererBrief).not.toHaveBeenCalled();
  });
});

describe("neutresDuProspect", () => {
  it("nom complet et ses parties, entreprise, ville, expéditrice", () => {
    const n = neutresDuProspect(
      { name: "Marie Dupont", company: "Lumen Concept Store", enrichedProfile: { linkedin: { location: "Lyon, Auvergne-Rhône-Alpes" } } },
      ["Jeanne", "Mejean", null],
    );
    expect(n).toEqual(expect.arrayContaining(["Marie Dupont", "Marie", "Dupont", "Lumen Concept Store", "Lyon", "Jeanne", "Mejean"]));
    expect(n).not.toContain("");
  });
});

describe("nom de la structure et date du jour dans le prompt (30 nov. 2026)", () => {
  const base = {
    founderName: "Jeanne", projectName: "Agence JMD", channel: "linkedin", intention: "", lead: { name: "Lauren", company: "L'Oréal" },
    audit: {}, role: "invitation" as const, angle: "a", aujourdhui: new Date("2026-11-30T10:00:00Z"),
    brief: { declencheur: { fait: "f", source: "post", date: "2026-11-20" }, preuveId: null, raison: "r", proposition: { type: "idee" as const, contenu: "c" }, angles: ["a"], langue: "fr", registre: "vous" as const, genereLe: "", edite: false },
  };
  it("donne la date du jour et le nom complet avec son article", () => {
    const p = buildStepPrompt(base);
    expect(p).toContain("AUJOURD'HUI : 2026-11-30");
    expect(p).toContain("« l'Agence JMD »");
  });
  // 22 déc. 2026 : « je travaille pour l'Agence JMD » ressortait « I work for the Agence JMD »,
  // alors que Jeanne dirige son agence et l'écrit ainsi (« I run Agence JMD »).
  it("structure de l'utilisatrice : elle la dirige, elle n'y travaille pas", () => {
    const p = buildStepPrompt({ ...base, dirige: true });
    expect(p).toContain("« je dirige l'Agence JMD »");
    expect(p).toContain("jamais « je travaille pour »");
  });
  it("message en anglais : la formule est donnée en anglais, sans article français", () => {
    const p = buildStepPrompt({ ...base, dirige: true, brief: { ...base.brief, langue: "en" } });
    expect(p).toContain("« I run Agence JMD »");
    expect(p).toContain("jamais « I work for »");
    expect(p).not.toContain("l'Agence JMD");
  });
  it("projet client : on ne dit jamais que l'expéditrice dirige la structure", () => {
    for (const langue of ["fr", "en"]) {
      const p = buildStepPrompt({ ...base, dirige: false, brief: { ...base.brief, langue } });
      expect(p).not.toMatch(/dirige|I run|travaille pour|I work for/);
    }
  });
  it("articleDeStructure : l'Agence, la Maison, rien pour un nom propre", () => {
    expect(articleDeStructure("Agence JMD")).toBe("l'");
    expect(articleDeStructure("Maison Constance")).toBe("la ");
    expect(articleDeStructure("Lumen")).toBe("");
  });
});

// 21 déc. 2026 : « January trade shows (UK brands) », campagne réglée en anglais (langue = "en"),
// recevait des messages en français. Le brief disait « fr » et la langue de travail du compte,
// injectée en fin de contexte, « prime sur la langue des instructions ».
describe("generateStepMessage — langue de la campagne", () => {
  const BRIEF_FR = { ...BRIEF, langue: "fr" };
  const lead = { id: 268, name: "Hamideh Amiri", role: "Founder", company: "Viva La Gentil", prospectBrief: BRIEF_FR };
  const steps = [{ id: 80, channel: "linkedin", intention: "Short invitation", condition: "always", role: "invitation" }];
  const enAnglais = "Hamideh, Viva La Gentil is showing at Who's Next: I run Agence JMD and will come by your stand. Jeanne";

  beforeEach(() => {
    vi.clearAllMocks();
    (storage.getOutreachMessages as any).mockResolvedValue([]);
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (storage.getMessageFeedback as any).mockResolvedValue([]);
    (storage.getLearnedRules as any).mockResolvedValue([]);
    (relecture.relire as any).mockResolvedValue([]);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: enAnglais }));
  });

  it("une campagne en anglais fait écrire en anglais, même si le brief dit « fr »", async () => {
    const campaign = { name: "January trade shows (UK brands)", founderName: "Jeanne", projectId: 15, langue: "en" };
    await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    const appel = (claude.callClaudeWithContext as any).mock.calls[0][0];
    expect(appel.userMessage).toContain("Langue : en");
    // Une seule consigne de langue, celle du message, à la place de la langue de travail du compte :
    // ajoutée en face d'elle, l'exception ne l'emportait pas toujours (21 déc. 2026).
    expect(appel.langueMessage).toBe("en");
    expect(appel.additionalSystemContext ?? "").not.toMatch(/overrides the working language/);
  });

  it("les exemples de l'utilisatrice écrits dans une autre langue ne sont pas montrés", async () => {
    const exempleFr = "Bonjour, Vous ouvrez Le Blanc Mélangé : c'est le moment où les gens choisissent leurs boutiques. Je vous propose un échange ?";
    const exempleEn = "Hi Claire, you are opening in Shoreditch next month, the moment people pick their shops. Would a short call help?";
    const role = roleDeTouche(steps as any, 0);
    (storage.getMessageFeedback as any).mockResolvedValue([
      { id: 1, role, action: "modifie", final: exempleFr },
      { id: 2, role, action: "modifie", final: exempleEn },
    ]);
    const campaign = { name: "January trade shows (UK brands)", founderName: "Jeanne", projectId: 15, langue: "en" };
    await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    const appel = (claude.callClaudeWithContext as any).mock.calls[0][0];
    expect(appel.userMessage).not.toContain("Le Blanc Mélangé");
    expect(appel.userMessage).toContain("Shoreditch");
  });

  it("un texte sorti en français est réécrit avec la raison, puis gardé s'il est en anglais", async () => {
    const enFrancais = "Bonjour Hamideh, vous exposez à Who's Next le 16 janvier et je serai là ce samedi-là. Je dirige l'Agence JMD. J'ai une idée pour Viva La Gentil. Jeanne.";
    (claude.callClaudeWithContext as any)
      .mockResolvedValueOnce(JSON.stringify({ body: enFrancais }))
      .mockResolvedValueOnce(JSON.stringify({ body: enAnglais }));
    const campaign = { name: "January trade shows (UK brands)", founderName: "Jeanne", projectId: 15, langue: "en" };
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    const reecriture = (claude.callClaudeWithContext as any).mock.calls[1][0];
    expect(reecriture.userMessage).toContain(raisonHorsLangue("en"));
    expect(r.body).toBe(enAnglais);
    expect(r.aRevoir).toBeFalsy();
  });

  it("un texte resté en français après la réécriture est marqué « à revoir » : il ne part pas", async () => {
    const enFrancais = "Bonjour Hamideh, vous exposez à Who's Next le 16 janvier et je serai là ce samedi-là. Je dirige l'Agence JMD. J'ai une idée pour Viva La Gentil. Jeanne.";
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: enFrancais }));
    const campaign = { name: "January trade shows (UK brands)", founderName: "Jeanne", projectId: 15, langue: "en" };
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(r.aRevoir).toBe(true);
    expect(storage.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({
      qualite: "a_revoir", defauts: expect.arrayContaining([expect.objectContaining({ code: "langue" })]),
    }));
  });

  // 23 déc. 2026 : la langue suit la personne, dans toutes les campagnes.
  const CAMPAGNE_FR = { name: "Nouveaux directeurs marketing", founderName: "Jeanne", projectId: 15, langue: "fr" };
  const britannique = { ...lead, enrichedProfile: { langueMessages: "en", linkedin: { raw: { country_code: "FR" } } } };
  const EN_FRANCAIS = "Bonjour Hamideh, vous exposez à Who's Next le 16 janvier et je serai là ce samedi-là. Je dirige l'Agence JMD.";

  it("un prospect qui lit l'anglais reçoit de l'anglais dans une campagne en français", async () => {
    await generateStepMessage("u1", { lead: britannique, campaign: CAMPAGNE_FR, step: steps[0], steps });
    const appel = (claude.callClaudeWithContext as any).mock.calls[0][0];
    expect(appel.langueMessage).toBe("en");
    expect(appel.userMessage).toContain("Langue : en");
    expect(relecture.relire).toHaveBeenCalledWith(expect.objectContaining({ langue: "en" }));
  });

  it("un texte de Naya gardé dans la mauvaise langue est réécrit, pas resservi", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ subject: null, body: EN_FRANCAIS, edited: false, qualite: "ok" });
    const r = await generateStepMessage("u1", { lead: britannique, campaign: CAMPAGNE_FR, step: steps[0], steps });
    expect(r).toMatchObject({ body: enAnglais, redige: true });
  });

  it("même si le nouveau texte n'est pas gardé (trop proche), l'ancien dans la mauvaise langue ne reste pas", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ subject: null, body: EN_FRANCAIS, edited: false, qualite: "ok" });
    const r = await generateStepMessage("u1", { lead: britannique, campaign: CAMPAGNE_FR, step: steps[0], steps, previousTexts: [enAnglais] });
    expect(r.tropProche).toBe(true);
    expect(storage.upsertLeadStepMessage).not.toHaveBeenCalled();
    expect(storage.deleteLeadStepMessage).toHaveBeenCalledWith(britannique.id, steps[0].id);
  });

  it("un texte dans sa langue, écrit à la main ou d'un prospect validé n'est jamais retiré", async () => {
    for (const [message, qui] of [
      [{ body: enAnglais, edited: false }, britannique], [{ body: EN_FRANCAIS, edited: true }, britannique],
      [{ body: EN_FRANCAIS, edited: false }, { ...britannique, validatedAt: new Date() }],
    ] as const) {
      (storage.getLeadStepMessage as any).mockResolvedValue({ subject: null, qualite: "ok", ...message });
      await generateStepMessage("u1", { lead: qui, campaign: CAMPAGNE_FR, step: steps[0], steps });
    }
    expect(storage.deleteLeadStepMessage).not.toHaveBeenCalled();
  });

  it("un texte déjà signalé pour sa langue n'est pas réécrit en boucle", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ subject: null, body: EN_FRANCAIS, edited: false, qualite: "a_revoir", defauts: [{ code: "langue", raison: "r" }] });
    const r = await generateStepMessage("u1", { lead: britannique, campaign: CAMPAGNE_FR, step: steps[0], steps });
    expect(r).toMatchObject({ body: EN_FRANCAIS, aRevoir: true });
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
  });

  it("prospect validé : le texte n'est pas remplacé par un autre qu'elle n'a pas lu, il est retenu", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ subject: null, body: EN_FRANCAIS, edited: false, qualite: "ok" });
    const r = await generateStepMessage("u1", { lead: { ...britannique, validatedAt: new Date() }, campaign: CAMPAGNE_FR, step: steps[0], steps });
    expect(r).toMatchObject({ body: EN_FRANCAIS, aRevoir: true, defauts: [{ code: "langue", raison: raisonHorsLangue("en") }] });
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
  });

  it("un texte écrit à la main est gardé, même dans une autre langue", async () => {
    (storage.getLeadStepMessage as any).mockResolvedValue({ subject: null, body: EN_FRANCAIS, edited: true });
    const r = await generateStepMessage("u1", { lead: britannique, campaign: CAMPAGNE_FR, step: steps[0], steps });
    expect(r.body).toBe(EN_FRANCAIS);
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
  });

  it("la relecture sait que le message est en anglais", async () => {
    const campaign = { name: "January trade shows (UK brands)", founderName: "Jeanne", projectId: 15, langue: "en" };
    await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(relecture.relire).toHaveBeenCalledWith(expect.objectContaining({ langue: "en" }));
  });

  it("une campagne sans langue garde le comportement d'avant : langue du brief, aucune exception", async () => {
    const campaign = { name: "Lyon", founderName: "Jeanne", projectId: 7 };
    await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    const appel = (claude.callClaudeWithContext as any).mock.calls[0][0];
    expect(appel.userMessage).toContain("Langue : fr");
    expect(appel.langueMessage ?? null).toBeNull();
    expect(appel.additionalSystemContext ?? "").not.toMatch(/Language of this message|Langue de ce message/);
  });
});

// 22 déc. 2026 : la note d'Hamideh s'arrêtait sur « and would like to ». Le texte trop long était
// coupé AVANT le contrôle qualité : l'IA n'apprenait jamais qu'elle avait dépassé la limite.
describe("generateStepMessage — message LinkedIn trop long", () => {
  const lead = { id: 268, name: "Hamideh Amiri", role: "Founder", company: "Viva La Gentil", prospectBrief: BRIEF };
  const campaign = { name: "Salons", founderName: "Jeanne", projectId: 15, projectName: "Agence JMD" };
  const steps = [{ id: 80, channel: "linkedin", intention: "Invitation", condition: "always", role: "invitation" }];
  const long = (n: number) => `Hamideh, Viva La Gentil expose en janvier, version ${n}. ${"Votre collection arrive devant des acheteurs qui la découvrent. ".repeat(5)}Je peux passer vous voir ? Jeanne`;
  const court = "Hamideh, Viva La Gentil expose en janvier et j'ai une idée pour la présenter aux acheteurs. Je passe vous la montrer ? Jeanne";
  const appels = () => (claude.callClaudeWithContext as any).mock.calls.map((c: any[]) => c[0].userMessage as string);

  beforeEach(() => {
    vi.clearAllMocks();
    (storage.getOutreachMessages as any).mockResolvedValue([]);
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (storage.getMessageFeedback as any).mockResolvedValue([]);
    (relecture.relire as any).mockResolvedValue([]);
  });

  it("n'est pas coupé : l'IA le raccourcit elle-même, à partir de sa version", async () => {
    (claude.callClaudeWithContext as any)
      .mockResolvedValueOnce(JSON.stringify({ body: long(1) }))
      .mockResolvedValueOnce(JSON.stringify({ body: court }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(appels()).toHaveLength(2);
    expect(appels()[0]).not.toContain("VERSION À RACCOURCIR");
    expect(appels()[1]).toContain("VERSION À RACCOURCIR");
    expect(appels()[1]).toContain(long(1));
    expect(r).toEqual({ subject: null, body: court, redige: true });
  });

  it("une réécriture pour une autre raison qui devient trop longue est raccourcie à son tour", async () => {
    (relecture.relire as any).mockResolvedValueOnce([{ code: "relecture", raison: "Ton trop lyrique." }]).mockResolvedValue([]);
    (claude.callClaudeWithContext as any)
      .mockResolvedValueOnce(JSON.stringify({ body: court }))
      .mockResolvedValueOnce(JSON.stringify({ body: long(2) }))
      .mockResolvedValueOnce(JSON.stringify({ body: court }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(appels()).toHaveLength(3);
    expect(appels()[1]).not.toContain("VERSION À RACCOURCIR");
    expect(appels()[2]).toContain(long(2));
    expect(r.body).toBe(court);
    expect(r.aRevoir).toBeUndefined();
  });

  it("toujours trop long : gardé entier et « à revoir », jamais coupé en pleine phrase", async () => {
    (claude.callClaudeWithContext as any).mockImplementation(async () =>
      JSON.stringify({ body: long((claude.callClaudeWithContext as any).mock.calls.length) }));
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[0], steps });
    expect(appels()).toHaveLength(3);
    expect(r.body).toBe(long(3));
    expect(r.aRevoir).toBe(true);
    expect(storage.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({
      body: long(3), qualite: "a_revoir", defauts: [expect.objectContaining({ code: "trop_long" })],
    }));
  });
});

describe("redigerTouche — qui dirige la structure", () => {
  const lead = { id: 268, name: "Hamideh Amiri", role: "Founder", company: "Viva La Gentil", prospectBrief: BRIEF };
  const steps = [{ id: 80, channel: "linkedin", intention: "Invitation", condition: "always", role: "invitation" }];
  const ecrire = async (projet: any, campagne: any = {}) => {
    vi.clearAllMocks();
    (storage as any).getProject = vi.fn(async () => projet);
    (storage.getOutreachMessages as any).mockResolvedValue([]);
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (relecture.relire as any).mockResolvedValue([]);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: "Hamideh, une idée pour Viva La Gentil en janvier. Je passe vous la montrer ? Jeanne" }));
    await generateStepMessage("u1", { lead, campaign: { name: "Salons", founderName: "Jeanne", projectId: 15, ...campagne }, step: steps[0], steps });
    return (claude.callClaudeWithContext as any).mock.calls[0][0].userMessage as string;
  };
  it("projet de l'utilisatrice : elle dirige, même quand l'appelant donne déjà le nom du projet", async () => {
    expect(await ecrire({ id: 15, name: "Agence JMD", projectKind: null })).toContain("« je dirige l'Agence JMD »");
    expect(await ecrire({ id: 15, name: "Agence JMD", projectKind: null }, { projectName: "Agence JMD" })).toContain("« je dirige l'Agence JMD »");
  });
  it("projet client, ou projet illisible : rien n'est affirmé", async () => {
    expect(await ecrire({ id: 15, name: "Agence JMD", projectKind: "client" })).not.toContain("dirige");
    expect(await ecrire(undefined, { projectName: "Agence JMD" })).not.toContain("dirige");
  });
});

// 23 déc. 2026 : « JMD » seul mettait le message « à revoir ». Naya complète le nom elle-même.
describe("generateStepMessage — le nom de la structure est complété", () => {
  const lead = { id: 286, name: "Ariane Terrier", role: "Directrice marketing", company: "Solveo", prospectBrief: BRIEF };
  const campaign = { name: "Partenaires", founderName: "Jeanne", projectId: 15, projectName: "Agence JMD" };
  const email = [{ id: 45, channel: "email", intention: "Ouverture", condition: "always", role: "email_ouverture" }];
  const ecrire = async (reponse: any, steps: any[], langue: string | null = null) => {
    vi.clearAllMocks();
    (storage as any).getProject = vi.fn(async () => ({ id: 15, name: "Agence JMD", projectKind: null }));
    (storage.getOutreachMessages as any).mockResolvedValue([]);
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (relecture.relire as any).mockResolvedValue([]);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify(reponse));
    return generateStepMessage("u1", { lead, campaign: { ...campaign, langue }, step: steps[0], steps });
  };

  it("dans l'objet et dans le corps, sans rappeler l'IA", async () => {
    const corps = "Bonjour Ariane,\n\nVotre publication pose la question de ce qui crée la demande avant que les outils ne la captent, et peu d'agences la formulent aussi clairement.\n\nSolveo garde la stratégie et la relation avec ses clients, JMD produit les contenus qui rendent les marques visibles en amont, sous votre direction et à votre rythme.\n\nC'est un sujet chez vous en ce moment ?";
    const r = await ecrire({ subject: "Solveo et JMD", body: corps }, email);
    expect(claude.callClaudeWithContext).toHaveBeenCalledTimes(1);
    expect(r.subject).toBe("Solveo et l'Agence JMD");
    expect(r.body).toContain("ses clients, l'Agence JMD produit");
    expect(r.aRevoir).toBeUndefined();
  });

  it("dans une campagne en anglais, sans article français", async () => {
    const steps = [{ id: 81, channel: "linkedin", intention: "Suite", condition: "always", role: "premier_message" }];
    const r = await ecrire({ body: "Dear Ariane, you keep the strategy and the client, JMD handles the content for Solveo. Shall I send you one example? Jeanne" }, steps, "en");
    expect(r.body).toContain("the client, Agence JMD handles");
    expect(r.aRevoir).toBeUndefined();
  });
});

describe("generateStepMessage — la phrase de présentation revient d'un message à l'autre", () => {
  const lead = { id: 268, name: "Hamideh Amiri", role: "Founder", company: "Viva La Gentil", prospectBrief: BRIEF };
  const campaign = { name: "Salons", founderName: "Jeanne", projectId: 15 };
  const steps = [
    { id: 80, channel: "linkedin", intention: "Invitation", condition: "always", role: "invitation" },
    { id: 81, channel: "linkedin", intention: null, condition: "if_invite_accepted", role: "premier_message" },
  ];
  const invitation = "Hamideh, le nom Viva La Gentil se lit déjà comme une invitation. Je dirige l'Agence JMD, studio éditorial et créatif. Jeanne";
  const suite = "Merci Hamideh. Je dirige l'Agence JMD, studio éditorial et créatif. J'ai une piste pour présenter votre collection aux acheteurs parisiens. Je vous l'envoie ? Jeanne";
  const enBase = (textes: Record<number, string>) => (storage.getLeadStepMessage as any).mockImplementation(async (_l: number, id: number) =>
    textes[id] ? { body: textes[id], subject: null, edited: false, qualite: "ok" } : undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    (storage as any).getProject = vi.fn(async () => ({ id: 15, name: "Agence JMD", projectKind: "personal" }));
    (storage.getOutreachMessages as any).mockResolvedValue([]);
    (relecture.relire as any).mockResolvedValue([]);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: suite }));
  });

  it("le message est gardé du premier coup", async () => {
    enBase({ 80: invitation });
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[1], steps });
    expect(claude.callClaudeWithContext).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ subject: null, body: suite, redige: true });
  });
  it("une fois gardé, il n'est jamais réécrit au passage suivant", async () => {
    enBase({ 80: invitation, 81: suite });
    const r = await generateStepMessage("u1", { lead, campaign, step: steps[1], steps });
    expect(claude.callClaudeWithContext).not.toHaveBeenCalled();
    expect(r).toEqual({ subject: null, body: suite });
  });
  it("aucune lecture du projet quand le texte gardé ne ressemble à aucun autre (page rapide)", async () => {
    enBase({ 80: invitation, 81: "Merci Hamideh. Une piste pour présenter votre collection aux acheteurs parisiens. Je vous l'envoie ? Jeanne" });
    await generateStepMessage("u1", { lead, campaign, step: steps[1], steps });
    expect((storage as any).getProject).not.toHaveBeenCalled();
  });
});

// 23 déc. 2026 : l'angle « présenter la grille de prix » sans grille dans Naya ; l'IA écrivait
// « 1 500 à 2 500 euros » ou « quatre à six contenus » de sa propre initiative.
describe("redigerTouche — les chiffres inventés", () => {
  const steps = [{ id: 1, channel: "linkedin", condition: "always", stepOrder: 1, intention: "Relance avec un exemple de bloc mensuel" }] as any[];
  const INVENTE = "Bonjour Fred, Petit Bivouac lance sa collection. Un bloc mensuel, c'est quatre à six contenus pour 1 500 euros. Je vous l'envoie ? Jeanne";
  const SOBRE = "Bonjour Fred, Petit Bivouac lance sa collection réparable. J'ai une série courte en tête sur ce geste. Je vous l'envoie ? Jeanne";
  const lead = (over: any = {}) => ({ id: 30, name: "Fred Renaud", company: "Petit Bivouac", prospectBrief: BRIEF, ...over });
  const ecrire = (campaign: any, l: any = lead()) => generateStepMessage("u1", { lead: l, campaign, step: steps[0], steps, instructions: "" } as any);

  beforeEach(() => {
    vi.clearAllMocks();
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (storage.getOutreachMessages as any).mockResolvedValue([]);
  });

  it("la consigne d'écriture interdit tout prix, volume ou délai qui n'est pas donné", async () => {
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: SOBRE }));
    await ecrire({ id: 12, founderName: "Jeanne", offer: "Grille de prix courte d'un bloc mensuel" });
    expect((claude.callClaudeWithContext as any).mock.calls[0][0].userMessage).toMatch(/CHIFFRES : aucun prix, volume, délai ni résultat/);
  });

  it("un chiffre inventé fait réécrire, avec la raison", async () => {
    (claude.callClaudeWithContext as any)
      .mockResolvedValueOnce(JSON.stringify({ body: INVENTE }))
      .mockResolvedValueOnce(JSON.stringify({ body: SOBRE }));
    const r: any = await ecrire({ id: 12, founderName: "Jeanne", offer: "Grille de prix courte d'un bloc mensuel" });
    expect(r.body).toBe(SOBRE);
    expect(r.aRevoir).toBeUndefined();
    expect((claude.callClaudeWithContext as any).mock.calls[1][0].userMessage).toContain("« 1 500 euros »");
  });

  it("s'il revient, le message est retenu « à revoir »", async () => {
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: INVENTE }));
    const r: any = await ecrire({ id: 12, founderName: "Jeanne", offer: "Grille de prix courte d'un bloc mensuel" });
    expect(r.aRevoir).toBe(true);
    expect(r.defauts.map((d: any) => d.code)).toEqual(["chiffre_invente"]);
  });

  it("les chiffres de l'offre passent du premier coup", async () => {
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: INVENTE }));
    const r: any = await ecrire({ id: 12, founderName: "Jeanne", offer: "Bloc mensuel de 4 à 6 contenus, 1 500 € HT." });
    expect(r.aRevoir).toBeUndefined();
    expect(claude.callClaudeWithContext).toHaveBeenCalledTimes(1);
  });

  it("un chiffre que l'IA a mis elle-même dans le brief ne le justifie pas, sauf brief corrigé à la main", async () => {
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: INVENTE }));
    const proposition = { type: "idee", contenu: "un bloc de 4 à 6 contenus à 1 500 €" };
    const campaign = { id: 12, founderName: "Jeanne", offer: "Grille de prix courte" };
    const parIA: any = await ecrire(campaign, lead({ prospectBrief: { ...BRIEF, proposition } }));
    expect(parIA.aRevoir).toBe(true);
    const parElle: any = await ecrire(campaign, lead({ prospectBrief: { ...BRIEF, proposition, edite: true } }));
    expect(parElle.aRevoir).toBeUndefined();
  });
});

describe("la date plutôt qu'une durée, et la campagne comme raison d'écrire (2 janv. 2027)", () => {
  const base = {
    founderName: "Jeanne", projectName: "Agence JMD", intention: "", lead: { name: "Yvonne", company: "Kemi Telford" }, audit: {},
    angle: "la collection", channel: "linkedin", role: "invitation" as const,
  };
  it("dit que le message partira un autre jour", () => {
    expect(buildStepPrompt({ ...base, brief: BRIEF as any })).toMatch(/partira un autre jour[^\n]*donne la date/i);
  });
  it("sans fait précis : part de la campagne, sans rien affirmer sur la personne", () => {
    const p = buildStepPrompt({ ...base, brief: { ...BRIEF, declencheur: { fait: "Who's Next : samedi 16 janvier.", source: "campagne" } } as any });
    expect(p).toContain("Who's Next : samedi 16 janvier.");
    expect(p).toMatch(/aucun fait vérifié/i);
    expect(p).not.toContain("Déclencheur réel");
  });
  it("une durée écrite malgré tout est remplacée par la date du salon", async () => {
    vi.clearAllMocks();
    const dans3Semaines = new Date(Date.now() + 21 * 86_400_000);
    const debut = dans3Semaines.toISOString().slice(0, 10);
    salons.liste = [{ nom: "Who's Next", statut: "suivi", jours: [debut], debut, fin: debut, changement: null }];
    (storage.getLeadStepMessage as any).mockResolvedValue(undefined);
    (storage.getOutreachMessages as any).mockResolvedValue([]);
    (claude.callClaudeWithContext as any).mockResolvedValue(JSON.stringify({ body: "Dear Yvonne, Who's Next is three weeks away and Kemi Telford will be there. Jeanne" }));
    const r = await generateStepMessage("u1", {
      lead: { id: 1, name: "Yvonne Telford", company: "Kemi Telford", prospectBrief: { ...BRIEF, langue: "en" } },
      campaign: { id: 5, projectId: null, founderName: "Jeanne", langue: "en" },
      step: { id: 11, channel: "linkedin", intention: null, role: "invitation" }, steps: [{ id: 11, channel: "linkedin", intention: null, role: "invitation" }],
    });
    salons.liste = [];
    expect(r.body).toContain(`Who's Next is on ${dans3Semaines.getUTCDate()} `);
    expect(r.body).not.toContain("weeks");
    expect(claude.callClaudeWithContext).toHaveBeenCalledTimes(1);
  });
});
