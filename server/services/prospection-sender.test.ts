import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mocks pour les tests d'intégration de runProspectionSender : DB, génération de
// message et LinkedIn sont mockés ; fetch (envoi email via SendGrid) est stubé
// globalement dans chaque test. Les helpers purs (daysBetween, withinSendingWindow,
// planNextStep) ci-dessous n'utilisent aucune de ces dépendances.
vi.mock("../storage", () => ({
  storage: {
    getDueEnrollments: vi.fn(),
    getLeadSignals: vi.fn(),
    getSequenceSteps: vi.fn(),
    getLeads: vi.fn(),
    getLead: vi.fn(),
    marquerPremierContact: vi.fn(),
    getBrandDna: vi.fn(),
    getUser: vi.fn(),
    getProspectionCampaign: vi.fn(),
    updateLeadSequenceState: vi.fn(),
    getUserPreferences: vi.fn(),
    createOutreachMessage: vi.fn(),
    countOutreachSentSince: vi.fn(),
    getLastOutreachSentAt: vi.fn(),
    getLinkedInAttemptTimestampsSince: vi.fn(),
    recordLinkedInSendAttempt: vi.fn(),
    updateUserPreferences: vi.fn(),
    claimStepSend: vi.fn(),
    markStepSendSent: vi.fn(),
    releaseStepSend: vi.fn(),
    getReservedStepOrders: vi.fn(),
    getStepSendsForLead: vi.fn(),
    setLeadUnreachable: vi.fn(),
    setLeadSequenceGuard: vi.fn(),
    getProject: vi.fn(),
    getConnexionProjet: vi.fn(),
    upsertConnexionProjet: vi.fn(),
    excludeLeadFromCampaign: vi.fn(),
    markRelationVerifiee: vi.fn(),
    setOutreachProviderIds: vi.fn(),
    isLeadUnsubscribed: vi.fn(),
    updateLead: vi.fn(),
    getLeadSequenceState: vi.fn(),
    memePersonneARepondu: vi.fn(),
    estProspectBloque: vi.fn(),
  },
}));

// Le suivi de santé ne touche jamais une vraie base dans les tests.
vi.mock("./fil/etat-taches-fond", () => ({ suivrePassage: async (_n: string, fn: () => Promise<unknown>) => fn() }));
vi.mock("./salons/retenue-deps", () => ({ salonsDeRetenue: vi.fn(async () => []) }));
vi.mock("./unipile-mail", () => ({ sendEmailUnipile: vi.fn() }));

vi.mock("./sequence-message", () => ({
  generateStepMessage: vi.fn(),
  combineInstructions: vi.fn(() => ""),
  roleDeTouche: vi.fn(() => "invitation"),
  BriefIncompletError: class BriefIncompletError extends Error {},
}));

vi.mock("./linkedin", () => ({
  linkedinConfigured: vi.fn(() => false),
  sendLinkedInStep: vi.fn(),
  checkConnection: vi.fn(async () => ({ ok: true, connected: false, error: null })),
}));

import { salonsDeRetenue } from "./salons/retenue-deps";
import {
  planNextStep,
  withinSendingWindow,
  daysBetween,
  runProspectionSender,
  nextLinkedInFailureState,
  LINKEDIN_FAILURE_BACKOFF_BASE_MIN,
  LINKEDIN_MAX_CONSECUTIVE_FAILURES,
  emailGapMs,
  emailGapElapsed,
  receptionReponsesEnLigne,
  RAISON_DOUBLON_A_REPONDU,
  corpsEmailGmail,
  retirerSignatureFinale,
  envoyerEmailProspect,
} from "./prospection-sender";
import { RAISON_SANS_SUITE, RAISON_VALIDATION_MANQUANTE } from "./prospection-validation";
import { storage } from "../storage";
import { generateStepMessage } from "./sequence-message";
import { linkedinConfigured, sendLinkedInStep, checkConnection } from "./linkedin";
import { sendEmailUnipile } from "./unipile-mail";

describe("daysBetween", () => {
  it("compte les jours pleins écoulés", () => {
    expect(daysBetween(new Date("2026-07-01T09:00:00Z"), new Date("2026-07-04T09:00:00Z"))).toBe(3);
    expect(daysBetween(new Date("2026-07-01T09:00:00Z"), new Date("2026-07-01T20:00:00Z"))).toBe(0);
  });
});

describe("withinSendingWindow", () => {
  const opts = { startMin: 9 * 60, endMin: 18 * 60, workDays: new Set(["mon", "tue", "wed", "thu", "fri"]) };
  it("jour ouvré + dans les heures → true", () => {
    expect(withinSendingWindow(10 * 60, "tue", opts)).toBe(true);
  });
  it("avant l'ouverture → false", () => {
    expect(withinSendingWindow(8 * 60, "tue", opts)).toBe(false);
  });
  it("après la fermeture → false", () => {
    expect(withinSendingWindow(18 * 60, "tue", opts)).toBe(false);
  });
  it("week-end → false même en pleine journée", () => {
    expect(withinSendingWindow(11 * 60, "sat", opts)).toBe(false);
    expect(withinSendingWindow(11 * 60, "sun", opts)).toBe(false);
  });
});

// Revue post-commit 261835e, défaut Critique 2 : sur échec franc, l'ancien code ne
// bornait ni ne reculait rien — `nextRunAt` restait inchangé et le lead due était
// retenté à chaque tick (60s), indéfiniment. Recul exponentiel par lead (PAS par
// compte — le compte est protégé séparément par la garde de risque), abandon après
// `LINKEDIN_MAX_CONSECUTIVE_FAILURES`.
describe("nextLinkedInFailureState — recul exponentiel puis abandon après N échecs LinkedIn consécutifs (par lead)", () => {
  const NOW = new Date("2026-01-13T09:00:00.000Z");
  const MIN = 60_000;

  it("1er échec (0 → 1) → recul de LINKEDIN_FAILURE_BACKOFF_BASE_MIN minutes", () => {
    expect(nextLinkedInFailureState(0, NOW)).toEqual({
      abandon: false,
      consecutiveFailures: 1,
      nextRunAt: new Date(NOW.getTime() + LINKEDIN_FAILURE_BACKOFF_BASE_MIN * MIN),
    });
  });

  it("2e échec (1 → 2) → recul doublé", () => {
    expect(nextLinkedInFailureState(1, NOW)).toEqual({
      abandon: false,
      consecutiveFailures: 2,
      nextRunAt: new Date(NOW.getTime() + LINKEDIN_FAILURE_BACKOFF_BASE_MIN * 2 * MIN),
    });
  });

  it("3e échec (2 → 3) → recul quadruplé", () => {
    expect(nextLinkedInFailureState(2, NOW)).toEqual({
      abandon: false,
      consecutiveFailures: 3,
      nextRunAt: new Date(NOW.getTime() + LINKEDIN_FAILURE_BACKOFF_BASE_MIN * 4 * MIN),
    });
  });

  it("4e échec (3 → 4) → recul ×8", () => {
    expect(nextLinkedInFailureState(3, NOW)).toEqual({
      abandon: false,
      consecutiveFailures: 4,
      nextRunAt: new Date(NOW.getTime() + LINKEDIN_FAILURE_BACKOFF_BASE_MIN * 8 * MIN),
    });
  });

  it(`${LINKEDIN_MAX_CONSECUTIVE_FAILURES}e échec consécutif → abandon de la séquence pour CE lead, aucun nextRunAt`, () => {
    const got = nextLinkedInFailureState(LINKEDIN_MAX_CONSECUTIVE_FAILURES - 1, NOW);
    expect(got).toEqual({ abandon: true, consecutiveFailures: LINKEDIN_MAX_CONSECUTIVE_FAILURES, nextRunAt: null });
  });

  it("pure : mêmes entrées → même sortie, `now` entre par la signature", () => {
    expect(nextLinkedInFailureState(2, NOW)).toEqual(nextLinkedInFailureState(2, NOW));
  });
});

const steps = [
  { delayDays: 0 }, // étape 1 (index 0)
  { delayDays: 3 }, // étape 2
  { delayDays: 4 }, // étape 3
];

describe("emailGapMs / emailGapElapsed", () => {
  it("l'écart exigé est toujours entre 3 et 8 minutes", () => {
    for (let i = 0; i < 500; i++) {
      const gap = emailGapMs(new Date(1_780_000_000_000 + i * 7_919));
      expect(gap).toBeGreaterThanOrEqual(3 * 60_000);
      expect(gap).toBeLessThan(8 * 60_000);
    }
  });
  it("l'écart varie d'un envoi à l'autre (pas un rythme fixe)", () => {
    const gaps = new Set(Array.from({ length: 20 }, (_, i) => emailGapMs(new Date(1_780_000_000_000 + i * 61_000))));
    expect(gaps.size).toBeGreaterThan(10);
  });
  it("le même dernier envoi donne toujours le même écart (pas de nouveau tirage à chaque passage)", () => {
    const last = new Date("2026-06-10T07:00:00.123Z");
    expect(emailGapMs(last)).toBe(emailGapMs(new Date(last)));
  });
  it("aucun email encore envoyé → peut partir", () => {
    expect(emailGapElapsed(null, new Date())).toBe(true);
  });
  it("respecte l'écart exigé", () => {
    const last = new Date("2026-06-10T07:00:00.000Z");
    const gap = emailGapMs(last);
    expect(emailGapElapsed(last, new Date(last.getTime() + gap - 1))).toBe(false);
    expect(emailGapElapsed(last, new Date(last.getTime() + gap))).toBe(true);
  });
});

describe("receptionReponsesEnLigne — envoi automatique Unipile seulement si les réponses sont reçues (spec §8)", () => {
  it("secret + APP_URL https → en ligne", () => {
    expect(receptionReponsesEnLigne({ UNIPILE_WEBHOOK_SECRET: "s", APP_URL: "https://hellonaya.app", NODE_ENV: "production" })).toBe(true);
  });
  it("secret absent ou vide → hors ligne", () => {
    expect(receptionReponsesEnLigne({ APP_URL: "https://hellonaya.app" })).toBe(false);
    expect(receptionReponsesEnLigne({ UNIPILE_WEBHOOK_SECRET: "  ", APP_URL: "https://hellonaya.app" })).toBe(false);
  });
  it("APP_URL absente → hors ligne", () => {
    expect(receptionReponsesEnLigne({ UNIPILE_WEBHOOK_SECRET: "s" })).toBe(false);
  });
  it("production : APP_URL en http:// → hors ligne ; hors production : accepté", () => {
    expect(receptionReponsesEnLigne({ UNIPILE_WEBHOOK_SECRET: "s", APP_URL: "http://hellonaya.app", NODE_ENV: "production" })).toBe(false);
    expect(receptionReponsesEnLigne({ UNIPILE_WEBHOOK_SECRET: "s", APP_URL: "http://localhost:5000", NODE_ENV: "development" })).toBe(true);
  });
});

describe("planNextStep", () => {
  it("currentStep=0 → envoie l'étape 0, programme l'étape 1 à +3j", () => {
    expect(planNextStep(0, steps)).toEqual({ sendIndex: 0, done: false, nextDelayDays: 3 });
  });
  it("currentStep=1 → envoie l'étape 1, programme l'étape 2 à +4j", () => {
    expect(planNextStep(1, steps)).toEqual({ sendIndex: 1, done: false, nextDelayDays: 4 });
  });
  it("currentStep=2 (dernière) → envoie l'étape 2 puis termine", () => {
    expect(planNextStep(2, steps)).toEqual({ sendIndex: 2, done: true, nextDelayDays: null });
  });
  it("currentStep au-delà → plus rien à envoyer (terminé)", () => {
    expect(planNextStep(3, steps)).toEqual({ sendIndex: null, done: true, nextDelayDays: null });
  });
  it("séquence vide → terminé", () => {
    expect(planNextStep(0, [])).toEqual({ sendIndex: null, done: true, nextDelayDays: null });
  });
});

