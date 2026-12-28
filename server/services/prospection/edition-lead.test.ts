import { describe, it, expect, vi, beforeEach } from "vitest";

const storageMock = {
  getProspectionCampaign: vi.fn(async () => ({ id: 5, userId: "u1", projectId: 7 })),
  getSequenceSteps: vi.fn(async () => [
    { id: 11, stepOrder: 1, channel: "linkedin", condition: "always", role: "invitation" },
    { id: 12, stepOrder: 2, channel: "email", condition: "if_invite_not_accepted", role: "email_ouverture" },
  ]),
  getLeadStepMessage: vi.fn(async () => ({ subject: "Objet", body: "ancien", edited: false })),
  upsertLeadStepMessage: vi.fn(async () => {}),
  addMessageFeedback: vi.fn(async () => ({})),
  getStepSendsForLead: vi.fn(async () => [] as any[]),
};
vi.mock("../../storage", () => ({ storage: storageMock }));
vi.mock("./regles-apprises", () => ({ extraireSiPret: vi.fn(async () => 0) }));

const { tracerEditionMessages, tracerValidation, messagesARevoir, accepterMessagesARevoir } = await import("./edition-lead");

const avant = { id: 1, prospectionCampaignId: 5, linkedinMessage: "Version Naya LinkedIn", emailMessage: "Version Naya mail" };

beforeEach(() => vi.clearAllMocks());

describe("tracerEditionMessages", () => {
  it("un message LinkedIn modifié dans la fiche part tel quel et devient un exemple", async () => {
    await tracerEditionMessages("u1", avant, { linkedinMessage: "Ma version" });
    expect(storageMock.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({ leadId: 1, stepId: 11, body: "Ma version", edited: true }));
    expect(storageMock.addMessageFeedback).toHaveBeenCalledWith(expect.objectContaining({
      action: "modifie", original: "Version Naya LinkedIn", final: "Ma version", role: "invitation", projectId: 7,
    }));
  });
  it("garde l'objet existant de l'email", async () => {
    await tracerEditionMessages("u1", avant, { emailMessage: "Mon mail" });
    expect(storageMock.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({ stepId: 12, subject: "Objet", body: "Mon mail" }));
  });
  it("rien à faire si le texte n'a pas changé ou si le prospect n'a pas de campagne", async () => {
    await tracerEditionMessages("u1", avant, { linkedinMessage: "Version Naya LinkedIn" });
    await tracerEditionMessages("u1", { ...avant, prospectionCampaignId: null }, { linkedinMessage: "x" });
    expect(storageMock.upsertLeadStepMessage).not.toHaveBeenCalled();
    expect(storageMock.addMessageFeedback).not.toHaveBeenCalled();
  });
});

describe("tracerValidation", () => {
  it("chaque première touche non éditée validée est un exemple « validé tel quel »", async () => {
    await tracerValidation("u1", avant);
    expect(storageMock.addMessageFeedback).toHaveBeenCalledTimes(2);
    expect(storageMock.addMessageFeedback).toHaveBeenCalledWith(expect.objectContaining({ action: "valide_tel_quel", final: "ancien", role: "invitation" }));
  });
  it("une touche déjà éditée n'est pas recomptée", async () => {
    storageMock.getLeadStepMessage.mockResolvedValue({ subject: null, body: "édité", edited: true } as any);
    await tracerValidation("u1", avant);
    expect(storageMock.addMessageFeedback).not.toHaveBeenCalled();
  });
});

