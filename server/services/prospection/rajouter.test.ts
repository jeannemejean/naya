import { beforeEach, describe, expect, it } from "vitest";
import { rajouter, type DepsRajouter } from "./rajouter";

const MAINTENANT = new Date("2027-01-02T12:00:00Z");
let lead: any, envois: any[], messages: any[], patchs: any[], journal: string[], deps: DepsRajouter;
beforeEach(() => {
  lead = {
    id: 7, prospectionCampaignId: 15, stage: "no_follow", enriched: true, validatedAt: MAINTENANT, email: null, linkedinUrl: "https://linkedin.com/in/x",
    notes: "Vu sur LinkedIn", prospectBrief: null, archivedAt: null, tags: [], enrichedProfile: { linkedin: { a: 1 }, rechercheEmail: { statut: "introuvable" } },
  };
  envois = []; messages = []; patchs = []; journal = [];
  deps = {
    maintenant: () => MAINTENANT, lead: async () => lead, campagne: async () => ({ id: 15 }), contexte: async () => "Je passe sur votre stand.",
    desinscrit: async () => false, envois: async () => envois, messages: async () => messages,
    recommencer: async (_u, _id, o) => { journal.push(`recommence rouvrir=${o.etapesARouvrir.join(",")} oublier=${o.messagesAOublier.join(",")}`); },
    enregistrer: async (_u, _id, p) => { patchs.push(p); }, relancer: (ids) => { journal.push(`relance ${ids.join(",")}`); }, synchroniser: async () => { journal.push("synchro"); },
  };
});
const aller = (o: any = {}) => rajouter("u1", 7, o, deps);
const msg = (stepId: number, stepOrder: number, canal: string, edited = false) => ({ stepId, stepOrder, canal, edited });

describe("rajouter", () => {
  it("écartée sans message : Naya écrit, à partir de la campagne si aucune raison n'est donnée", async () => {
    expect(await aller()).toEqual({ ok: true, etape: "prepare" });
    expect(patchs[0]).toMatchObject({ stage: "identified", validatedAt: null, linkedinMessage: null, emailMessage: null });
    expect(patchs[0].prospectBrief.declencheur).toEqual({ source: "campagne", fait: "Je passe sur votre stand." });
    expect(patchs[0].notes).toBeUndefined();
    expect(journal).toEqual(["recommence rouvrir= oublier=", "relance 7", "synchro"]);
  });
  it("sa raison sert à écrire, et reste sur la fiche", async () => {
    await aller({ raison: "  Croisée au salon  " });
    expect(patchs[0].prospectBrief.declencheur).toEqual({ source: "note", fait: "Croisée au salon" });
    expect(patchs[0].notes).toBe("Vu sur LinkedIn\nCroisée au salon");
  });
  it("jamais jointe, adresse ajoutée : ses messages déjà écrits sont à relire, rien n'est réécrit", async () => {
    messages = [msg(51, 1, "email"), msg(52, 2, "linkedin")];
    expect(await aller({ email: "Elle@Marque.com " })).toEqual({ ok: true, etape: "a_toi" });
    expect(patchs[0]).toMatchObject({ stage: "messages_ready", validatedAt: null, email: "elle@marque.com" });
    expect(patchs[0].prospectBrief).toBeUndefined();
    expect(journal).toEqual(["recommence rouvrir= oublier=", "synchro"]);
  });
  it("une raison donnée fait réécrire les messages de Naya, jamais ceux écrits à la main", async () => {
    messages = [msg(51, 1, "email"), msg(52, 2, "linkedin", true)];
    await aller({ raison: "On a un ami commun" });
    expect(journal[0]).toBe("recommence rouvrir= oublier=51");
    expect(patchs[0].stage).toBe("identified");
  });
  it("sans réponse : l'invitation déjà partie ne repart pas, et aucun message déjà reçu n'est renvoyé", async () => {
    lead.stage = "connection_sent";
    envois = [{ stepOrder: 1, canal: "linkedin", status: "sent", invitation: true }, { stepOrder: 2, canal: "email", status: "sent", invitation: false }];
    messages = [msg(51, 1, "linkedin"), msg(52, 2, "email", true), msg(53, 3, "email")];
    await aller();
    expect(journal[0]).toBe("recommence rouvrir=2 oublier=52,53");
  });
  it("profil jamais lu : la raison survit à la lecture du profil", async () => {
    lead.enriched = false;
    await aller();
    expect(patchs[0].prospectBrief.edite).toBe(true);
  });
  it("son adresse a refusé un message : elle est oubliée, LinkedIn prend le relais", async () => {
    lead.email = "elle@marque.com"; lead.enrichedProfile.adresseRefusee = "Elle@marque.com";
    messages = [msg(51, 1, "email"), msg(52, 2, "linkedin")];
    expect(await aller()).toEqual({ ok: true, etape: "a_toi" });
    expect(patchs[0]).toMatchObject({ email: null, stage: "messages_ready" });
  });
  it("sans autre adresse ni profil LinkedIn, rien ne peut l'atteindre : on le dit ; la même adresse est refusée", async () => {
    lead.email = "elle@marque.com"; lead.enrichedProfile.adresseRefusee = "elle@marque.com"; lead.linkedinUrl = null;
    expect(await aller()).toEqual({ ok: false, raison: "email_refusee" });
    expect(await aller({ email: "elle@marque.com" })).toEqual({ ok: false, raison: "email_refusee" });
    expect(patchs).toEqual([]);
    expect(await aller({ email: "contact@marque.com" })).toMatchObject({ ok: true });
    expect(patchs[0].email).toBe("contact@marque.com");
  });
  it("sortie parce qu'elle est déjà dans ses relations LinkedIn : on s'en souvient, il n'y a pas d'invitation à attendre", async () => {
    lead.exclusionRaison = "deja_en_relation";
    await aller();
    expect(patchs[0].linkedinConnectedAt).toEqual(MAINTENANT);
    lead.exclusionRaison = "pas_en_relation";
    await aller();
    expect(patchs[1]).not.toHaveProperty("linkedinConnectedAt");
  });
  it("refuse : désinscrit, signé, en route, introuvable, adresse invalide, envoi en cours", async () => {
    deps.desinscrit = async () => true;
    expect(await aller()).toEqual({ ok: false, raison: "desinscrit" });
    deps.desinscrit = async () => false;
    lead.stage = "signed";
    expect(await aller()).toEqual({ ok: false, raison: "deja_client" });
    lead.stage = "no_follow";
    expect(await aller({ email: "pas une adresse" })).toEqual({ ok: false, raison: "email_invalide" });
    envois = [{ stepOrder: 1, canal: "email", status: "claimed", invitation: false }];
    expect(await aller()).toEqual({ ok: false, raison: "envoi_en_cours" });
    lead = undefined;
    expect(await aller()).toEqual({ ok: false, raison: "introuvable" });
    expect(patchs).toEqual([]);
    expect(journal).toEqual([]);
  });
});