describe("runProspectionSender — worker loop (intégration)", () => {
  const ORIGINAL_ENABLED = process.env.PROSPECTION_SENDING_ENABLED;
  const ORIGINAL_SENDGRID_KEY = process.env.SENDGRID_API_KEY;
  const ORIGINAL_RECEPTION = { UNIPILE_WEBHOOK_SECRET: process.env.UNIPILE_WEBHOOK_SECRET, APP_URL: process.env.APP_URL };

  const baseState = (overrides: Record<string, any> = {}) => ({
    id: 1,
    leadId: 1,
    campaignId: 10,
    userId: "u1",
    status: "active",
    currentStep: 0,
    nextRunAt: new Date(Date.now() - 1000),
    enrolledAt: new Date(Date.now() - 1000),
    lastStepSentAt: null,
    repliedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });

  const baseStep = (overrides: Record<string, any> = {}) => ({
    id: 100,
    campaignId: 10,
    userId: "u1",
    stepOrder: 1,
    channel: "email",
    delayDays: 0,
    subjectTemplate: null,
    bodyTemplate: null,
    intention: "opening",
    condition: "always",
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });

  // Pays/ville par défaut : FRANCE, toujours structurellement joignable — les tests
  // qui ne portent PAS sur la fenêtre cible / les sessions (garde de risque,
  // idempotence, plafonds…) n'ont pas à s'en soucier. `LINKEDIN_TEST_NOW` (fixé par
  // fake timers ci-dessous) tombe dans la fenêtre FR ET dans une session réelle
  // calculée pour userId "u1" à cette date — voir describe "fenêtre cible & sessions"
  // pour le calcul et la preuve par mutation.
  const baseLead = (overrides: Record<string, any> = {}) => ({
    id: 1,
    userId: "u1",
    email: "lead@example.com",
    name: "Lead Test",
    linkedinUrl: null,
    // Public déjà vérifié par défaut : seuls les tests « public de campagne » le remettent à null.
    relationVerifieeAt: new Date("2026-01-01T00:00:00Z"),
    // Validé par défaut : seuls les tests « validation » le remettent à null.
    validatedAt: new Date("2026-01-01T00:00:00Z"),
    outreachUnreachableReason: null,
    enrichedProfile: { linkedin: { raw: { country_code: "FR", city: null } } },
    ...overrides,
  });

  const baseSignals = (overrides: Record<string, any> = {}) => ({
    opened: false,
    clicked: false,
    bounced: false,
    replied: false,
    inviteAccepted: false,
    ...overrides,
  });

  // Fenêtre d'envoi volontairement large (00:00–23:59, 7j/7) : le check de fenêtre
  // passe déterministement quel que soit le fuseau/jour d'exécution réel des tests.
  const openPrefs = (overrides: Record<string, any> = {}) => ({
    timezone: "UTC",
    workDayStart: "00:00",
    workDayEnd: "23:59",
    workDays: "sun,mon,tue,wed,thu,fri,sat",
    prospectionSenderEmail: "sender@example.com",
    prospectionSenderName: "Jeanne",
    prospectionSenderAddress: null,
    prospectionSenderCity: null,
    prospectionSenderCountry: null,
    prospectionSendgridApiKey: null,
    linkedinUnipileAccountId: null,
    // Compte connecté il y a bien plus de 15 jours : palier mature (15/jour) de la garde
    // de risque LinkedIn par défaut dans ces tests — les scénarios qui veulent tester le
    // ramp-up ou la garde le surchargent explicitement (voir tests dédiés ci-dessous).
    linkedinAccountConnectedAt: new Date(Date.now() - 60 * 86400000),
    linkedinRestrictedAt: null,
    linkedinRestrictedReason: null,
    ...overrides,
  });

  let fetchMock: ReturnType<typeof vi.fn>;

  // "Maintenant" FIGÉ pour toute cette suite. Nécessaire depuis ce lot : la fenêtre
  // cible (`targetWindowUTC`, 09:00-18:00 dans LE FUSEAU DE LA CIBLE, jour ouvré
  // compris) et les sessions (`planDailySessions`, aléa SEEDÉ par userId+date) sont
  // des bornes ABSOLUES, pas relatives à "maintenant" comme le reste de la garde —
  // les faire dépendre de l'horloge réelle du runner rendrait la suite flaky selon
  // l'heure/le jour d'exécution. Valeur calculée hors-ligne (voir describe "fenêtre
  // cible & sessions" plus bas) : le 2026-06-10 (mercredi) est un jour ouvré tant côté
  // FR que côté workDays par défaut ; 07:26:27.866Z tombe DANS la fenêtre FR
  // (07:00-16:00Z ce jour-là, France en heure d'été) ET dans la PREMIÈRE session
  // réelle produite par `planDailySessions` pour userId "u1" à cette date avec un seul
  // pays en attente (FR) — session [07:24:27.866Z, 07:39:30.747Z).
  const LINKEDIN_TEST_NOW = new Date("2026-06-10T09:26:27.866Z");

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(LINKEDIN_TEST_NOW);
    process.env.PROSPECTION_SENDING_ENABLED = "true";
    process.env.SENDGRID_API_KEY = "test-sendgrid-key";
    // Réception des réponses en ligne par défaut (I2) : les tests hors ligne l'enlèvent.
    process.env.UNIPILE_WEBHOOK_SECRET = "webhook-secret-test";
    process.env.APP_URL = "https://naya.test";

    fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});

    (linkedinConfigured as any).mockReturnValue(false);

    (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
    (storage.getSequenceSteps as any).mockResolvedValue([baseStep()]);
    (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
    (storage.getLeads as any).mockResolvedValue([baseLead()]);
    (storage.getLead as any).mockResolvedValue(baseLead());
    (storage.marquerPremierContact as any).mockResolvedValue(undefined);
    (storage.updateLead as any).mockResolvedValue(undefined);
    (storage.getBrandDna as any).mockResolvedValue({});
    (storage.getUser as any).mockResolvedValue({ firstName: "Jeanne" });
    (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne test" });
    (storage.updateLeadSequenceState as any).mockResolvedValue(null);
    (storage.createOutreachMessage as any).mockResolvedValue({});
    (storage.countOutreachSentSince as any).mockResolvedValue(0);
    (storage.getLastOutreachSentAt as any).mockResolvedValue(null);
    (storage.getLinkedInAttemptTimestampsSince as any).mockResolvedValue([]);
    (storage.updateUserPreferences as any).mockResolvedValue(undefined);
    (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "Corps du message" });
    (storage.claimStepSend as any).mockResolvedValue(true);
    (storage.markStepSendSent as any).mockResolvedValue(undefined);
    (storage.releaseStepSend as any).mockResolvedValue(undefined);
    (storage.getLeadSequenceState as any).mockResolvedValue({ leadId: 1, status: "active" });
    (storage.getReservedStepOrders as any).mockResolvedValue([]);
    (storage.getStepSendsForLead as any).mockResolvedValue([]);
    (storage.setLeadUnreachable as any).mockResolvedValue(undefined);
    (storage.setLeadSequenceGuard as any).mockResolvedValue(undefined);
    (storage.memePersonneARepondu as any).mockResolvedValue(false);
    (storage.estProspectBloque as any).mockResolvedValue(false);
  });

  afterEach(() => {
    for (const [k, v] of Object.entries(ORIGINAL_RECEPTION)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
    if (ORIGINAL_ENABLED === undefined) delete process.env.PROSPECTION_SENDING_ENABLED;
    else process.env.PROSPECTION_SENDING_ENABLED = ORIGINAL_ENABLED;
    if (ORIGINAL_SENDGRID_KEY === undefined) delete process.env.SENDGRID_API_KEY;
    else process.env.SENDGRID_API_KEY = ORIGINAL_SENDGRID_KEY;
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("dry-run : kill-switch désactivé → aucune écriture, aucun envoi", async () => {
    delete process.env.PROSPECTION_SENDING_ENABLED;
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);

    await runProspectionSender();

    expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendLinkedInStep).not.toHaveBeenCalled();
  });

  it("stop rule — replied : passe en stopped_replied, aucun envoi", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    (storage.getLeadSignals as any).mockResolvedValue(baseSignals({ replied: true }));

    await runProspectionSender();

    expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "stopped_replied", nextRunAt: null });
    expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendLinkedInStep).not.toHaveBeenCalled();
  });

  it("stop rule — bounced : passe en bounced, aucun envoi", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    (storage.getLeadSignals as any).mockResolvedValue(baseSignals({ bounced: true }));

    await runProspectionSender();

    expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "bounced", nextRunAt: null });
    expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendLinkedInStep).not.toHaveBeenCalled();
  });

  it("envoi email : condition vraie + corps généré → fetch appelé, message enregistré, currentStep avancé", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);

    await runProspectionSender();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.sendgrid.com/v3/mail/send");
    const payload = JSON.parse(init.body);
    expect(payload.personalizations[0].to[0].email).toBe("lead@example.com");
    expect(payload.content[0].value).toContain("Corps du message");

    expect(storage.createOutreachMessage).toHaveBeenCalledTimes(1);
    expect(storage.createOutreachMessage).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "u1", leadId: 1, platform: "email", subject: "Objet" }),
    );
    // Ce qui marche : l'accroche est notée sur la ligne d'envoi.
    expect((storage.createOutreachMessage as any).mock.calls[0][0].accroche).toEqual(expect.objectContaining({ role: "invitation" }));
    expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, expect.objectContaining({ currentStep: 1 }));
    expect(sendLinkedInStep).not.toHaveBeenCalled();
  });

  it("skip : condition if_opened fausse → étape sautée sans envoi, currentStep avancé", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ condition: "if_opened" })]);
    (storage.getLeadSignals as any).mockResolvedValue(baseSignals({ opened: false }));

    await runProspectionSender();

    expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { currentStep: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    expect(generateStepMessage).not.toHaveBeenCalled();
  });

  it("corps vide : generateStepMessage lève → le lead n'est PAS avancé, aucun envoi", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    (generateStepMessage as any).mockRejectedValue(
      new Error("generateStepMessage: corps vide pour lead 1, étape 100 (réponse IA non parsable) — non mis en cache"),
    );

    await runProspectionSender();

    expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendLinkedInStep).not.toHaveBeenCalled();
  });

  it("message trop proche (tropProche) : AUCUN envoi, étape non avancée, recul de nextRunAt, log sans contenu", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "Texte secret du prospect", tropProche: true });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await runProspectionSender();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendLinkedInStep).not.toHaveBeenCalled();
    expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    expect(storage.claimStepSend).not.toHaveBeenCalled();
    for (const call of (storage.updateLeadSequenceState as any).mock.calls) {
      expect(call[1]).not.toHaveProperty("currentStep");
      expect(call[1]).toHaveProperty("nextRunAt");
    }
    expect(storage.updateLeadSequenceState).toHaveBeenCalledTimes(1);
    const logs = warn.mock.calls.map((c) => String(c[0]));
    const ligne = logs.find((l) => l.includes("[prospection] message trop proche"));
    expect(ligne).toBeDefined();
    expect(ligne).toContain("lead 1");
    expect(ligne).toContain("étape 100");
    expect(logs.join("\n")).not.toContain("Texte secret du prospect");
  });

  it("message « à revoir » : AUCUN envoi, aucune réservation, étape non avancée, nouvel essai plus tard", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "Texte fautif", aRevoir: true, defauts: [{ code: "tic", raison: "x" }] });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await runProspectionSender();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendLinkedInStep).not.toHaveBeenCalled();
    expect(storage.claimStepSend).not.toHaveBeenCalled();
    for (const call of (storage.updateLeadSequenceState as any).mock.calls) {
      expect(call[1]).not.toHaveProperty("currentStep");
    }
    expect((storage.updateLeadSequenceState as any).mock.calls.some((c: any[]) => c[1].nextRunAt instanceof Date)).toBe(true);
    expect(warn.mock.calls.map((c) => String(c[0])).join("\n")).toContain("à revoir");
    expect(warn.mock.calls.map((c) => String(c[0])).join("\n")).not.toContain("Texte fautif");
  });

  it("étape email sans adresse connue : étape sautée, la séquence continue (pas d'échec)", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    (storage.getLeads as any).mockResolvedValue([baseLead({ email: null })]);
    (storage.getSequenceSteps as any).mockResolvedValue([baseStep(), baseStep({ id: 101, stepOrder: 2, delayDays: 4 })]);
    await runProspectionSender();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(generateStepMessage).not.toHaveBeenCalled();
    const calls = (storage.updateLeadSequenceState as any).mock.calls.map((c: any[]) => c[1]);
    expect(calls.some((u: any) => u.status === "failed")).toBe(false);
    expect(calls.some((u: any) => u.currentStep === 1)).toBe(true);
  });

  it("brief incomplet : AUCUN envoi, étape non avancée, nouvel essai plus tard", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    const { BriefIncompletError } = await import("./sequence-message");
    (generateStepMessage as any).mockRejectedValue(new (BriefIncompletError as any)("brief_incomplet"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await runProspectionSender();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storage.claimStepSend).not.toHaveBeenCalled();
    const calls = (storage.updateLeadSequenceState as any).mock.calls;
    expect(calls.every((c: any[]) => !("currentStep" in c[1]))).toBe(true);
    expect(calls.some((c: any[]) => c[1].nextRunAt instanceof Date)).toBe(true);
  });

  it("trop proche : incrémente le compteur de blocages consécutifs du prospect", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    (storage.getLeads as any).mockResolvedValue([baseLead({ enrichedProfile: { nayaSequence: { tropProcheConsecutifs: 1, stepId: 100, attention: null } } })]);
    (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "x", tropProche: true });
    vi.spyOn(console, "warn").mockImplementation(() => {});

    await runProspectionSender();

    expect(storage.setLeadSequenceGuard).toHaveBeenCalledWith(1, { tropProcheConsecutifs: 2, stepId: 100, attention: null });
    expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { nextRunAt: expect.any(Date) });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("trop proche au 3e blocage consécutif : séquence en pause, raison visible, plus de nouvel essai", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    (storage.getLeads as any).mockResolvedValue([baseLead({ enrichedProfile: { nayaSequence: { tropProcheConsecutifs: 2, stepId: 100, attention: null } } })]);
    (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "x", tropProche: true });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await runProspectionSender();

    expect(storage.setLeadSequenceGuard).toHaveBeenCalledWith(1, {
      tropProcheConsecutifs: 3, stepId: 100,
      attention: "Naya n'arrive pas à écrire un message assez différent du précédent — à rédiger à la main.",
    });
    expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "paused", nextRunAt: null });
    expect(storage.updateLeadSequenceState).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn.mock.calls.map((c) => String(c[0])).join("\n")).toContain("séquence mise en pause");
  });

  it("envoi réussi : remet à zéro la garde « trop proche » du prospect", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    (storage.getLeads as any).mockResolvedValue([baseLead({ enrichedProfile: { nayaSequence: { tropProcheConsecutifs: 2, stepId: 100, attention: null } } })]);

    await runProspectionSender();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(storage.setLeadSequenceGuard).toHaveBeenCalledWith(1, null);
  });

  it("envoi réussi sans garde existante : aucune écriture de garde", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);

    await runProspectionSender();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(storage.setLeadSequenceGuard).not.toHaveBeenCalled();
  });

  it("transmet toute la séquence à generateStepMessage (rôle LinkedIn + textes antérieurs)", async () => {
    (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);

    await runProspectionSender();

    const opts = (generateStepMessage as any).mock.calls[0][1];
    expect(opts.steps).toEqual([expect.objectContaining({ id: 100, channel: expect.any(String), condition: expect.any(String) })]);
    expect(opts.step).toEqual(expect.objectContaining({ id: 100 }));
  });

  describe("rythme des emails (plafond email seul, écart entre deux emails)", () => {
    it("le plafond du jour ne compte que les emails", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);

      await runProspectionSender();

      expect(storage.countOutreachSentSince).toHaveBeenCalledWith("u1", expect.any(Date), "email");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("plusieurs emails dus au même passage : un seul part", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([
        baseState({ id: 1, leadId: 1 }), baseState({ id: 2, leadId: 2 }), baseState({ id: 3, leadId: 3 }),
      ]);
      (storage.getLeads as any).mockResolvedValue([
        baseLead({ id: 1, email: "a@example.com" }), baseLead({ id: 2, email: "b@example.com" }), baseLead({ id: 3, email: "c@example.com" }),
      ]);

      await runProspectionSender();

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("dernier email parti il y a 2 minutes : rien ne part, aucune génération IA", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLastOutreachSentAt as any).mockResolvedValue(new Date(Date.now() - 2 * 60_000));

      await runProspectionSender();

      expect(fetchMock).not.toHaveBeenCalled();
      expect(generateStepMessage).not.toHaveBeenCalled();
    });

    it("dernier email parti il y a 9 minutes : l'email part", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLastOutreachSentAt as any).mockResolvedValue(new Date(Date.now() - 9 * 60_000));

      await runProspectionSender();

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("lecture du dernier envoi ratée : refus par prudence", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLastOutreachSentAt as any).mockRejectedValue(new Error("DB down"));

      await runProspectionSender();

      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("garde d'idempotence", () => {
    it("étape déjà réservée : n'envoie RIEN mais fait avancer la séquence", async () => {
      (storage.claimStepSend as any).mockResolvedValue(false);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep(), baseStep({ id: 101, stepOrder: 2, delayDays: 3 })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (generateStepMessage as any).mockResolvedValue({ subject: "Sujet", body: "Corps" });

      await runProspectionSender();

      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      // La séquence avance quand même, avec lastStepSentAt renseigné pour que
      // l'étape suivante respecte son délai au lieu de partir dans la foulée.
      const advance = (storage.updateLeadSequenceState as any).mock.calls.at(-1);
      expect(advance[1]).toMatchObject({ currentStep: 1 });
      expect(advance[1].lastStepSentAt).toBeInstanceOf(Date);
    });

    it("échec franc de SendGrid : libère la réservation et n'avance pas", async () => {
      fetchMock.mockResolvedValue({ ok: false });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep()]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (generateStepMessage as any).mockResolvedValue({ subject: "Sujet", body: "Corps" });

      await runProspectionSender();

      expect(storage.releaseStepSend).toHaveBeenCalledTimes(1);
      expect(storage.markStepSendSent).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("envoi réussi : réserve AVANT d'appeler SendGrid puis marque la réservation", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep()]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (generateStepMessage as any).mockResolvedValue({ subject: "Sujet", body: "Corps" });

      await runProspectionSender();

      expect(storage.claimStepSend).toHaveBeenCalledWith({
        leadId: 1, campaignId: 10, stepOrder: 1, userId: "u1", channel: "email",
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(storage.markStepSendSent).toHaveBeenCalledWith(expect.objectContaining({ stepOrder: 1 }), "sent");
      // Ordre réel des appels, pas seulement leur présence : la réservation doit
      // précéder l'appel réseau à SendGrid (sinon deux ticks concurrents pourraient
      // tous les deux appeler SendGrid avant que l'un des deux ne réserve).
      expect((storage.claimStepSend as any).mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0]);
    });

    it("kill-switch désactivé : aucune réservation n'est prise", async () => {
      process.env.PROSPECTION_SENDING_ENABLED = "false";
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);

      await runProspectionSender();

      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("échec d'écriture du journal après envoi réussi (createOutreachMessage rejette) : réservation marquée sent, la séquence avance quand même", async () => {
      // Le message EST parti (fetch a répondu ok). Seule l'écriture dans
      // outreach_messages échoue : ce n'est plus un cas « dans le doute » — on SAIT
      // que l'envoi a eu lieu, donc on marque la réservation `sent` et on avance la
      // séquence ; seule la ligne de journal manque (loggée en erreur).
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep()]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (generateStepMessage as any).mockResolvedValue({ subject: "Sujet", body: "Corps" });
      (storage.createOutreachMessage as any).mockRejectedValue(new Error("DB down"));

      await expect(runProspectionSender()).resolves.toBeUndefined();

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(storage.releaseStepSend).not.toHaveBeenCalled();
      expect(storage.markStepSendSent).toHaveBeenCalledWith(expect.objectContaining({ stepOrder: 1 }), "sent");
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, expect.objectContaining({ currentStep: 1 }));
    });

    it("exception du fournisseur (fetch rejette) : la réservation N'EST PAS libérée, la séquence n'avance pas", async () => {
      // C'est désormais ce test qui porte l'invariant « dans le doute, ne jamais
      // renvoyer » : ici l'issue de l'envoi est réellement inconnue (le fournisseur
      // n'a pas répondu), donc la réservation doit rester `claimed` et rien ne doit
      // avancer. `runProspectionSender` a un try/catch PAR PROSPECT qui avale
      // l'exception et passe au suivant : elle ne rejette donc pas.
      fetchMock.mockRejectedValue(new Error("network down"));
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep()]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (generateStepMessage as any).mockResolvedValue({ subject: "Sujet", body: "Corps" });

      await expect(runProspectionSender()).resolves.toBeUndefined();

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(storage.releaseStepSend).not.toHaveBeenCalled();
      expect(storage.markStepSendSent).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("plafond quotidien (DAILY_CAP) : une étape sautée (déjà réservée) ne consomme pas le plafond", async () => {
      // DAILY_CAP = Number(process.env.PROSPECTION_DAILY_CAP) || 80 est lu UNE SEULE FOIS,
      // au chargement du module. Pour le fixer à 1 sans toucher au code de production, on
      // réinitialise le registre de modules puis on stubbe la variable d'env AVANT de
      // réimporter dynamiquement le worker. Les dépendances mockées (storage,
      // generateStepMessage) doivent elles aussi être réimportées ici : après
      // `vi.resetModules()`, les factories de `vi.mock` ci-dessus sont ré-exécutées et
      // produisent de NOUVELLES instances de mocks, distinctes de `storage`/`generateStepMessage`
      // importés en haut du fichier — c'est cette instance fraîche que le worker relu
      // utilise en interne, donc c'est elle qu'il faut configurer et interroger.
      vi.resetModules();
      vi.stubEnv("PROSPECTION_DAILY_CAP", "1");
      try {
        const { storage: freshStorage } = await import("../storage");
        const { generateStepMessage: freshGenerateStepMessage } = await import("./sequence-message");
        const { runProspectionSender: freshRunProspectionSender } = await import("./prospection-sender");

        const state1 = baseState({ id: 1, leadId: 1 });
        const state2 = baseState({ id: 2, leadId: 2 });

        (freshStorage.getDueEnrollments as any).mockResolvedValue([state1, state2]);
        (freshStorage.getUserPreferences as any).mockResolvedValue(openPrefs());
        (freshStorage.getSequenceSteps as any).mockResolvedValue([baseStep()]);
        (freshStorage.getLeadSignals as any).mockResolvedValue(baseSignals());
        (freshStorage.getLeads as any).mockResolvedValue([
          baseLead({ id: 1, email: "lead1@example.com" }),
          baseLead({ id: 2, email: "lead2@example.com" }),
        ]);
        (freshStorage.getBrandDna as any).mockResolvedValue(null);
        (freshStorage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
        (freshStorage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
        (freshStorage.countOutreachSentSince as any).mockResolvedValue(0);
        (freshStorage.getLastOutreachSentAt as any).mockResolvedValue(null);
        (freshStorage.updateLeadSequenceState as any).mockResolvedValue(null);
        (freshStorage.createOutreachMessage as any).mockResolvedValue({});
        (freshStorage.markStepSendSent as any).mockResolvedValue(undefined);
        (freshStorage.releaseStepSend as any).mockResolvedValue(undefined);
        (freshStorage.claimStepSend as any)
          .mockResolvedValueOnce(false) // prospect 1 : déjà réservée → sautée, ne doit PAS consommer le plafond
          .mockResolvedValueOnce(true); // prospect 2 : doit partir quand même malgré DAILY_CAP=1
        (freshGenerateStepMessage as any).mockResolvedValue({ subject: "Sujet", body: "Corps" });

        await freshRunProspectionSender();

        // Un seul prospect a réellement pu réserver (le second) ; s'il n'était pas parti,
        // ce serait la preuve que le premier (sauté) a quand même consommé le plafond de 1.
        expect(fetchMock).toHaveBeenCalledTimes(1);
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it("LinkedIn envoyé : réserve puis marque la réservation en sent", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(storage.claimStepSend).toHaveBeenCalledWith(expect.objectContaining({ channel: "linkedin", stepOrder: 1 }));
      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
      expect(storage.markStepSendSent).toHaveBeenCalledWith(expect.objectContaining({ stepOrder: 1 }), "sent");
    });

    it("LinkedIn envoyé : mémorise l'identifiant LinkedIn interne du prospect (rattachement des réponses)", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation", providerId: "ACo-x" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(storage.updateLead).toHaveBeenCalledWith(baseLead().id, "u1", { linkedinProviderId: "ACo-x" });
    });

    it("LinkedIn déjà réservé : ne rappelle pas Unipile", async () => {
      (storage.claimStepSend as any).mockResolvedValue(false);
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect((storage.updateLeadSequenceState as any).mock.calls.at(-1)[1]).toMatchObject({ currentStep: 1 });
    });

    it("brouillon LinkedIn (compte non connecté) : réserve et marque en draft", async () => {
      (linkedinConfigured as any).mockReturnValue(false);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(storage.claimStepSend).toHaveBeenCalledWith(expect.objectContaining({ channel: "linkedin", stepOrder: 1 }));
      expect(storage.createOutreachMessage).toHaveBeenCalledTimes(1);
      // Un brouillon n'est PAS un envoi réel : sentAt doit rester null (sinon un
      // brouillon enregistré à tort comme parti passerait ce test).
      expect(storage.createOutreachMessage).toHaveBeenCalledWith(expect.objectContaining({ sentAt: null }));
      expect(storage.markStepSendSent).toHaveBeenCalledWith(expect.objectContaining({ stepOrder: 1 }), "draft");
    });

    it("brouillon LinkedIn : la séquence ATTEND l'envoi manuel au lieu d'avancer", async () => {
      // Avant : la séquence avançait comme si le message était parti (currentStep+1,
      // lastStepSentAt = maintenant) et le délai suivant courait depuis un envoi fictif.
      (linkedinConfigured as any).mockReturnValue(false);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" }), baseStep({ id: 101, stepOrder: 2 })]);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      const ecritures = (storage.updateLeadSequenceState as any).mock.calls.map((c: any[]) => c[1]);
      expect(ecritures).toEqual([{ status: "awaiting_linkedin", nextRunAt: null }]);
      expect(ecritures.some((u: any) => "lastStepSentAt" in u || "currentStep" in u)).toBe(false);
    });

    it("réponse arrivée pendant la rédaction (email) : rien ne part, la séquence n'est pas ressuscitée", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLeadSequenceState as any).mockResolvedValue({ leadId: 1, status: "stopped_replied" });

      await runProspectionSender();

      expect(generateStepMessage).toHaveBeenCalledTimes(1);
      expect(storage.getLeadSequenceState).toHaveBeenCalledWith(1);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("réponse arrivée pendant la rédaction (LinkedIn) : ni brouillon ni awaiting_linkedin", async () => {
      (linkedinConfigured as any).mockReturnValue(false);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      (storage.getLeadSequenceState as any).mockResolvedValue({ leadId: 1, status: "stopped_replied" });

      await runProspectionSender();

      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("email parti : le suivi du prospect passe au premier contact", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      await runProspectionSender();
      expect(storage.createOutreachMessage).toHaveBeenCalled();
      expect(storage.marquerPremierContact).toHaveBeenCalledWith(1, "u1");
    });

    it("LinkedIn parti : le suivi du prospect passe au premier contact", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, providerId: "p1" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      await runProspectionSender();
      expect(sendLinkedInStep).toHaveBeenCalled();
      expect(storage.marquerPremierContact).toHaveBeenCalledWith(1, "u1");
    });

    it("brouillon LinkedIn : rien n'est parti, le suivi ne bouge pas", async () => {
      (linkedinConfigured as any).mockReturnValue(false);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      await runProspectionSender();
      expect(storage.createOutreachMessage).toHaveBeenCalledWith(expect.objectContaining({ sentAt: null }));
      expect(storage.marquerPremierContact).not.toHaveBeenCalled();
    });

    it("échec d'envoi : le suivi ne bouge pas", async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 500, text: async () => "boom" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      vi.spyOn(console, "error").mockImplementation(() => {});
      await runProspectionSender();
      expect(storage.marquerPremierContact).not.toHaveBeenCalled();
    });

    it("suivi non mis à jour : l'envoi reste acquis et la séquence avance", async () => {
      (storage.marquerPremierContact as any).mockRejectedValue(new Error("db"));
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      vi.spyOn(console, "error").mockImplementation(() => {});
      await runProspectionSender();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, expect.objectContaining({ currentStep: 1 }));
    });

    it("« Sans suite » : rien ne part, séquence en pause, raison visible", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLeads as any).mockResolvedValue([baseLead({ stage: "no_follow" })]);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(generateStepMessage).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "paused", nextRunAt: null });
      expect(storage.setLeadSequenceGuard).toHaveBeenCalledWith(1, expect.objectContaining({ attention: RAISON_SANS_SUITE }));
    });

    it("passé en « Sans suite » pendant la rédaction : rien ne part", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLead as any).mockResolvedValue(baseLead({ stage: "no_follow" }));
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
    });

    it("premier message réécrit depuis la validation : rien ne part, le texte neuf attend d'être relu", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "Texte neuf", redige: true });
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.updateLead).toHaveBeenCalledWith(1, "u1", { validatedAt: null, emailMessage: "Texte neuf" });
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "paused", nextRunAt: null });
      expect(storage.setLeadSequenceGuard).toHaveBeenCalledWith(1, expect.objectContaining({ attention: RAISON_VALIDATION_MANQUANTE }));
    });

    it("relance rédigée au dernier moment : elle part, le premier contact a déjà été validé", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState({ lastStepSentAt: new Date("2026-01-01T09:00:00Z") })]);
      (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "Relance", redige: true });
      await runProspectionSender();
      expect(storage.claimStepSend).toHaveBeenCalled();
    });

    describe("suivi des salons", () => {
      const annule = { nom: "Who's Next", statut: "annule", jours: ["2099-01-16"], debut: "2099-01-16", fin: "2099-01-18", changement: { genre: "annulation", le: "2026-01-01T00:00:00Z", anciens: ["2099-01-16"] } };
      afterEach(() => { vi.mocked(salonsDeRetenue).mockReset().mockResolvedValue([]); });

      it("elle n'y va plus : le message qui l'annonce ne part pas, et redemande sa validation", async () => {
        vi.mocked(salonsDeRetenue).mockResolvedValue([annule as any]);
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
        (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "Je serai à Who's Next samedi." });
        vi.spyOn(console, "warn").mockImplementation(() => {});
        await runProspectionSender();
        expect(fetchMock).not.toHaveBeenCalled();
        expect(storage.claimStepSend).not.toHaveBeenCalled();
        expect(storage.updateLead).toHaveBeenCalledWith(1, "u1", { validatedAt: null });
        expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "paused", nextRunAt: null });
        expect(storage.setLeadSequenceGuard).toHaveBeenCalledWith(1, expect.objectContaining({ attention: expect.stringContaining("Tu ne vas plus à Who's Next") }));
      });

      it("elle a lu la raison et validé à nouveau : sa décision l'emporte, le message part", async () => {
        vi.mocked(salonsDeRetenue).mockResolvedValue([annule as any]);
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
        (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "Je serai à Who's Next samedi." });
        const accord = "Tu ne vas plus à Who's Next et ce message l'annonce encore : rien n'est envoyé. Corrige-le, puis valide-le à nouveau.";
        const lead = baseLead({ enrichedProfile: { nayaSequence: { tropProcheConsecutifs: 0, stepId: 1, attention: null, accord } } });
        (storage.getLeads as any).mockResolvedValue([lead]);
        (storage.getLead as any).mockResolvedValue(lead);
        await runProspectionSender();
        expect(storage.claimStepSend).toHaveBeenCalled();
      });

      it("un message qui ne parle pas du salon part normalement", async () => {
        vi.mocked(salonsDeRetenue).mockResolvedValue([annule as any]);
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
        (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "Une idée pour ta marque." });
        await runProspectionSender();
        expect(storage.claimStepSend).toHaveBeenCalled();
      });

      it("salons illisibles : rien ne part, la séquence reste active et sera réessayée", async () => {
        vi.mocked(salonsDeRetenue).mockRejectedValue(new Error("base coupée"));
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
        (generateStepMessage as any).mockResolvedValue({ subject: "Objet", body: "Je serai à Who's Next samedi." });
        vi.spyOn(console, "error").mockImplementation(() => {});
        await runProspectionSender();
        expect(storage.claimStepSend).not.toHaveBeenCalled();
        expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
      });
    });

    it("validation retirée : rien ne se rédige ni ne part, séquence en pause, raison visible", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLeads as any).mockResolvedValue([baseLead({ validatedAt: null })]);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(generateStepMessage).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "paused", nextRunAt: null });
      expect(storage.setLeadSequenceGuard).toHaveBeenCalledWith(1, expect.objectContaining({ attention: RAISON_VALIDATION_MANQUANTE, stepId: 100 }));
    });

    it("validation retirée pendant la rédaction (email) : rien ne part, séquence en pause", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLead as any).mockResolvedValue(baseLead({ validatedAt: null }));
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(storage.getLead).toHaveBeenCalledWith(1, "u1");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "paused", nextRunAt: null });
      expect(storage.setLeadSequenceGuard).toHaveBeenCalledWith(1, expect.objectContaining({ attention: RAISON_VALIDATION_MANQUANTE }));
    });

    it("validation retirée pendant la rédaction (LinkedIn) : ni envoi Unipile ni brouillon", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getLead as any).mockResolvedValue(baseLead({ linkedinUrl: "https://linkedin.com/in/x", validatedAt: null }));
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "paused", nextRunAt: null });
    });

    it("validation illisible juste avant l'envoi : rien ne part, aucun changement d'état (réessai)", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLead as any).mockRejectedValue(new Error("db"));
      await runProspectionSender();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("M3 : la même personne a répondu via une autre fiche (email) : rien ne part, séquence en pause, raison visible", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.memePersonneARepondu as any).mockResolvedValue(true);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(storage.memePersonneARepondu).toHaveBeenCalledWith(1, "u1");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "paused", nextRunAt: null });
      expect(storage.setLeadSequenceGuard).toHaveBeenCalledWith(1, expect.objectContaining({ attention: RAISON_DOUBLON_A_REPONDU, stepId: 100 }));
    });

    it("M3 : doublon ayant répondu, étape LinkedIn automatique : aucun appel Unipile ni brouillon", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      (storage.memePersonneARepondu as any).mockResolvedValue(true);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "paused", nextRunAt: null });
    });

    it("désinscrite via une autre fiche, étape LinkedIn : rien ne part, séquence arrêtée", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      (storage.isLeadUnsubscribed as any).mockResolvedValue(true);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      (storage.isLeadUnsubscribed as any).mockResolvedValue(false);
      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "unsubscribed", nextRunAt: null });
    });

    it("M3 : lecture des doublons en échec → rien ne part, aucun changement d'état (réessai)", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.memePersonneARepondu as any).mockRejectedValue(new Error("db"));
      await runProspectionSender();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("I2 : réception des réponses hors ligne, étape LinkedIn : ni vérification ni envoi Unipile, brouillon manuel", async () => {
      delete process.env.UNIPILE_WEBHOOK_SECRET;
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x", relationVerifieeAt: null })]);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      await runProspectionSender();
      expect(checkConnection).not.toHaveBeenCalled();
      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).toHaveBeenCalledWith(expect.objectContaining({ platform: "linkedin", sentAt: null }));
      expect(storage.markStepSendSent).toHaveBeenCalledWith(expect.objectContaining({ stepOrder: 1 }), "draft");
    });

    it("suppression : prospect supprimé pendant la rédaction (état disparu) → rien ne part, aucune écriture", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLeadSequenceState as any).mockResolvedValue(undefined);
      await runProspectionSender();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("suppression : la fiche n'existe plus au moment du passage → rien n'est rédigé ni envoyé, pas de plantage", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLeads as any).mockResolvedValue([]);
      await expect(runProspectionSender()).resolves.toBeUndefined();
      expect(generateStepMessage).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    });

    it("suppression : la réservation échoue sur clé étrangère (lead supprimé à l'instant) → rien ne part, passage silencieux", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.claimStepSend as any).mockRejectedValue(Object.assign(new Error("violates foreign key"), { code: "23503", constraint: "outreach_step_sends_lead_id_fkey" }));
      await expect(runProspectionSender()).resolves.toBeUndefined();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(console.error).not.toHaveBeenCalledWith(expect.stringContaining("lead 1:"), expect.anything());
    });

    it("clé étrangère qui ne porte PAS sur le prospect (campagne supprimée…) : erreur journalisée, pas masquée", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.claimStepSend as any).mockRejectedValue(Object.assign(new Error("violates foreign key"), { code: "23503", constraint: "outreach_step_sends_campaign_id_fkey" }));
      await runProspectionSender();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining("lead 1:"), "violates foreign key");
    });

    it("SendGrid : l'utilisatrice part dans custom_args (désinscription tardive après suppression)", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      await runProspectionSender();
      const appelSendgrid = fetchMock.mock.calls.find((c: any[]) => String(c[0]).includes("sendgrid"));
      expect(appelSendgrid).toBeTruthy();
      expect(JSON.parse(appelSendgrid![1].body).custom_args).toEqual({ leadId: "1", userId: "u1" });
    });

    it("ne plus contacter : personne bloquée (désinscrite puis supprimée, réimportée) → rien ne part, séquence arrêtée", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.estProspectBloque as any).mockResolvedValue(true);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(storage.estProspectBloque).toHaveBeenCalledWith("u1", expect.objectContaining({ id: 1 }));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "unsubscribed", nextRunAt: null });
    });

    it("ne plus contacter : étape LinkedIn bloquée aussi (tous canaux)", async () => {
      (linkedinConfigured as any).mockReturnValue(false);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      (storage.estProspectBloque as any).mockResolvedValue(true);
      vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
    });

    it("ne plus contacter : liste illisible → rien ne part (prudence)", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.estProspectBloque as any).mockRejectedValue(new Error("db"));
      await runProspectionSender();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
    });

    it("état illisible juste avant l'envoi : rien ne part (prudence)", async () => {
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getLeadSequenceState as any).mockRejectedValue(new Error("db"));
      await runProspectionSender();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    });

    it("brouillon LinkedIn : createOutreachMessage rejette → réservation libérée, la séquence n'avance pas", async () => {
      // Rien n'est parti ici (c'est un brouillon) : contrairement au chemin d'envoi
      // réel, rejouer est totalement inoffensif. Une exception à la création du
      // brouillon doit donc libérer la réservation pour que l'étape soit retentée
      // au prochain tick, plutôt que de perdre le brouillon en silence.
      (linkedinConfigured as any).mockReturnValue(false);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      (storage.createOutreachMessage as any).mockRejectedValue(new Error("DB down"));

      await runProspectionSender();

      expect(storage.releaseStepSend).toHaveBeenCalledTimes(1);
      expect(storage.markStepSendSent).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("brouillon LinkedIn déjà réservé : ne recrée PAS de brouillon, la séquence avance quand même", async () => {
      // Symétrique du test « étape déjà réservée » côté email/LinkedIn-envoi-réel :
      // preuve par mutation qu'on peut aujourd'hui réécrire le chemin brouillon pour
      // qu'il crée le brouillon puis marque `draft` SANS consulter le résultat du
      // claim — ce qui recréerait un brouillon identique à chaque tick du worker.
      (linkedinConfigured as any).mockReturnValue(false);
      (storage.claimStepSend as any).mockResolvedValue(false);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.markStepSendSent).not.toHaveBeenCalled();
      const advance = (storage.updateLeadSequenceState as any).mock.calls.at(-1);
      expect(advance[1]).toMatchObject({ currentStep: 1 });
    });

    it("plafond hebdomadaire LinkedIn (garde de risque) : une étape sautée (déjà réservée) ne consomme pas le plafond", async () => {
      // Même invariant que le test DAILY_CAP email, porté sur la garde de risque
      // LinkedIn : compte mature (cap quotidien 15), 79 envois DÉJÀ dans la fenêtre
      // glissante de 7 jours mais hors des dernières 24h (donc le plafond quotidien
      // n'est PAS en cause ici) — il ne reste qu'UNE place sous le plafond
      // hebdomadaire de 80. Le prospect 1 est sauté (déjà réservé) : s'il consommait
      // quand même cette place, le prospect 2 serait refusé par la garde.
      const HOUR = 60 * 60 * 1000;
      const seventyNineOldSends = Array.from({ length: 79 }, (_, i) => new Date(Date.now() - 72 * HOUR - i * HOUR));
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getLinkedInAttemptTimestampsSince as any).mockResolvedValue(seventyNineOldSends);

      const state1 = baseState({ id: 1, leadId: 1 });
      const state2 = baseState({ id: 2, leadId: 2 });
      (storage.getDueEnrollments as any).mockResolvedValue([state1, state2]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        baseLead({ id: 1, linkedinUrl: "https://linkedin.com/in/lead1" }),
        baseLead({ id: 2, linkedinUrl: "https://linkedin.com/in/lead2" }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (storage.claimStepSend as any)
        .mockResolvedValueOnce(false) // prospect 1 : déjà réservée → sautée, ne doit PAS consommer le plafond
        .mockResolvedValueOnce(true); // prospect 2 : doit partir quand même
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      // Un seul prospect a réellement pu réserver (le second) ; s'il n'était pas
      // parti, ce serait la preuve que le premier (sauté) a quand même consommé
      // la dernière place sous le plafond hebdomadaire.
      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
    });

    it("plafond hebdomadaire LinkedIn atteint (80/80) → refusé par la garde, aucun appel Unipile, aucune réservation", async () => {
      const HOUR = 60 * 60 * 1000;
      const eightySends = Array.from({ length: 80 }, (_, i) => new Date(Date.now() - 72 * HOUR - i * HOUR));
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getLinkedInAttemptTimestampsSince as any).mockResolvedValue(eightySends);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("compte LinkedIn en restriction persistée → aucune retentative automatique, aucun appel Unipile, nextRunAt repoussé (pas relu à chaque minute)", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(
        openPrefs({
          linkedinUnipileAccountId: "acc1",
          linkedinRestrictedAt: new Date(Date.now() - 86400000),
          linkedinRestrictedReason: "chat_401/invite_403 Forbidden",
        }),
      );
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      // Revue post-commit f17af17, mineur : contrairement aux autres refus, `nextRunAt`
      // n'est plus laissé inchangé sur une restriction — sinon ce lead (et jusqu'à 99
      // autres du même compte) seraient relus en base à CHAQUE tick, pour toujours, en
      // attendant une reprise manuelle. Seul `nextRunAt` bouge (pas currentStep/status).
      expect(storage.updateLeadSequenceState).toHaveBeenCalledTimes(1);
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { nextRunAt: expect.any(Date) });
      const pushedNextRunAt = (storage.updateLeadSequenceState as any).mock.calls[0][1].nextRunAt as Date;
      expect(pushedNextRunAt.getTime()).toBeGreaterThan(Date.now() + 30 * 60_000); // repoussé d'au moins 30 min
    });

    it("signal de restriction Unipile (401/403) à l'envoi → persiste la restriction pour cet utilisateur", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: false, action: "none", error: "chat_401/invite_403 Forbidden" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(storage.updateUserPreferences).toHaveBeenCalledWith(
        "u1",
        expect.objectContaining({ linkedinRestrictedAt: expect.any(Date), linkedinRestrictedReason: "chat_401/invite_403 Forbidden" }),
      );
      // Comme tout échec franc : la réservation est libérée, la séquence n'avance PAS
      // (currentStep/status/lastStepSentAt inchangés). Mais elle EST appelée pour le
      // recul exponentiel du 1er échec de ce lead (nextLinkedInFailureState) — la
      // distinction que ce test vérifiait avant la revue post-commit 261835e n'existe
      // plus : « ne pas avancer » et « ne jamais appeler updateLeadSequenceState »
      // n'étaient synonymes que tant que rien ne bornait les échecs (défaut Critique 2).
      expect(storage.releaseStepSend).toHaveBeenCalledTimes(1);
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, {
        linkedinConsecutiveFailures: 1,
        nextRunAt: expect.any(Date),
      });
    });

    describe("campagne d'un projet client (mode agence)", () => {
      const connexionClient = (overrides: Record<string, any> = {}) => ({
        senderEmail: "marc@client.fr", senderName: "Marc Dupont", sendgridApiKey: null,
        senderAddress: "2 av", senderCity: "Paris", senderCountry: "France",
        linkedinUnipileAccountId: "uni-client", linkedinAccountConnectedAt: new Date(Date.now() - 60 * 86400000),
        linkedinRestrictedAt: null, linkedinRestrictedReason: null,
        ...overrides,
      });
      const campagneClient = () => {
        (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, userId: "u1", name: "Campagne", projectId: 7 });
        (storage.getProject as any).mockImplementation(async (id: number, u: string) => (id === 7 && u === "u1" ? { id: 7, projectKind: "client" } : undefined));
      };

      it("e-mail : expéditeur, pied de mail et signature du client, jamais ceux de l'utilisatrice", async () => {
        campagneClient();
        (storage.getConnexionProjet as any).mockResolvedValue(connexionClient());
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);

        await runProspectionSender();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
        expect(payload.from.email).toBe("marc@client.fr");
        expect(payload.from.name).toBe("Marc Dupont");
        expect(JSON.stringify(payload)).toContain("2 av, Paris, France");
        expect((generateStepMessage as any).mock.calls[0][1].campaign.founderName).toBe("Marc Dupont");
        expect(storage.getConnexionProjet).toHaveBeenCalledWith("u1", 7);
      });

      it("client sans connexion : rien n'est rédigé ni envoyé, même si l'utilisatrice a une adresse", async () => {
        campagneClient();
        (storage.getConnexionProjet as any).mockResolvedValue(undefined);
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);

        await runProspectionSender();

        expect(fetchMock).not.toHaveBeenCalled();
        expect(generateStepMessage).not.toHaveBeenCalled();
        expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      });

      it("client avec adresse mais sans signature : rien ne part", async () => {
        campagneClient();
        (storage.getConnexionProjet as any).mockResolvedValue(connexionClient({ senderName: null }));
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);

        await runProspectionSender();

        expect(fetchMock).not.toHaveBeenCalled();
        expect(generateStepMessage).not.toHaveBeenCalled();
      });

      it("LinkedIn : compte, historique et journal du client", async () => {
        campagneClient();
        (storage.getConnexionProjet as any).mockResolvedValue(connexionClient());
        (linkedinConfigured as any).mockReturnValue(true);
        (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
        (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc-jeanne" }));
        (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
        (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
        (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

        await runProspectionSender();

        expect(sendLinkedInStep).toHaveBeenCalledWith(expect.objectContaining({ accountId: "uni-client" }));
        expect(storage.getLinkedInAttemptTimestampsSince).toHaveBeenCalledWith("u1", expect.any(Date), 7);
        expect(storage.recordLinkedInSendAttempt).toHaveBeenCalledWith("u1", 1, true, null, 7);
      });

      it("restriction LinkedIn d'un client : enregistrée chez le client, pas chez l'utilisatrice", async () => {
        campagneClient();
        (storage.getConnexionProjet as any).mockResolvedValue(connexionClient());
        (linkedinConfigured as any).mockReturnValue(true);
        (sendLinkedInStep as any).mockResolvedValue({ ok: false, action: "none", error: "chat_401/invite_403 Forbidden" });
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
        (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
        (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
        (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

        await runProspectionSender();

        expect(storage.upsertConnexionProjet).toHaveBeenCalledWith("u1", 7, expect.objectContaining({ linkedinRestrictedAt: expect.any(Date) }));
        expect(storage.updateUserPreferences).not.toHaveBeenCalled();
      });

      it("campagne sans projet : historique et journal LinkedIn de l'utilisatrice (périmètre null)", async () => {
        (linkedinConfigured as any).mockReturnValue(true);
        (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
        (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc-jeanne" }));
        (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
        (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
        (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

        await runProspectionSender();

        expect(sendLinkedInStep).toHaveBeenCalledWith(expect.objectContaining({ accountId: "acc-jeanne" }));
        expect(storage.getLinkedInAttemptTimestampsSince).toHaveBeenCalledWith("u1", expect.any(Date), null);
        expect(storage.getConnexionProjet).not.toHaveBeenCalled();
      });
    });

    it("échec LinkedIn transitoire (5xx, pas de signal de restriction) → ne persiste RIEN", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: false, action: "none", error: "chat_500/invite_502 Internal Server Error" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(storage.updateUserPreferences).not.toHaveBeenCalled();
    });

    it("échec LinkedIn (même transitoire) : la tentative est journalisée (ok:false) — C'EST elle qui borne les plafonds, pas le seul succès", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: false, action: "none", error: "profile_not_resolved" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(storage.recordLinkedInSendAttempt).toHaveBeenCalledWith("u1", 1, false, "profile_not_resolved", null);
    });

    it("un échec (même transitoire) alimente EN DIRECT l'historique du tick : le lead suivant du même user est refusé pour délai minimum non écoulé (mineur relevé en revue)", async () => {
      // Preuve indirecte mais fiable de `hist.push` sur la branche ÉCHEC : si l'échec du
      // premier lead ne poussait pas son horodatage dans le cache en mémoire, le second
      // lead (même user, même tick) ne verrait AUCUN envoi récent et serait autorisé.
      const logSpy = vi.spyOn(console, "log");
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: false, action: "none", error: "profile_not_resolved" });
      const state1 = baseState({ id: 1, leadId: 1 });
      const state2 = baseState({ id: 2, leadId: 2 });
      (storage.getDueEnrollments as any).mockResolvedValue([state1, state2]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        baseLead({ id: 1, linkedinUrl: "https://linkedin.com/in/lead1" }),
        baseLead({ id: 2, linkedinUrl: "https://linkedin.com/in/lead2" }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).toHaveBeenCalledTimes(1); // le second n'appelle jamais Unipile
      const logMessages = logSpy.mock.calls.map((c) => String(c[0]));
      expect(logMessages.some((m) => m.includes("min_delay_not_elapsed"))).toBe(true);
    });

    it("envoi LinkedIn réussi : remet à 0 le compteur d'échecs consécutifs de ce lead (mineur relevé en revue)", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState({ linkedinConsecutiveFailures: 3 } as any)]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ linkedinConsecutiveFailures: 0 }),
      );
    });

    it(`${LINKEDIN_MAX_CONSECUTIVE_FAILURES}e échec LinkedIn consécutif d'un lead → abandon de la séquence (status:"failed"), pas du compte (mineur relevé en revue)`, async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: false, action: "none", error: "profile_not_resolved" });
      (storage.getDueEnrollments as any).mockResolvedValue([
        baseState({ linkedinConsecutiveFailures: LINKEDIN_MAX_CONSECUTIVE_FAILURES - 1 } as any),
      ]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, {
        status: "failed",
        nextRunAt: null,
        linkedinConsecutiveFailures: LINKEDIN_MAX_CONSECUTIVE_FAILURES,
      });
    });

    it("un plafond quotidien déjà épuisé par des ÉCHECS passés (pas des succès) refuse le lead suivant — la revue post-commit 261835e (défaut Critique 2) exigeait que les TENTATIVES comptent, pas les seuls succès", async () => {
      // Compte flambant neuf (connecté à l'instant), palier de départ à 5/jour. 5
      // tentatives — dont le mock ne dit rien sur leur issue passée, exactement le
      // point : le plafond ne fait AUCUNE différence entre 5 succès et 5 échecs.
      const HOUR = 60 * 60 * 1000;
      const fiveAttemptsToday = Array.from({ length: 5 }, (_, i) => new Date(Date.now() - (i + 1) * HOUR));
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getLinkedInAttemptTimestampsSince as any).mockResolvedValue(fiveAttemptsToday);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(
        openPrefs({ linkedinUnipileAccountId: "acc1", linkedinAccountConnectedAt: new Date() }),
      );
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      // Refusé AVANT tout coût DB/IA : la génération de message n'a pas eu lieu.
      expect(generateStepMessage).not.toHaveBeenCalled();
    });

    it("deux leads du même user, le PREMIER déclenche une restriction → le SECOND est arrêté par restrictedThisTick, PAS par le délai minimum (défaut Critique 1 — preuve par mutation, voir rapport)", async () => {
      // `getUserPreferences` est mocké pour renvoyer TOUJOURS le même objet "non
      // restreint" (comme le ferait un vrai prefsCache qui n'a lu la base qu'une fois
      // au début du tick) : si le second lead n'était protégé QUE par une relecture de
      // `linkedinRestrictedAt`, ce test échouerait.
      //
      // PIÈGE DÉMONTRÉ PAR MUTATION EN REVUE (post-commit f17af17, Important) : le
      // premier échec pousse un horodatage "maintenant" dans le MÊME historique en
      // mémoire (`hist.push`) que lit le second lead ; `decideLinkedInAction` refuserait
      // donc le second lead pour `min_delay_not_elapsed` de toute façon, MÊME si
      // `restrictedThisTick` ne le bloquait pas — `toHaveBeenCalledTimes(1)` seul passe
      // pour la MAUVAISE raison. On distingue les deux mécanismes par le contenu du log :
      // `restrictedThisTick` produit une phrase précise ("restreint plus tôt dans ce
      // passage"), jamais émise par `decideLinkedInAction` (qui, lui, logue son `reason`,
      // ex. "min_delay_not_elapsed"). Un test qui ne vérifierait que le compte d'appels
      // resterait vert si `restrictedThisTick` était neutralisé — celui-ci non (vérifié
      // manuellement par mutation, voir task-linkedin-guard-report.md).
      const logSpy = vi.spyOn(console, "log");
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: false, action: "none", error: "chat_401/invite_403 Forbidden" });
      const state1 = baseState({ id: 1, leadId: 1 });
      const state2 = baseState({ id: 2, leadId: 2 });
      (storage.getDueEnrollments as any).mockResolvedValue([state1, state2]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        baseLead({ id: 1, linkedinUrl: "https://linkedin.com/in/lead1" }),
        baseLead({ id: 2, linkedinUrl: "https://linkedin.com/in/lead2" }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      // Unipile n'a été appelé qu'UNE fois (pour le premier lead qui déclenche la
      // restriction) — jusqu'à 99 appels supplémentaires étaient possibles avant ce
      // correctif (getDueEnrollments va jusqu'à 100 par passage).
      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
      expect(storage.updateUserPreferences).toHaveBeenCalledTimes(1);
      const logMessages = logSpy.mock.calls.map((c) => String(c[0]));
      expect(logMessages.some((m) => m.includes("restreint plus tôt dans ce passage"))).toBe(true);
      expect(logMessages.some((m) => m.includes("min_delay_not_elapsed"))).toBe(false);
    });

    it("historique des envois LinkedIn illisible (lecture échouée) → la garde refuse, aucun appel Unipile", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getLinkedInAttemptTimestampsSince as any).mockRejectedValue(new Error("DB down"));
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
    });

    it("échec d'écriture du journal après envoi Unipile réussi (DB down) : réservation marquée sent, la séquence avance quand même", async () => {
      // Pendant côté LinkedIn du test email équivalent : sendLinkedInStep réussit
      // (le message EST parti), puis storage.createOutreachMessage (DANS l'attempt de
      // sendOnce) rejette. On SAIT que l'envoi a eu lieu : on marque `sent` et on
      // avance, seule la ligne de journal manque.
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      (storage.createOutreachMessage as any).mockRejectedValue(new Error("DB down"));

      await expect(runProspectionSender()).resolves.toBeUndefined();

      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
      expect(storage.releaseStepSend).not.toHaveBeenCalled();
      expect(storage.markStepSendSent).toHaveBeenCalledWith(expect.objectContaining({ stepOrder: 1 }), "sent");
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, expect.objectContaining({ currentStep: 1 }));
    });

    it("exception du fournisseur LinkedIn (sendLinkedInStep rejette) : la réservation N'EST PAS libérée, la séquence n'avance pas", async () => {
      // Invariant « dans le doute, ne jamais renvoyer » côté LinkedIn : Unipile n'a
      // pas répondu, l'issue est inconnue, la réservation doit rester `claimed`.
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockRejectedValue(new Error("Unipile injoignable"));
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await expect(runProspectionSender()).resolves.toBeUndefined();

      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
      expect(storage.releaseStepSend).not.toHaveBeenCalled();
      expect(storage.markStepSendSent).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("exception LinkedIn : la tentative compte quand même dans le budget du compte", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs({ linkedinUnipileAccountId: "acc1" }));
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeads as any).mockResolvedValue([baseLead({ linkedinUrl: "https://linkedin.com/in/x" })]);
      (sendLinkedInStep as any).mockRejectedValue(new Error("ECONNRESET"));

      await runProspectionSender();

      expect(storage.recordLinkedInSendAttempt).toHaveBeenCalledWith("u1", 1, false, "issue_inconnue", null);
      expect(storage.releaseStepSend).not.toHaveBeenCalled();
    });

    it("rattrapage : les rangs déjà réservés (relance de campagne) sont dépassés sans envoi ni génération IA", async () => {
      // Séquence de 3 étapes, rangs 1 et 2 déjà réservés (campagne relancée,
      // currentStep remis à 0). delayDays:0 sur toutes les étapes pour que la
      // décision reste `send` et que le rattrapage soit exercé dans le même tick.
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([
        baseStep({ stepOrder: 1, delayDays: 0 }),
        baseStep({ id: 101, stepOrder: 2, delayDays: 0 }),
        baseStep({ id: 102, stepOrder: 3, delayDays: 0 }),
      ]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (storage.getReservedStepOrders as any).mockResolvedValue([1, 2]);
      (generateStepMessage as any).mockResolvedValue({ subject: "Sujet", body: "Corps" });

      await runProspectionSender();

      // Aucun message généré (donc aucun coût IA) pour les rangs 1 et 2 : un seul
      // appel, pour l'étape 3, envoyée directement dans le même tick.
      expect(generateStepMessage).toHaveBeenCalledTimes(1);
      // L'étape générée est bien la troisième de la séquence (id 102), pas
      // n'importe laquelle : le comptage d'appels seul ne suffit pas à le garantir.
      expect(generateStepMessage).toHaveBeenCalledWith(
        "u1",
        expect.objectContaining({ step: expect.objectContaining({ id: 102 }) }),
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(storage.claimStepSend).toHaveBeenCalledTimes(1);
      expect(storage.claimStepSend).toHaveBeenCalledWith(expect.objectContaining({ stepOrder: 3 }));
      // La lecture des rangs réservés doit avoir lieu UNE SEULE FOIS par prospect,
      // avant la boucle de décision — pas à chaque itération de rattrapage.
      expect(storage.getReservedStepOrders).toHaveBeenCalledTimes(1);
      const advance = (storage.updateLeadSequenceState as any).mock.calls.at(-1);
      expect(advance[1]).toMatchObject({ currentStep: 3 });
    });

    // 10 déc. 2026, « Connection terminated » : si la base tombe entre l'envoi et l'avancement de
    // la séquence, l'étape est rattrapée sans nouvel envoi, mais le délai de la suivante courait
    // depuis l'entrée en séquence : la relance partait dans la minute.
    it("rattrapage d'une étape partie juste avant une panne de base : la suivante attend son délai depuis CET envoi", async () => {
      const partiLe = new Date(LINKEDIN_TEST_NOW.getTime() - 60_000);
      (storage.getDueEnrollments as any).mockResolvedValue([
        baseState({ enrolledAt: new Date(LINKEDIN_TEST_NOW.getTime() - 10 * 86400000) }),
      ]);
      (storage.getSequenceSteps as any).mockResolvedValue([
        baseStep({ stepOrder: 1, delayDays: 0 }),
        baseStep({ id: 101, stepOrder: 2, delayDays: 4 }),
      ]);
      (storage.getReservedStepOrders as any).mockResolvedValue([1]);
      (storage.getStepSendsForLead as any).mockResolvedValue([
        { leadId: 1, campaignId: 99, stepOrder: 1, status: "sent", claimedAt: LINKEDIN_TEST_NOW, sentAt: LINKEDIN_TEST_NOW },
        { leadId: 1, campaignId: 10, stepOrder: 1, status: "claimed", claimedAt: partiLe, sentAt: null },
      ]);

      await runProspectionSender();

      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { currentStep: 1, lastStepSentAt: partiLe, delayAnchorAt: partiLe });
      expect(storage.updateLeadSequenceState).toHaveBeenLastCalledWith(1, { nextRunAt: new Date(partiLe.getTime() + 4 * 86400000) });
    });

    it("relance de campagne : le délai court depuis la reprise, pas depuis un envoi plus ancien", async () => {
      const reprise = new Date(LINKEDIN_TEST_NOW.getTime() - 1000);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState({ delayAnchorAt: reprise })]);
      (storage.getSequenceSteps as any).mockResolvedValue([
        baseStep({ stepOrder: 1, delayDays: 0 }),
        baseStep({ id: 101, stepOrder: 2, delayDays: 4 }),
      ]);
      (storage.getReservedStepOrders as any).mockResolvedValue([1]);
      const ancien = new Date(LINKEDIN_TEST_NOW.getTime() - 30 * 86400000);
      (storage.getStepSendsForLead as any).mockResolvedValue([
        { leadId: 1, campaignId: 10, stepOrder: 1, status: "sent", claimedAt: ancien, sentAt: ancien },
      ]);

      await runProspectionSender();

      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { currentStep: 1 });
      expect(storage.updateLeadSequenceState).toHaveBeenLastCalledWith(1, { nextRunAt: new Date(reprise.getTime() + 4 * 86400000) });
    });

    it("rattrapage total : tous les rangs déjà réservés → séquence terminée sans envoi ni génération IA", async () => {
      // Cas normal d'une relance de campagne déjà terminée : les 3 rangs sont déjà
      // réservés, il ne reste donc rien à envoyer ni à générer — la séquence doit
      // simplement se conclure en `completed`.
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([
        baseStep({ stepOrder: 1, delayDays: 0 }),
        baseStep({ id: 101, stepOrder: 2, delayDays: 0 }),
        baseStep({ id: 102, stepOrder: 3, delayDays: 0 }),
      ]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (storage.getReservedStepOrders as any).mockResolvedValue([1, 2, 3]);
      (generateStepMessage as any).mockResolvedValue({ subject: "Sujet", body: "Corps" });

      await runProspectionSender();

      expect(generateStepMessage).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(sendLinkedInStep).not.toHaveBeenCalled();
      const advance = (storage.updateLeadSequenceState as any).mock.calls.at(-1);
      expect(advance[1]).toMatchObject({ status: "completed", nextRunAt: null });
    });

    it("rattrapage : une lecture des rangs réservés qui échoue ne fait pas tomber le prospect", async () => {
      // getReservedStepOrders().catch(() => []) : le comportement reste celui
      // d'aujourd'hui — l'étape courante est traitée normalement, la réservation en
      // aval (claimStepSend) jouant son rôle de filet contre une éventuelle course.
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ delayDays: 0 })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([baseLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (storage.countOutreachSentSince as any).mockResolvedValue(0);
      (storage.getReservedStepOrders as any).mockRejectedValue(new Error("DB down"));
      (generateStepMessage as any).mockResolvedValue({ subject: "Sujet", body: "Corps" });

      await expect(runProspectionSender()).resolves.toBeUndefined();

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(storage.claimStepSend).toHaveBeenCalledWith(expect.objectContaining({ stepOrder: 1 }));
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, expect.objectContaining({ currentStep: 1 }));
    });
  });

  // ─── Fenêtre locale de la cible & sessions de prospection (ce lot) ───────────────
  //
  // Deux filtres NOUVEAUX, tous deux évalués AVANT `decideLinkedInAction` (jamais
  // assouplie) : (1) la cible doit être joignable MAINTENANT dans SON fuseau
  // (`isTargetReachableAt`), (2) on doit être dans une SESSION de prospection
  // (`isWithinAnySession`/`planDailySessions`). Chaque test isole un SEUL des deux
  // filtres — voir le commentaire sur `LINKEDIN_TEST_NOW` : cet instant est
  // reachable=true ET dans une session pour FR/u1/2026-06-10, donc "tout le reste"
  // passe déjà par défaut ; chaque test ne bouge qu'UNE variable (l'horloge, ou le
  // pays) pour ne faire échouer QUE le mécanisme visé — jamais un autre garde-fou en
  // amont (restriction, plafond, fenêtre de l'utilisatrice…).
  //
  // PREUVE PAR MUTATION (exigée par le brief : plusieurs tests de ce lot se sont
  // révélés creux). Procédure appliquée manuellement pour les deux tests marqués
  // "MUTATION" ci-dessous : commenter l'appel au filtre visé dans
  // `prospection-sender.ts`, relancer CE seul test, constater qu'il devient rouge,
  // restaurer. Résultat rapporté dans task-6-report.md.
  describe("fenêtre cible & sessions de prospection", () => {
    const linkedinPrefs = () => openPrefs({ linkedinUnipileAccountId: "acc1" });
    const linkedinStep = () => [baseStep({ channel: "linkedin" })];
    const linkedinLead = (overrides: Record<string, any> = {}) =>
      baseLead({ linkedinUrl: "https://linkedin.com/in/x", ...overrides });

    describe("public de la campagne (froid / relations)", () => {
      const linkedinPrefs_restreint = () => openPrefs({ linkedinUnipileAccountId: "acc1", linkedinRestrictedAt: new Date(Date.now() - 3600_000), linkedinRestrictedReason: "resolve_403" });
      const preparer = (campaign: any = { id: 10, name: "Campagne" }, leadOver: Record<string, any> = {}, prefs: any = linkedinPrefs()) => {
        (linkedinConfigured as any).mockReturnValue(true);
        (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
        (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
        (storage.getUserPreferences as any).mockResolvedValue(prefs);
        (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
        (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
        (storage.getLeads as any).mockResolvedValue([linkedinLead({ relationVerifieeAt: null, ...leadOver })]);
        (storage.getBrandDna as any).mockResolvedValue(null);
        (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
        (storage.getProspectionCampaign as any).mockResolvedValue(campaign);
        (storage.getLinkedInAttemptTimestampsSince as any).mockResolvedValue([]);
        (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
      };

      it("campagne froide, étape 0, prospect déjà en relation : aucun envoi, exclu, une tentative comptée", async () => {
        preparer();
        (checkConnection as any).mockResolvedValue({ ok: true, connected: true, error: null });
        await runProspectionSender();
        expect(checkConnection).toHaveBeenCalledWith("acc1", "https://linkedin.com/in/x");
        expect(storage.excludeLeadFromCampaign).toHaveBeenCalledWith(1, "deja_en_relation");
        expect(sendLinkedInStep).not.toHaveBeenCalled();
        expect(generateStepMessage).not.toHaveBeenCalled();
        expect(storage.recordLinkedInSendAttempt).toHaveBeenCalledTimes(1);
        expect(storage.recordLinkedInSendAttempt).toHaveBeenCalledWith("u1", 1, true, null, null);
      });

      it("campagne froide, prospect inconnu : vérifié (relationVerifieeAt posé), la séquence continue", async () => {
        preparer();
        (checkConnection as any).mockResolvedValue({ ok: true, connected: false, error: null });
        await runProspectionSender();
        expect(storage.markRelationVerifiee).toHaveBeenCalledWith(1, false, false);
        expect(storage.excludeLeadFromCampaign).not.toHaveBeenCalled();
      });

      it("campagne relations, prospect en relation : continue et note la connexion", async () => {
        preparer({ id: 10, name: "C", audience: "relations" });
        (checkConnection as any).mockResolvedValue({ ok: true, connected: true, error: null });
        await runProspectionSender();
        expect(storage.markRelationVerifiee).toHaveBeenCalledWith(1, true, true);
        expect(storage.excludeLeadFromCampaign).not.toHaveBeenCalled();
      });

      it("campagne relations, prospect pas en relation : exclu (pas_en_relation)", async () => {
        preparer({ id: 10, name: "C", audience: "relations" });
        (checkConnection as any).mockResolvedValue({ ok: true, connected: false, error: null });
        await runProspectionSender();
        expect(storage.excludeLeadFromCampaign).toHaveBeenCalledWith(1, "pas_en_relation");
        expect(sendLinkedInStep).not.toHaveBeenCalled();
      });

      it("relationVerifieeAt déjà posé : pas de nouvelle vérification", async () => {
        preparer(undefined, { relationVerifieeAt: new Date("2026-05-01T00:00:00Z") });
        await runProspectionSender();
        expect(checkConnection).not.toHaveBeenCalled();
      });

      it("compte LinkedIn non relié : pas de vérification, la séquence continue", async () => {
        preparer(undefined, {}, openPrefs());
        await runProspectionSender();
        expect(checkConnection).not.toHaveBeenCalled();
        expect(storage.excludeLeadFromCampaign).not.toHaveBeenCalled();
      });

      it("compte LinkedIn déconnecté (comptesDeconnectes) : ni vérification ni envoi Unipile, brouillon manuel", async () => {
        preparer(undefined, {}, openPrefs({ linkedinUnipileAccountId: "acc1", comptesDeconnectes: { linkedin: "2026-11-02T10:00:00Z" } }));
        await runProspectionSender();
        expect(checkConnection).not.toHaveBeenCalled();
        expect(sendLinkedInStep).not.toHaveBeenCalled();
        expect(storage.createOutreachMessage).toHaveBeenCalledWith(expect.objectContaining({ platform: "linkedin", sentAt: null }));
      });

      it("lead sans URL LinkedIn : pas de vérification", async () => {
        preparer(undefined, { linkedinUrl: null });
        await runProspectionSender();
        expect(checkConnection).not.toHaveBeenCalled();
      });

      it("vérification en erreur : rien n'est envoyé, jamais d'exclusion, réessai au prochain passage", async () => {
        preparer();
        (checkConnection as any).mockResolvedValue({ ok: false, connected: false, error: "resolve_500" });
        await runProspectionSender();
        expect(storage.excludeLeadFromCampaign).not.toHaveBeenCalled();
        expect(storage.markRelationVerifiee).not.toHaveBeenCalled();
        expect(sendLinkedInStep).not.toHaveBeenCalled();
        expect(generateStepMessage).not.toHaveBeenCalled();
        expect(storage.recordLinkedInSendAttempt).toHaveBeenCalledWith("u1", 1, false, "verif_relation", null);
      });

      it("vérification sur signal de restriction : le compte est mis en pause", async () => {
        preparer();
        (checkConnection as any).mockResolvedValue({ ok: false, connected: false, error: "resolve_403" });
        await runProspectionSender();
        expect(storage.updateUserPreferences).toHaveBeenCalledWith("u1", expect.objectContaining({ linkedinRestrictedReason: "resolve_403" }));
        expect(storage.excludeLeadFromCampaign).not.toHaveBeenCalled();
      });

      it("étape email en premier, prospect connecté (froid) : exclu, aucun email envoyé", async () => {
        preparer(undefined, { email: "lead@example.com" });
        (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "email" })]);
        (checkConnection as any).mockResolvedValue({ ok: true, connected: true, error: null });
        await runProspectionSender();
        expect(storage.excludeLeadFromCampaign).toHaveBeenCalledWith(1, "deja_en_relation");
        expect(fetchMock).not.toHaveBeenCalled();
        expect(generateStepMessage).not.toHaveBeenCalled();
      });

      it("garde refuse (écart minimum) sur le chemin de vérification : aucun changement d'état, aucun envoi", async () => {
        preparer();
        (storage.getLinkedInAttemptTimestampsSince as any).mockResolvedValue([new Date(Date.now() - 1000)]);
        await runProspectionSender();
        expect(checkConnection).not.toHaveBeenCalled();
        expect(storage.excludeLeadFromCampaign).not.toHaveBeenCalled();
        expect(storage.markRelationVerifiee).not.toHaveBeenCalled();
        expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
        expect(sendLinkedInStep).not.toHaveBeenCalled();
      });

      it("compte restreint : un email en premier part sans vérification (ni vérifié, ni exclu)", async () => {
        preparer(undefined, {}, linkedinPrefs_restreint());
        (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "email" })]);
        (storage.claimStepSend as any).mockResolvedValue(true);
        await runProspectionSender();
        expect(checkConnection).not.toHaveBeenCalled();
        expect(storage.markRelationVerifiee).not.toHaveBeenCalled();
        expect(storage.excludeLeadFromCampaign).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalled();
      });

      it("restriction détectée plus tôt dans le tick : le lead suivant n'est pas vérifié", async () => {
        preparer();
        (storage.getDueEnrollments as any).mockResolvedValue([baseState({ id: 1, leadId: 1 }), baseState({ id: 2, leadId: 2 })]);
        (storage.getLeads as any).mockResolvedValue([
          linkedinLead({ id: 1, relationVerifieeAt: null }),
          linkedinLead({ id: 2, relationVerifieeAt: null, linkedinUrl: "https://linkedin.com/in/y" }),
        ]);
        (checkConnection as any).mockResolvedValue({ ok: false, connected: false, error: "resolve_403" });
        await runProspectionSender();
        expect(checkConnection).toHaveBeenCalledTimes(1);
        expect(storage.excludeLeadFromCampaign).not.toHaveBeenCalled();
      });

      it.each(["no_public_id", "resolve_404"])("erreur permanente %s : marqué vérifié sans exclusion, la séquence continue", async (code) => {
        preparer();
        (checkConnection as any).mockResolvedValue({ ok: false, connected: false, error: code });
        await runProspectionSender();
        expect(storage.markRelationVerifiee).toHaveBeenCalledWith(1, false, false);
        expect(storage.excludeLeadFromCampaign).not.toHaveBeenCalled();
        expect(storage.updateUserPreferences).not.toHaveBeenCalled();
      });

      it("erreur 5xx : réessai (rien de marqué)", async () => {
        preparer();
        (checkConnection as any).mockResolvedValue({ ok: false, connected: false, error: "check_503" });
        await runProspectionSender();
        expect(storage.markRelationVerifiee).not.toHaveBeenCalled();
      });

      // Sans recul, le prospect dont la vérification échoue restait premier de la file et reprenait
      // chaque créneau LinkedIn : les autres n'avançaient plus.
      it("erreur passagère répétée : le prospect recule dans la file, le suivant prend le prochain créneau", async () => {
        preparer();
        (storage.getDueEnrollments as any).mockResolvedValue([baseState({ linkedinConsecutiveFailures: 2 })]);
        (checkConnection as any).mockResolvedValue({ ok: false, connected: false, error: "resolve_503" });
        await runProspectionSender();
        const attendu = nextLinkedInFailureState(2, LINKEDIN_TEST_NOW);
        expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { linkedinConsecutiveFailures: 3, nextRunAt: attendu.nextRunAt });
      });

      it("erreur passagère qui dure : jamais abandonné ni exclu, nouvel essai le lendemain", async () => {
        preparer();
        (storage.getDueEnrollments as any).mockResolvedValue([baseState({ linkedinConsecutiveFailures: LINKEDIN_MAX_CONSECUTIVE_FAILURES - 1 })]);
        (checkConnection as any).mockResolvedValue({ ok: false, connected: false, error: "check_503" });
        await runProspectionSender();
        expect(storage.updateLeadSequenceState).toHaveBeenCalledTimes(1);
        expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, {
          linkedinConsecutiveFailures: LINKEDIN_MAX_CONSECUTIVE_FAILURES - 1,
          nextRunAt: new Date(LINKEDIN_TEST_NOW.getTime() + 24 * 3600_000),
        });
        expect(storage.excludeLeadFromCampaign).not.toHaveBeenCalled();
      });

      it("vérification réussie après des échecs : le compteur repart de zéro (l'envoi garde ses propres essais)", async () => {
        preparer();
        (storage.getDueEnrollments as any).mockResolvedValue([baseState({ linkedinConsecutiveFailures: 4 })]);
        (checkConnection as any).mockResolvedValue({ ok: true, connected: false, error: null });
        await runProspectionSender();
        expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { linkedinConsecutiveFailures: 0 });
      });

      it("refus de la garde répété à chaque passage : une seule ligne de journal tant que la raison ne change pas", async () => {
        preparer();
        (storage.getDueEnrollments as any).mockResolvedValue([baseState({ id: 1, leadId: 1 }), baseState({ id: 2, leadId: 2 })]);
        (storage.getLeads as any).mockResolvedValue([
          linkedinLead({ id: 1, relationVerifieeAt: null }),
          linkedinLead({ id: 2, relationVerifieeAt: null, linkedinUrl: "https://linkedin.com/in/y" }),
        ]);
        (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
        (storage.getLinkedInAttemptTimestampsSince as any).mockResolvedValue([new Date(Date.now() - 1000)]);
        await runProspectionSender();
        await runProspectionSender();
        const lignes = (console.log as any).mock.calls.filter((c: any[]) => /min_delay_not_elapsed/.test(String(c[0])));
        expect(lignes.length).toBeLessThanOrEqual(1);
      });

      it("pas à l'étape 0 : pas de vérification", async () => {
        preparer();
        (storage.getDueEnrollments as any).mockResolvedValue([baseState({ currentStep: 1 })]);
        (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" }), baseStep({ id: 101, stepOrder: 2, channel: "linkedin" })]);
        await runProspectionSender();
        expect(checkConnection).not.toHaveBeenCalled();
      });
    });

    it("cible hors de sa fenêtre locale (outside_window, temporel) : aucun appel Unipile, PAS de signalement, séquence non avancée", async () => {
      // 03:00Z ce jour-là est bien AVANT la fenêtre FR (07:00-16:00Z) : refus
      // `outside_window`, TEMPOREL — jamais inscrit en base (voir doc de
      // `setLeadUnreachable`), sinon "pas maintenant" deviendrait "jamais". NOTE :
      // parce qu'une session ne peut jamais exister EN DEHORS de la fenêtre de sa
      // cible (elle en est un sous-ensemble, voir `planDailySessions`), ce cas ne
      // peut PAS isoler le filtre de fenêtre du filtre de session à lui seul — les
      // deux bloqueraient de toute façon. C'est le test "MUTATION 1" ci-dessous,
      // construit avec un lead à pays inconnu dans un lot où un AUTRE lead alimente
      // une session valide, qui isole réellement le filtre de fenêtre/joignabilité.
      vi.setSystemTime(new Date("2026-06-10T03:00:00.000Z"));
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([linkedinLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
      // Refusé AVANT tout coût DB/IA (avant même l'historique LinkedIn et
      // generateStepMessage) : c'est un des deux nouveaux filtres qui doit arrêter ce lead.
      expect(generateStepMessage).not.toHaveBeenCalled();
      expect(storage.setLeadUnreachable).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("MUTATION 1 — pays inconnu (country_unknown) isolé de tout effet de session : dans un lot où un AUTRE lead (FR) alimente une session valide couvrant l'instant, le lead à pays inconnu reste bloqué PAR LA JOIGNABILITÉ, jamais par la session", async () => {
      // Isolation réelle du filtre `isTargetReachableAt`, indépendamment du filtre
      // de session : les sessions de ce compte sont calculées à partir des pays de
      // TOUS les leads dus de l'utilisateur (lead 1, FR, contribue une session qui
      // couvre LINKEDIN_TEST_NOW — déjà vérifié par le test témoin ci-dessus), alors
      // que la joignabilité, elle, est évaluée par lead : le lead 2 (pays inconnu)
      // doit donc être bloqué par sa PROPRE non-joignabilité, même si "une session
      // existe et couvre l'instant" pour le compte. Le lead 1 est traité en PREMIER
      // dans `due` et envoie réellement — s'il envoyait APRÈS le lead 2, un
      // hypothétique envoi du lead 2 pousserait le délai minimum et masquerait la
      // mutation par un autre garde-fou (piège documenté dans le brief).
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      const stateFr = baseState({ id: 1, leadId: 1 });
      const stateUnknown = baseState({ id: 2, leadId: 2 });
      (storage.getDueEnrollments as any).mockResolvedValue([stateFr, stateUnknown]);
      (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        linkedinLead({ id: 1, linkedinUrl: "https://linkedin.com/in/lead1" }), // FR, reachable
        linkedinLead({
          id: 2,
          linkedinUrl: "https://linkedin.com/in/lead2",
          enrichedProfile: { linkedin: { raw: { country_code: null } } }, // pays inconnu
        }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      // Le lead FR part normalement (preuve que la session couvre bien l'instant
      // pour ce compte — si ce n'était pas le cas, le test ne discriminerait rien).
      expect(sendLinkedInStep).toHaveBeenCalledWith(expect.objectContaining({ linkedinUrl: "https://linkedin.com/in/lead1" }));
      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
      // Le lead à pays inconnu, lui, est signalé — SANS mutation, seul le filtre de
      // joignabilité peut expliquer ce signalement (le filtre de session, lui,
      // laisserait passer : une session existe et couvre l'instant pour ce compte).
      expect(storage.setLeadUnreachable).toHaveBeenCalledTimes(1);
      expect(storage.setLeadUnreachable).toHaveBeenCalledWith(2, expect.stringContaining("country_unknown"));
    });

    // Rythme LinkedIn (chantier 2, tâche 3) : fenêtre fixe 8 h-18 h en semaine dans le
    // fuseau de l'utilisatrice, indépendante de ses horaires de travail ; l'email garde
    // les heures de travail. Cibles FR (joignables 07:00-16:00Z en été).
    const horairesBureau = (tz: string, extra: Record<string, any> = {}) =>
      linkedinPrefs_(tz, extra);
    const linkedinPrefs_ = (tz: string, extra: Record<string, any> = {}) =>
      openPrefs({
        linkedinUnipileAccountId: "acc1",
        timezone: tz,
        workDayStart: "09:00",
        workDayEnd: "18:00",
        workDays: "mon,tue,wed,thu,fri",
        ...extra,
      });
    const armer = (prefs: any, steps: any[]) => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(prefs);
      (storage.getSequenceSteps as any).mockResolvedValue(steps);
      (storage.getLeads as any).mockResolvedValue([linkedinLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });
    };

    it("rythme : étape LinkedIn à 8 h 30 un mardi avec heures de travail 9 h-18 h → tentée", async () => {
      vi.setSystemTime(new Date("2026-06-09T15:30:00.000Z")); // 08:30 à Los Angeles (mardi)
      armer(horairesBureau("America/Los_Angeles"), linkedinStep());
      await runProspectionSender();
      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
    });

    it("rythme : étape LinkedIn à 18 h 05 → non tentée", async () => {
      vi.setSystemTime(new Date("2026-06-09T09:05:00.000Z")); // 18:05 à Tokyo (mardi)
      armer(horairesBureau("Asia/Tokyo"), linkedinStep());
      await runProspectionSender();
      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
    });

    it("rythme : étape LinkedIn un samedi → non tentée", async () => {
      vi.setSystemTime(new Date("2026-06-13T10:00:00.000Z")); // samedi
      armer(horairesBureau("UTC"), linkedinStep());
      await runProspectionSender();
      expect(sendLinkedInStep).not.toHaveBeenCalled();
    });

    it("rythme : une étape email à 8 h 30 → non tentée (fenêtre de travail inchangée pour l'email)", async () => {
      vi.setSystemTime(new Date("2026-06-09T06:30:00.000Z")); // mardi 08:30 à Paris
      armer(horairesBureau("Europe/Paris"), [baseStep({ channel: "email" })]);
      await runProspectionSender();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
    });

    // « UTC » est la valeur par défaut de la colonne, pas un choix : la journée était comptée en UTC
    // et des messages partaient jusqu'à 19 h à Paris (20 h l'été).
    it("fuseau jamais réglé (UTC par défaut) : 17 h 30 UTC l'hiver, soit 18 h 30 à Paris → rien ne part", async () => {
      vi.setSystemTime(new Date("2026-12-15T17:30:00.000Z"));
      for (const canal of ["email", "linkedin"]) {
        armer(horairesBureau("UTC"), [baseStep({ channel: canal })]);
        await runProspectionSender();
      }
      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.claimStepSend).not.toHaveBeenCalled();
    });

    it("fuseau jamais réglé : 8 h 10 UTC l'hiver, soit 9 h 10 à Paris → la journée a commencé", async () => {
      vi.setSystemTime(new Date("2026-12-15T08:10:00.000Z"));
      armer(horairesBureau("UTC"), [baseStep({ channel: "email" })]);
      await runProspectionSender();
      expect(storage.claimStepSend).toHaveBeenCalled();
    });

    it("rythme : les sessions de prospection ne bloquent plus LinkedIn", async () => {
      // 14:00Z est hors de la session seedée (07:24-07:39Z) qui bloquait auparavant.
      vi.setSystemTime(new Date("2026-06-10T14:00:00.000Z"));
      armer(horairesBureau("UTC"), linkedinStep());
      await runProspectionSender();
      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
    });


    it("cible reachable ET en session (LINKEDIN_TEST_NOW) : l'envoi a bien lieu — témoin positif des deux tests MUTATION ci-dessus", async () => {
      // Sans ce témoin, les deux tests MUTATION pourraient passer pour une mauvaise
      // raison (ex. un autre garde-fou bloquerait TOUJOURS ce lead, quelle que soit
      // l'horloge) : ce test prouve qu'au bon instant, le même lead part réellement.
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([linkedinLead()]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
    });

    it("pays inconnu (country_unknown, STRUCTUREL) : signalé via setLeadUnreachable, aucun appel Unipile", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        linkedinLead({ enrichedProfile: { linkedin: { raw: { country_code: null } } } }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.setLeadUnreachable).toHaveBeenCalledTimes(1);
      expect(storage.setLeadUnreachable).toHaveBeenCalledWith(1, expect.stringContaining("country_unknown"));
    });

    it("pays absent du profil mais marché de la campagne connu (GB) : jamais refusé « country_unknown » (11 déc. 2026)", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([linkedinLead({ enrichedProfile: {} })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne", marche: "gb" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      const raisons = (storage.setLeadUnreachable as any).mock.calls.map((c: any[]) => String(c[1]));
      expect(raisons.some((r: string) => r.includes("country_unknown"))).toBe(false);
    });

    it("pays non-string dans le profil enrichi (ex. code numérique) : traité comme inconnu, jamais comme joignable", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        linkedinLead({ enrichedProfile: { linkedin: { raw: { country_code: 33 } } } }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.setLeadUnreachable).toHaveBeenCalledWith(1, expect.stringContaining("country_unknown"));
    });

    it("lecture du profil enrichi impossible (enrichedProfile absent) : refus par prudence, signalé comme pays inconnu", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([linkedinLead({ enrichedProfile: null })]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).not.toHaveBeenCalled();
      expect(storage.setLeadUnreachable).toHaveBeenCalledWith(1, expect.stringContaining("country_unknown"));
    });

    it("lead redevenu joignable (portait une raison) : la raison est effacée UNE FOIS, l'envoi part normalement", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        linkedinLead({ outreachUnreachableReason: "country_unknown: pays absent — refus par prudence." }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(storage.setLeadUnreachable).toHaveBeenCalledTimes(1);
      expect(storage.setLeadUnreachable).toHaveBeenCalledWith(1, null);
      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
    });

    it("lead jamais signalé et toujours joignable : `setLeadUnreachable` n'est JAMAIS appelé (pas d'écriture à chaque tick)", async () => {
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([linkedinLead()]); // outreachUnreachableReason: null par défaut
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
      expect(storage.setLeadUnreachable).not.toHaveBeenCalled();
    });

    it("deux leads du même utilisateur, un seul pays en attente (FR ×2) : la pondération par volume ne change pas le créneau retenu — le premier part, le second est arrêté par le délai minimum (PAS par la fenêtre cible ni la session)", async () => {
      // Non-régression de la pondération par VOLUME (prospection-sessions.ts) :
      // avec un seul pays distinct présent, le poids (1 vs 2) ne doit rien changer au
      // créneau choisi ni à la session qui en résulte. Le second lead n'appelle
      // jamais Unipile ici — mais PAS à cause de nos deux nouveaux filtres (sinon ce
      // serait un signalement `setLeadUnreachable` ou aucun log de garde) : c'est le
      // délai minimum entre deux actions LinkedIn du même compte
      // (LINKEDIN_MIN_DELAY_BASE_MS) qui l'arrête, l'horloge étant figée dans ce test
      // (même mécanisme que le test "un échec... alimente EN DIRECT" plus haut).
      const logSpy = vi.spyOn(console, "log");
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      const state1 = baseState({ id: 1, leadId: 1 });
      const state2 = baseState({ id: 2, leadId: 2 });
      (storage.getDueEnrollments as any).mockResolvedValue([state1, state2]);
      (storage.getUserPreferences as any).mockResolvedValue(linkedinPrefs());
      (storage.getSequenceSteps as any).mockResolvedValue(linkedinStep());
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        linkedinLead({ id: 1, linkedinUrl: "https://linkedin.com/in/lead1" }),
        linkedinLead({ id: 2, linkedinUrl: "https://linkedin.com/in/lead2" }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
      expect(storage.setLeadUnreachable).not.toHaveBeenCalled();
      const logMessages = logSpy.mock.calls.map((c) => String(c[0]));
      expect(logMessages.some((m) => m.includes("min_delay_not_elapsed"))).toBe(true);
    });
  });

  // ─── Ronde de correction 1 : IMPORTANT 1 — la date civile doit venir du fuseau de
  // CHAQUE utilisateur, jamais figée sur Paris ───────────────────────────────────
  describe("todayStr par utilisateur (jamais figé sur Paris)", () => {
    it("MUTATION — utilisatrice à Pacific/Kiritimati (UTC+14, la première à changer de jour civil sur Terre) : la fenêtre/session couvre son PROPRE présent", async () => {
      // Fixture calculée hors-ligne (voir task-6-report.md) : au 2025-12-31T21:49:54.873Z,
      // le jour civil de Kiritimati est déjà "2026-01-01" alors que celui de Paris est
      // encore "2025-12-31" — les deux jours DIFFÈRENT, condition nécessaire pour que ce
      // test discrimine quoi que ce soit. Cible NZ (Pacific/Auckland, proche de
      // Kiritimati) : avec le jour civil de Kiritimati, sa fenêtre et une session réelle
      // couvrent cet instant ; avec le jour civil de Paris (bug), ni l'une ni l'autre ne
      // le couvrent (vérifié directement par calcul, voir le script de préparation).
      vi.setSystemTime(new Date("2025-12-31T21:49:54.873Z"));
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(
        openPrefs({
          timezone: "Pacific/Kiritimati",
          workDayStart: "00:00",
          workDayEnd: "23:59",
          linkedinUnipileAccountId: "acc1",
        }),
      );
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        baseLead({
          linkedinUrl: "https://linkedin.com/in/x",
          enrichedProfile: { linkedin: { raw: { country_code: "NZ", city: null } } },
        }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      // Preuve par mutation appliquée manuellement (voir task-6-report.md pour le
      // chiffre) : remettre `todayStr` en dur sur `parisTodayString`/Europe-Paris fait
      // passer cette assertion de vert à rouge — ni la fenêtre NZ ni aucune session ne
      // couvrent alors cet instant, `sendLinkedInStep` ne serait jamais appelé.
      expect(sendLinkedInStep).toHaveBeenCalledTimes(1);
    });
  });


  // ─── Ronde de correction 2 : IMPORTANT — la date civile de LA CIBLE doit venir de
  // SON PROPRE fuseau, jamais de celui de l'utilisatrice (même bug que la ronde 1,
  // à l'autre bout) ─────────────────────────────────────────────────────────────
  //
  // ⚠️ SUBSTITUTION DE CIBLE, JUSTIFIÉE (voir task-6-report.md pour la preuve
  // complète) : la coordination demandait une cible FRANÇAISE. Exhaustivement
  // vérifié par calcul (400 jours × 5 graines × les 49 pays connus, cible FR) :
  // AUCUN instant ne peut simultanément satisfaire (a) une session réelle couvrant
  // l'instant et (b) une fenêtre FR réellement joignable à cet instant tout en
  // divergeant du jour civil de l'utilisatrice. Raison structurelle : une session
  // n'existe que dans la fenêtre PROPRE d'un pays candidat pour LE JOUR DE
  // L'UTILISATRICE — la fenêtre FR (ancrée près d'UTC, +1h) ne peut chevaucher cette
  // zone que si un pays candidat a un décalage ≥ +16h ou ≤ -14h, hors de portée des
  // fuseaux réels (max observé : NZ +13h, US extrémité négative agrégée ≈ 19h-23h
  // UTC — ni l'un ni l'autre n'atteint le seuil). La cible FR ne peut donc JAMAIS,
  // par construction, laisser observer ce bug de bout en bout via `runProspectionSender`
  // — ce qui rend le bug inoffensif en pratique pour l'Europe, mais aussi le test
  // littéralement demandé irréalisable. Remplacée par une cible AMÉRICAINE (US,
  // décalage négatif) : la MÊME utilisatrice Kiritimati (+14) demandée, la même
  // mécanique, un décalage suffisamment extrême dans l'autre sens pour que le
  // chevauchement existe réellement (vérifié exhaustivement, fixture ci-dessous
  // trouvée par script jetable balayant 400 jours × 8 graines).
  describe("date civile de la cible (jamais celle de l'utilisatrice, même via le fuseau désormais corrigé)", () => {
    it("MUTATION — utilisatrice à Kiritimati (+14) ciblant un lead AMÉRICAIN (US), à un instant réellement dans SA fenêtre (19h-23h UTC ce jour-là) : l'envoi part", async () => {
      // Fixture calculée hors-ligne (voir task-6-report.md) : au 2026-01-05T22:11:42.977Z,
      // le jour civil de l'utilisatrice à Kiritimati est déjà "2026-01-06" alors que
      // celui de la cible US (America/New_York, premier fuseau de la table US — celui
      // que `zonesForCountry("US")[0]` renvoie, exactement ce que le code de production
      // utilise à défaut de ville) est encore "2026-01-05" — les deux jours DIFFÈRENT.
      // Une seconde cible NZ, due pour la même utilisatrice, alimente une session RÉELLE
      // qui couvre cet instant (résultat de `planDailySessions`, pas construit à la main) ;
      // la cible US, elle, est indépendamment joignable à cet instant SI ET SEULEMENT SI
      // sa propre fenêtre est évaluée avec SON PROPRE jour civil (2026-01-05), jamais avec
      // celui de l'utilisatrice (2026-01-06, qui donnerait `outside_window` — vérifié
      // directement par calcul, voir le script de préparation).
      vi.setSystemTime(new Date("2026-01-05T22:11:42.977Z"));
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });

      const usState = baseState({ id: 1, leadId: 1 }); // traité en PREMIER : aucune contamination par le délai minimum
      const nzState = baseState({ id: 2, leadId: 2 });
      (storage.getDueEnrollments as any).mockResolvedValue([usState, nzState]);

      (storage.getUserPreferences as any).mockResolvedValue(
        openPrefs({
          timezone: "Pacific/Kiritimati",
          workDayStart: "00:00",
          workDayEnd: "23:59",
          linkedinUnipileAccountId: "acc1",
        }),
      );
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        baseLead({
          id: 1,
          linkedinUrl: "https://linkedin.com/in/us-lead",
          enrichedProfile: { linkedin: { raw: { country_code: "US", city: null } } },
        }),
        baseLead({
          id: 2,
          linkedinUrl: "https://linkedin.com/in/nz-lead",
          enrichedProfile: { linkedin: { raw: { country_code: "NZ", city: null } } },
        }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      // Preuve par mutation appliquée manuellement (voir task-6-report.md pour le
      // chiffre) : recalculer la date de la cible à partir du fuseau de
      // l'UTILISATRICE (au lieu du fuseau de la cible) fait passer cette assertion de
      // vert à rouge — la cible US serait alors évaluée `outside_window` à cet
      // instant précis (fenêtre US pour "2026-01-06" : 19h-23h UTC LE 06, pas le 05).
      expect(sendLinkedInStep).toHaveBeenCalledWith(
        expect.objectContaining({ linkedinUrl: "https://linkedin.com/in/us-lead" }),
      );
    });
  });

  // ─── Ronde de correction 3 : IMPORTANT — le PLACEMENT DES SESSIONS doit, lui
  // aussi, utiliser le jour civil DE CHAQUE PAYS, pas celui de l'utilisatrice
  // (même hypothèse que la ronde 2, à un troisième endroit : prospection-sessions.ts) ───
  describe("placement des sessions : chaque pays de la file avec SON propre jour civil (prospection-sessions.ts)", () => {
    it("MUTATION — utilisatrice à Kiritimati (+14) avec des leads AMÉRICAINS (US) dont le jour civil diffère du sien : une session existe et couvre l'instant où ils sont réellement joignables", async () => {
      // Fixture calculée hors-ligne (voir task-6-report.md) : au 2026-01-05T20:02:09.210Z,
      // le jour civil de Kiritimati est "2026-01-06" alors que celui des États-Unis
      // (America/New_York, premier fuseau de la table US) est "2026-01-05" — les
      // deux jours DIFFÈRENT. Un SEUL lead (US), sans aucun pays "aidant" : la
      // fenêtre US sur SON PROPRE jour (2026-01-05T19:00-23:00Z) intersecte
      // entièrement la fenêtre grande ouverte de l'utilisatrice
      // (2026-01-05T10:00Z-2026-01-06T09:59Z) — une session existe donc et couvre
      // cet instant. Avec le jour de l'utilisatrice appliqué à tort à cette même
      // cible (fenêtre US sur "2026-01-06" : 2026-01-06T19:00-23:00Z), l'intersection
      // avec la fenêtre de l'utilisatrice est VIDE — AUCUNE session ne peut exister,
      // quel que soit le seed (vérifié directement par calcul).
      vi.setSystemTime(new Date("2026-01-05T20:02:09.210Z"));
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(
        openPrefs({
          timezone: "Pacific/Kiritimati",
          workDayStart: "00:00",
          workDayEnd: "23:59",
          linkedinUnipileAccountId: "acc1",
        }),
      );
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        baseLead({
          linkedinUrl: "https://linkedin.com/in/us-lead-solo",
          enrichedProfile: { linkedin: { raw: { country_code: "US", city: null } } },
        }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      // Preuve par mutation appliquée manuellement (voir task-6-report.md pour le
      // chiffre) : dans `sessionsDe`, remettre le jour de l'UTILISATRICE pour
      // CHAQUE entrée de `pendingTargets` (au lieu de `targetDateStrFor` par cible)
      // fait passer cette assertion de vert à rouge — `planDailySessions` ne produit
      // alors PLUS AUCUNE session (créneau vide), donc aucun appel Unipile.
      expect(sendLinkedInStep).toHaveBeenCalledWith(
        expect.objectContaining({ linkedinUrl: "https://linkedin.com/in/us-lead-solo" }),
      );
    });
  });

  // ─── Ronde de correction 4 : IMPORTANT — le PLACEMENT DES SESSIONS doit, lui
  // aussi, utiliser la VILLE de chaque cible, pas seulement la vérification par
  // lead (même hypothèse que la ronde 3, sur l'axe ville plutôt que date) ───────
  describe("placement des sessions : la ville de la cible compte aussi (pas seulement le pays)", () => {
    it("MUTATION — utilisatrice Europe/Paris en horaires de bureau (9h-18h) visant un lead « New York, NY » en horaires de bureau : des sessions existent et couvrent un instant où le lead est joignable", async () => {
      // Fixture calculée hors-ligne (voir task-6-report.md), exactement le scénario
      // reproduit par la revue : fenêtre US AVEC ville reconnue (New York, NY) =
      // 13h-22h UTC (9h) ; fenêtre US SANS ville (intersection des 29 fuseaux) =
      // 19h-22h UTC (3h), qui ne recoupe JAMAIS la fenêtre de l'utilisatrice
      // (07h-16h UTC = 9h-18h Paris). Sans la ville au placement, `planDailySessions`
      // rendrait `[]` SYSTÉMATIQUEMENT ici — c'est le cas d'usage central de l'app
      // (fondatrice européenne visant des prospects américains en horaires de bureau
      // normaux) qui était structurellement inatteignable.
      // Instant calculé hors-ligne avec la VRAIE graine (`graineDuJour("u1", "2026-07-15")`
      // = 1388912778) — pas une graine arbitraire : `planDailySessions` place les
      // sessions par tirage seedé, donc le résultat dépend de la graine réellement
      // utilisée par le worker pour cet utilisateur/ce jour.
      vi.setSystemTime(new Date("2026-07-15T13:35:35.957Z"));
      (linkedinConfigured as any).mockReturnValue(true);
      (sendLinkedInStep as any).mockResolvedValue({ ok: true, action: "invitation" });
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
      (storage.getUserPreferences as any).mockResolvedValue(
        openPrefs({
          timezone: "Europe/Paris",
          workDayStart: "09:00",
          workDayEnd: "18:00",
          linkedinUnipileAccountId: "acc1",
        }),
      );
      (storage.getSequenceSteps as any).mockResolvedValue([baseStep({ channel: "linkedin" })]);
      (storage.getLeadSignals as any).mockResolvedValue(baseSignals());
      (storage.getLeads as any).mockResolvedValue([
        baseLead({
          linkedinUrl: "https://linkedin.com/in/ny-lead",
          enrichedProfile: { linkedin: { raw: { country_code: "US", city: "New York, NY" } } },
        }),
      ]);
      (storage.getBrandDna as any).mockResolvedValue(null);
      (storage.getUser as any).mockResolvedValue({ id: "u1", firstName: "Jeanne" });
      (storage.getProspectionCampaign as any).mockResolvedValue({ id: 10, name: "Campagne" });
      (generateStepMessage as any).mockResolvedValue({ subject: null, body: "Corps" });

      await runProspectionSender();

      // Preuve par mutation appliquée manuellement (voir task-6-report.md pour le
      // chiffre) : dans `sessionsDe`, remettre `city: null` dans `pendingTargets`
      // (au lieu de la ville réelle du lead) fait passer cette assertion de vert à
      // rouge — `planDailySessions` ne produit alors PLUS AUCUNE session (créneau
      // sans ville vide, intersection nulle avec la fenêtre de l'utilisatrice),
      // donc aucun appel Unipile.
      expect(sendLinkedInStep).toHaveBeenCalledWith(
        expect.objectContaining({ linkedinUrl: "https://linkedin.com/in/ny-lead" }),
      );
    });
  });
  describe("email via le Gmail de l'utilisateur (Unipile)", () => {
    const gmail = (o: Record<string, any> = {}) => openPrefs({ emailUnipileAccountId: "gm-1", ...o });
    const ENV = { APP_URL: process.env.APP_URL, SECRET: process.env.UNSUBSCRIBE_SECRET };
    beforeEach(() => {
      process.env.APP_URL = "https://hellonaya.app";
      process.env.UNSUBSCRIBE_SECRET = "secret-de-test";
      (sendEmailUnipile as any).mockResolvedValue({ ok: true, providerId: "prov-1", threadId: "thr-1" });
      (storage.createOutreachMessage as any).mockResolvedValue({ id: 55 });
      (storage.setOutreachProviderIds as any).mockResolvedValue(undefined);
      (storage.isLeadUnsubscribed as any).mockResolvedValue(false);
      (storage.getUserPreferences as any).mockResolvedValue(gmail());
      (storage.getDueEnrollments as any).mockResolvedValue([baseState()]);
    });
    afterEach(() => {
      if (ENV.APP_URL === undefined) delete process.env.APP_URL; else process.env.APP_URL = ENV.APP_URL;
      if (ENV.SECRET === undefined) delete process.env.UNSUBSCRIBE_SECRET; else process.env.UNSUBSCRIBE_SECRET = ENV.SECRET;
    });

    it("Gmail relié : Unipile appelé, SendGrid non, lien + en-têtes de désinscription, ids stockés", async () => {
      await runProspectionSender();

      expect(fetchMock).not.toHaveBeenCalled();
      expect(sendEmailUnipile).toHaveBeenCalledTimes(1);
      const arg = (sendEmailUnipile as any).mock.calls[0][0];
      expect(arg).toMatchObject({ accountId: "gm-1", to: "lead@example.com", subject: "Objet", trackingLabel: "lead:1:step:1" });
      expect(arg.body).toContain("Corps du message");
      const lien = /https:\/\/hellonaya\.app\/desinscription\/[^\s"<]+/.exec(arg.body)?.[0];
      expect(lien).toBeTruthy();
      expect(arg.headers["List-Unsubscribe"]).toBe(`<${lien}>`);
      expect(arg.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
      expect(storage.createOutreachMessage).toHaveBeenCalledWith(expect.objectContaining({ leadId: 1, platform: "email" }));
      expect(storage.setOutreachProviderIds).toHaveBeenCalledWith(55, "prov-1", "thr-1");
      expect(storage.markStepSendSent).toHaveBeenCalled();
    });

    it("I2 : réception des réponses hors ligne (secret absent) : aucun email Gmail, ni SendGrid, un seul log par utilisatrice", async () => {
      delete process.env.UNIPILE_WEBHOOK_SECRET;
      (storage.getDueEnrollments as any).mockResolvedValue([baseState(), baseState({ id: 2, leadId: 2 })]);
      (storage.getLeads as any).mockResolvedValue([baseLead(), baseLead({ id: 2, email: "autre@example.com" })]);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      await runProspectionSender();
      expect(sendEmailUnipile).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(generateStepMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
      expect(warn.mock.calls.filter((c) => String(c[0]).includes("hors ligne"))).toHaveLength(1);
    });

    it("I2 : production avec APP_URL en http:// : aucun email Gmail", async () => {
      const avant = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      process.env.APP_URL = "http://hellonaya.app";
      vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        await runProspectionSender();
        expect(sendEmailUnipile).not.toHaveBeenCalled();
      } finally { process.env.NODE_ENV = avant; }
    });

    it("Gmail relié sans clé SendGrid : l'envoi part quand même", async () => {
      delete process.env.SENDGRID_API_KEY;
      await runProspectionSender();
      expect(sendEmailUnipile).toHaveBeenCalledTimes(1);
    });

    it("même adresse désinscrite ailleurs : rien envoyé, état unsubscribed", async () => {
      (storage.isLeadUnsubscribed as any).mockResolvedValue(true);
      await runProspectionSender();
      expect(storage.isLeadUnsubscribed).toHaveBeenCalledWith(1, "u1");
      expect(sendEmailUnipile).not.toHaveBeenCalled();
      expect(generateStepMessage).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).toHaveBeenCalledWith(1, { status: "unsubscribed", nextRunAt: null });
    });

    it("lecture des désinscriptions en erreur : rien envoyé, état inchangé", async () => {
      (storage.isLeadUnsubscribed as any).mockRejectedValue(new Error("db"));
      await runProspectionSender();
      expect(sendEmailUnipile).not.toHaveBeenCalled();
      expect(storage.updateLeadSequenceState).not.toHaveBeenCalled();
    });

    it("Gmail déconnecté (comptesDeconnectes) : étape en attente, ni Gmail ni repli SendGrid", async () => {
      (storage.getUserPreferences as any).mockResolvedValue(gmail({ comptesDeconnectes: { email: "2026-11-02T10:00:00Z" } }));
      await runProspectionSender();
      expect(sendEmailUnipile).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(generateStepMessage).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    });

    it("Gmail non relié : SendGrid comme avant, Unipile non appelé", async () => {
      (storage.getUserPreferences as any).mockResolvedValue(openPrefs());
      await runProspectionSender();
      expect(sendEmailUnipile).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("kill-switch coupé : aucun envoi, ni Unipile ni SendGrid", async () => {
      delete process.env.PROSPECTION_SENDING_ENABLED;
      await runProspectionSender();
      expect(sendEmailUnipile).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("plafond du jour atteint : rien ne part", async () => {
      (storage.countOutreachSentSince as any).mockResolvedValue(80);
      await runProspectionSender();
      expect(sendEmailUnipile).not.toHaveBeenCalled();
    });

    it("écart de 3 à 8 min non écoulé : rien ne part", async () => {
      (storage.getLastOutreachSentAt as any).mockResolvedValue(new Date(Date.now() - 60_000));
      await runProspectionSender();
      expect(sendEmailUnipile).not.toHaveBeenCalled();
    });

    it("idempotence : réservation refusée → aucun envoi", async () => {
      (storage.claimStepSend as any).mockResolvedValue(false);
      await runProspectionSender();
      expect(sendEmailUnipile).not.toHaveBeenCalled();
    });

    // La coupure arrive après que Gmail a pu recevoir la demande : réessayer enverrait deux fois le
    // même email au prospect.
    it("coupure de réseau pendant l'envoi Gmail : jamais renvoyé (réservation gardée)", async () => {
      (sendEmailUnipile as any).mockResolvedValue({ ok: false, error: "network fetch failed", incertain: true });
      await runProspectionSender();
      expect(sendEmailUnipile).toHaveBeenCalledTimes(1);
      expect(storage.releaseStepSend).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    });

    it("échec Unipile : réservation libérée, pas de journal, étape non avancée", async () => {
      (sendEmailUnipile as any).mockResolvedValue({ ok: false, error: "http_500" });
      await runProspectionSender();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
      expect(storage.releaseStepSend).toHaveBeenCalledTimes(1);
    });

    it("APP_URL absent : aucun email sans lien de désinscription, étape en attente", async () => {
      delete process.env.APP_URL;
      await runProspectionSender();
      expect(sendEmailUnipile).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storage.createOutreachMessage).not.toHaveBeenCalled();
    });

    it("un échec d'écriture des ids n'empêche pas l'avancement (le mail est parti)", async () => {
      (storage.setOutreachProviderIds as any).mockRejectedValue(new Error("db"));
      await runProspectionSender();
      expect(storage.markStepSendSent).toHaveBeenCalled();
    });
  });
});

describe("corpsEmailGmail — paragraphes et pied de mail", () => {
  const lien = "https://hellonaya.app/desinscription/151.abc";
  it("un paragraphe par bloc séparé d'une ligne vide, <br> pour un saut simple, texte échappé", () => {
    const html = corpsEmailGmail("Bonjour Claire,\n\nUn <b>premier</b> paragraphe.\nSuite & fin.\n\nC'est un sujet ?", "Jeanne Mejean", "", lien);
    expect(html).toContain('<p style="margin:0 0 12px">Bonjour Claire,</p>');
    expect(html).toContain('<p style="margin:0 0 12px">Un &lt;b&gt;premier&lt;/b&gt; paragraphe.<br>Suite &amp; fin.</p>');
    expect(html).toContain('<p style="margin:0 0 12px">C\'est un sujet ?</p>');
  });
  it("pied : nom complet et adresse, sans tiret ; lien « Se désinscrire » cliquable, jamais l'URL brute en texte", () => {
    const html = corpsEmailGmail("Bonjour,", "Jeanne Mejean", "12 rue X, Lyon", lien);
    expect(html).not.toMatch(/[—–]/);
    expect(html).toContain("Jeanne Mejean<br>12 rue X, Lyon</p>");
    expect(html).toContain(`<p style="font-size:12px;color:#888"><a href="${lien}" style="color:#888">Se désinscrire</a></p>`);
    expect(html.replace(/href="[^"]*"/g, "")).not.toContain(lien);
    expect(html.indexOf("Jeanne Mejean")).toBeLessThan(html.indexOf("Se désinscrire"));
  });
  it("message en anglais : le lien de désinscription aussi", () => {
    const html = corpsEmailGmail("Hello Claire,", "Jeanne Mejean", "Lyon", lien, "en");
    expect(html).toContain(`style="color:#888">Unsubscribe</a></p>`);
    expect(html).not.toContain("désinscrire");
  });
  it("sans nom ni adresse : pas de paragraphe de signature vide", () => {
    const html = corpsEmailGmail("Bonjour,", "", "", lien);
    expect(html).not.toContain("margin:24px");
    expect(html).toContain("Se désinscrire</a>");
  });
});

describe("retirerSignatureFinale — emails déjà rédigés, signés par le modèle", () => {
  const corps = "Bonjour, Vous ouvrez Le Blanc Mélangé. C'est un sujet pour vous en ce moment ?";
  it("retire « Jeanne, Test. » et « Jeanne. » en fin de texte", () => {
    expect(retirerSignatureFinale(`${corps} Jeanne, Test.`, "Jeanne")).toBe(corps);
    expect(retirerSignatureFinale(`${corps} Jeanne.`, "Jeanne")).toBe(corps);
  });
  it("ne touche à rien si le prénom n'est pas celui de l'expéditrice, ou pas en fin de texte", () => {
    expect(retirerSignatureFinale(`${corps} Marie, Test.`, "Jeanne")).toBe(`${corps} Marie, Test.`);
    expect(retirerSignatureFinale(`${corps} Jeanne, Test. Merci.`, "Jeanne")).toBe(`${corps} Jeanne, Test. Merci.`);
    expect(retirerSignatureFinale(`${corps}`, "Jeanne")).toBe(corps);
    expect(retirerSignatureFinale(`${corps} Jeanne, Test.`, "")).toBe(`${corps} Jeanne, Test.`);
  });
  it("ne touche jamais un corps en plusieurs lignes (nouveau format ou édité à la main)", () => {
    const multi = "Bonjour Claire,\n\nC'est un sujet pour vous ?\n\nJeanne, sinon je vous appelle";
    expect(retirerSignatureFinale(multi, "Jeanne")).toBe(multi);
    expect(retirerSignatureFinale(`${corps}\n\nJeanne.`, "Jeanne")).toBe(`${corps}\n\nJeanne.`);
  });
  it("ne retire pas un libellé long ou ponctué, ni un prénom en milieu de phrase", () => {
    const long = `${corps} Jeanne, fondatrice de l'agence qui accompagne les marques depuis dix ans.`;
    expect(retirerSignatureFinale(long, "Jeanne")).toBe(long);
    expect(retirerSignatureFinale("Bonjour, je vois que Jeanne.", "Jeanne")).toBe("Bonjour, je vois que Jeanne.");
  });
});

describe("envoyerEmailProspect (chemin d'envoi partagé worker / mode test)", () => {
  const GMAIL = { via: "unipile" as const, accountId: "acc", fromEmail: "j@a.fr", fromName: "Jeanne Mejean", footerAddress: "Lyon" };
  const o = { to: "c@x.fr", toName: "Claire", subject: "Objet", body: "Bonjour,\n\nTexte.", leadId: 42, stepOrder: 1, lienDesinscription: "https://app/desinscription/t" };
  beforeEach(() => (sendEmailUnipile as any).mockReset());

  it("Gmail : corps HTML avec pied de mail, en-têtes de désinscription, suivi lead:N:step:K", async () => {
    (sendEmailUnipile as any).mockResolvedValue({ ok: true, providerId: "p1", threadId: "t1" });
    expect(await envoyerEmailProspect(GMAIL, o)).toEqual({ ok: true, providerId: "p1", threadId: "t1" });
    expect(sendEmailUnipile).toHaveBeenCalledWith({
      accountId: "acc", to: "c@x.fr", toName: "Claire", subject: "Objet",
      body: corpsEmailGmail(o.body, "Jeanne Mejean", "Lyon", o.lienDesinscription),
      trackingLabel: "lead:42:step:1",
      headers: { "List-Unsubscribe": "<https://app/desinscription/t>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
  });

  it("le pied suit la langue du prospect, et le texte s'il est écrit dans l'autre", async () => {
    (sendEmailUnipile as any).mockResolvedValue({ ok: true });
    const corps = () => (sendEmailUnipile as any).mock.calls.at(-1)[0].body as string;
    await envoyerEmailProspect(GMAIL, { ...o, body: "Hello Claire,\n\nYour autumn campaign made me stop. Would a short call help?", langue: "en" });
    expect(corps()).toContain("Unsubscribe</a>");
    await envoyerEmailProspect(GMAIL, { ...o, body: "Bonjour Claire,\n\nVotre campagne m'a arrêtée.", langue: "en" });
    expect(corps()).toContain("Se désinscrire</a>");
  });

  it("Gmail sans lien de désinscription : rien ne part", async () => {
    expect(await envoyerEmailProspect(GMAIL, { ...o, lienDesinscription: null })).toEqual({ ok: false, providerId: null, threadId: null });
    expect(sendEmailUnipile).not.toHaveBeenCalled();
  });
});