describe("messages à revoir à la validation", () => {
  it("liste les premières touches générées et marquées à revoir", async () => {
    storageMock.getLeadStepMessage.mockImplementation(async (_l: number, stepId: number) =>
      stepId === 11 ? ({ body: "Bonjour [prénom], voici l'idée.", edited: false, qualite: "a_revoir", defauts: [{ code: "placeholder", raison: "Texte à remplacer" }] }) as any : ({ body: "y", edited: false, qualite: "ok" }) as any);
    const r = await messagesARevoir("u1", avant);
    expect(r).toEqual([expect.objectContaining({ stepId: 11, defauts: [{ code: "placeholder", raison: "Texte à remplacer" }] })]);
  });
  it("une simple réserve de la relecture ne retient pas la validation", async () => {
    storageMock.getLeadStepMessage.mockResolvedValue({ body: "x", edited: false, qualite: "a_revoir", defauts: [{ code: "relecture", raison: "Ton trop vague." }] } as any);
    expect(await messagesARevoir("u1", avant)).toEqual([]);
  });
  it("une vraie faute retient la validation, et seule la faute est donnée comme raison", async () => {
    storageMock.getLeadStepMessage.mockImplementation(async (_l: number, stepId: number) =>
      stepId === 12 ? ({ body: "x", edited: false, qualite: "a_revoir", defauts: [{ code: "relecture", raison: "Ton." }, { code: "objet", raison: "Objet trop long." }] }) as any : undefined as any);
    expect(await messagesARevoir("u1", avant)).toEqual([{ stepId: 12, canal: "email", defauts: [{ code: "objet", raison: "Objet trop long." }] }]);
  });
  it("un reproche que la règle d'aujourd'hui ne fait plus ne retient pas la validation", async () => {
    const corps = "Dear Sam, your brand is at Who's Next in January. I run Agence JMD, a creative studio for fashion brands, and I will be at the show on Saturday with one idea ready for the collection you are bringing. It is about how to open the story to a French buyer. Would it be useful if I shared it before the show?";
    storageMock.getLeadStepMessage.mockImplementation(async (_l: number, stepId: number) =>
      stepId === 12 ? ({ subject: "Viva La Gentil at Who's Next", body: corps, edited: false, qualite: "a_revoir", defauts: [{ code: "objet", raison: "Objet." }] }) as any : undefined as any);
    expect(await messagesARevoir("u1", { ...avant, company: "Viva La Gentil" })).toEqual([]);
    expect(await messagesARevoir("u1", { ...avant, company: "Autre" })).toHaveLength(1);
  });
  it("un message validé malgré une réserve ne devient pas un exemple", async () => {
    storageMock.getLeadStepMessage.mockResolvedValue({ body: "x", edited: false, qualite: "ok", defauts: [{ code: "relecture", raison: "Ton." }] } as any);
    await tracerValidation("u1", avant);
    expect(storageMock.addMessageFeedback).not.toHaveBeenCalled();
  });
  it("une touche éditée n'est jamais à revoir", async () => {
    storageMock.getLeadStepMessage.mockResolvedValue({ body: "x", edited: true, qualite: "a_revoir" } as any);
    expect(await messagesARevoir("u1", avant)).toEqual([]);
  });
  it("un message dans une autre langue que celle du prospect est à revoir, écrit à la main ou non, à toute étape", async () => {
    const anglais = { ...avant, enrichedProfile: { langueMessages: "en" } };
    storageMock.getLeadStepMessage.mockResolvedValue({ body: "Bonjour Alistair, vous arrivez chez Givenchy et la maison a une idée à jouer.", edited: true, qualite: "ok" } as any);
    const r = await messagesARevoir("u1", anglais);
    expect(r.map((x) => [x.stepId, x.defauts[0].code])).toEqual([[11, "langue"], [12, "langue"]]);
    expect(await messagesARevoir("u1", { ...avant, enrichedProfile: { langueMessages: "fr" } })).toEqual([]);
    storageMock.getStepSendsForLead.mockResolvedValueOnce([{ stepOrder: 1 }]); // déjà parti : plus rien à revoir
    expect((await messagesARevoir("u1", anglais)).map((x) => x.stepId)).toEqual([12]);
  });
  it("valider quand même : la touche est acceptée telle quelle (éditée), sans devenir un exemple", async () => {
    storageMock.getLeadStepMessage.mockResolvedValue({ body: "x", subject: "o", edited: false, qualite: "a_revoir" } as any);
    await accepterMessagesARevoir("u1", avant);
    expect(storageMock.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({ stepId: 11, body: "x", edited: true }));
    expect(storageMock.addMessageFeedback).not.toHaveBeenCalled();
  });
  it("la validation ne fait pas d'un message à revoir un exemple", async () => {
    storageMock.getLeadStepMessage.mockResolvedValue({ body: "x", edited: false, qualite: "a_revoir" } as any);
    await tracerValidation("u1", avant);
    expect(storageMock.addMessageFeedback).not.toHaveBeenCalled();
  });
});
