import { describe, it, expect } from "vitest";
import {
  attendValidation, estPretAPartir, estValide, messagesAValider, miseAJourMessage, retenuSansValidation,
  prospectsAValider, depasseLimite,
} from "./validation-messages";

describe("estValide", () => {
  it("refuse null, vide et une date illisible", () => {
    expect(estValide(null)).toBe(false);
    expect(estValide(undefined)).toBe(false);
    expect(estValide("")).toBe(false);
    expect(estValide("pas une date")).toBe(false);
  });
  it("accepte une date ISO venue du JSON", () => {
    expect(estValide("2026-10-09T08:00:00.000Z")).toBe(true);
  });
});

describe("prospectsAValider", () => {
  const base = { stage: "messages_ready", validatedAt: null, archivedAt: null };
  it("garde seulement les messages prêts, non validés, non archivés", () => {
    const leads = [
      { id: 1, ...base },
      { id: 2, ...base, validatedAt: "2026-10-09T08:00:00Z" },
      { id: 3, ...base, stage: "identified" },
      { id: 4, ...base, archivedAt: "2026-10-01T00:00:00Z" },
      { id: 5, ...base, stage: "connection_sent" },
    ];
    expect(prospectsAValider(leads).map((l) => l.id)).toEqual([1]);
  });
  it("une validation illisible laisse le prospect à valider", () => {
    expect(attendValidation({ id: 1, ...base, validatedAt: "x" })).toBe(true);
  });
  it("prêt à partir = validé ET toujours à l'étape messages prêts", () => {
    expect(estPretAPartir({ id: 1, ...base, validatedAt: "2026-10-09T08:00:00Z" })).toBe(true);
    expect(estPretAPartir({ id: 1, ...base, stage: "connected", validatedAt: "2026-10-09T08:00:00Z" })).toBe(false);
  });
});

describe("messagesAValider", () => {
  it("préfère les champs actuels, se rabat sur message1/message2", () => {
    expect(messagesAValider({ id: 1, linkedinMessage: "A", message1: "vieux", message2: "B" })).toEqual([
      { champ: "linkedinMessage", canal: "linkedin", texte: "A" },
      { champ: "emailMessage", canal: "email", texte: "B" },
    ]);
  });
  it("aucun message → liste vide", () => {
    expect(messagesAValider({ id: 1 })).toEqual([]);
  });
});

describe("miseAJourMessage", () => {
  it("écrit aussi le champ historique", () => {
    expect(miseAJourMessage("linkedinMessage", "x")).toEqual({ linkedinMessage: "x", message1: "x" });
    expect(miseAJourMessage("emailMessage", "y")).toEqual({ emailMessage: "y", message2: "y" });
  });
});

describe("depasseLimite", () => {
  it("ne concerne que la note LinkedIn au-delà de 300 caractères (limite des règles d'écriture)", () => {
    expect(depasseLimite({ canal: "linkedin", texte: "a".repeat(301) })).toBe(true);
    expect(depasseLimite({ canal: "linkedin", texte: "a".repeat(300) })).toBe(false);
    expect(depasseLimite({ canal: "email", texte: "a".repeat(900) })).toBe(false);
  });
});

import { estRefusARevoir, lireRefus } from "./validation-messages";

describe("estRefusARevoir", () => {
  it("reconnaît le refus « messages à revoir » du serveur", () => {
    expect(estRefusARevoir(new Error('409: {"message":"messages_a_revoir","aRevoir":[]}'))).toBe(true);
  });
  it("ne confond pas avec une autre erreur", () => {
    expect(estRefusARevoir(new Error("409: {\"message\":\"autre\"}"))).toBe(false);
    expect(estRefusARevoir(new Error("500: boom"))).toBe(false);
    expect(estRefusARevoir("x")).toBe(false);
  });
});

describe("lireRefus : pourquoi le serveur n'a pas validé", () => {
  const refus = (aRevoir: unknown) => new Error(`409: ${JSON.stringify({ message: "messages_a_revoir", aRevoir })}`);
  it("garde chaque message en cause, avec ses raisons", () => {
    expect(lireRefus(refus([{ stepId: 9, canal: "email", defauts: [{ code: "objet", raison: "Objet trop long." }] }])))
      .toEqual([{ stepId: 9, canal: "email", raisons: ["Objet trop long."] }]);
  });
  it("raisons absentes ou réponse illisible : une liste, jamais une erreur", () => {
    expect(lireRefus(refus([{ stepId: 9, canal: "linkedin", defauts: null }]))).toEqual([{ stepId: 9, canal: "linkedin", raisons: [] }]);
    expect(lireRefus(new Error("409: messages_a_revoir pas du JSON"))).toEqual([]);
    expect(lireRefus("x")).toEqual([]);
  });
});

describe('retenuSansValidation', () => {
  const retenu = { id: 1, stage: 'connection_sent', validatedAt: null, enrichedProfile: { nayaSequence: { attention: 'Ce prospect n\'est plus validé.' } } };

  it('propose Valider à un prospect retenu, quelle que soit son étape', () => {
    expect(retenuSansValidation(retenu)).toBe(true);
  });
  it('rien à proposer sans raison de pause', () => {
    expect(retenuSansValidation({ ...retenu, enrichedProfile: null })).toBe(false);
  });
  it('rien à proposer si le prospect est validé ou archivé', () => {
    expect(retenuSansValidation({ ...retenu, validatedAt: '2026-10-09T08:00:00Z' })).toBe(false);
    expect(retenuSansValidation({ ...retenu, archivedAt: '2026-10-09T08:00:00Z' })).toBe(false);
  });
});

import { messagesDOuverture, type EtapeAValider } from "./validation-messages";

describe("messagesAValider : invitation vidée", () => {
  it("une invitation vidée exprès ne ressort pas l'ancien brouillon", () => {
    const l = { id: 1, linkedinMessage: "", message1: "Ancien texte en français" };
    expect(messagesAValider(l)).toEqual([]);
  });
});

describe("messagesDOuverture", () => {
  const e = (stepId: number, channel: string, role: any, body: string | null): EtapeAValider =>
    ({ stepId, stepOrder: stepId, channel, role, subject: null, body });

  it("montre les messages de la séquence qui ouvrent le contact, pas les relances", () => {
    const r = messagesDOuverture([
      e(11, "linkedin", "invitation", ""),
      e(12, "linkedin", "premier_message", "Hello Sam"),
      e(13, "linkedin", "relance", "Relance"),
      e(14, "email", "email_ouverture", "Dear Sam"),
    ]);
    expect(r.map((m) => m.stepId)).toEqual([11, 12, 14]);
  });
  it("garde l'invitation vide (elle part sans note)", () => {
    const [inv] = messagesDOuverture([e(11, "linkedin", "invitation", null)]);
    expect(inv).toMatchObject({ stepId: 11, canal: "linkedin", texte: "", sansNote: true });
  });
  it("ignore un premier message pas encore rédigé", () => {
    expect(messagesDOuverture([e(12, "linkedin", "premier_message", null)])).toEqual([]);
  });
});
