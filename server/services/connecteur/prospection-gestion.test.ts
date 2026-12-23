import { describe, it, expect } from "vitest";
import type { Appeler, Methode } from "./pont";
import {
  lireProspects, modifierProspect, supprimerProspects, messageSequence, sequenceProspect, discussion, envoyerReponse, campagneAction, type DepsGestion,
} from "./prospection-gestion";

type Appel = { methode: Methode; chemin: string; corps?: unknown };
const T0 = new Date("2026-12-14T10:00:00Z");
/** Le code d'accord cité dans un aperçu. */
const codeDe = (message: string) => /« (\d+\.[0-9a-f]{8}\.[0-9a-f]{32}) »/.exec(message)![1];

const LEADS = [
  { id: 1, name: "Lucy Macnamara", company: "Aspiga", role: "Founder", email: null, linkedinUrl: "https://linkedin.com/in/lucy", stage: "messages_ready", validatedAt: null, prospectionCampaignId: 9, notes: "Vu leur collection" },
  { id: 2, name: "Ben Horvath", company: "Universal Works", role: "CEO", email: "ben@uw.com", linkedinUrl: null, stage: "connection_sent", validatedAt: "2026-12-10T10:00:00Z", prospectionCampaignId: 9, notes: null },
  { id: 3, name: "Zoé Élan", company: "Maison Élan", role: null, email: null, linkedinUrl: null, stage: "identified", validatedAt: null, prospectionCampaignId: 4, notes: null },
];

/** Faux pont : réponses par « METHODE chemin », enregistre les appels. */
function faux(reponses: Record<string, { statut: number; corps: any }> = {}) {
  const appels: Appel[] = [];
  const appeler: Appeler = async (_u, methode, chemin, corps) => {
    appels.push({ methode, chemin, ...(corps !== undefined ? { corps } : {}) });
    const cle = `${methode} ${chemin}`;
    if (reponses[cle]) return reponses[cle];
    if (cle === "GET /api/leads") return { statut: 200, corps: LEADS };
    return { statut: 200, corps: { ok: true } };
  };
  const d: DepsGestion = { appeler, secret: () => "s", maintenant: () => T0 };
  const ecritures = () => appels.filter((a) => a.methode !== "GET");
  return { d, appels, ecritures };
}

describe("lireProspects", () => {
  it("liste filtrée par campagne et recherche sans accents", async () => {
    const { d } = faux();
    const r = await lireProspects(d, "u1", { campagneId: 4, recherche: "elan" });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("#3");
    expect(r.message).toContain("Zoé Élan");
    expect(r.message).not.toContain("#1 ");
  });

  it("liste filtrée par étape", async () => {
    const { d } = faux();
    const r = await lireProspects(d, "u1", { etape: "connection_sent" });
    expect(r.message).toContain("Ben Horvath");
    expect(r.message).not.toContain("Lucy");
  });

  it("détail : fiche, messages, séquence et discussion", async () => {
    const { d, appels } = faux({
      "GET /api/leads/1/step-messages": { statut: 200, corps: [{ stepId: 11, stepOrder: 1, channel: "linkedin", role: "invitation", subject: null, body: "Hello Lucy", edited: false, qualite: "ok", defauts: [] }] },
      "GET /api/leads/1/sequence-state": { statut: 200, corps: { status: "active", currentStep: 1, nextRunAt: "2026-12-15T09:00:00Z" } },
      "GET /api/reponses": { statut: 200, corps: [{ id: 70, leadId: 2, statut: "a_traiter" }, { id: 71, leadId: 1, statut: "a_traiter", channel: "linkedin" }] },
      "GET /api/reponses/71": { statut: 200, corps: { conversation: { id: 71, statut: "a_traiter", channel: "linkedin" }, messages: [
        { id: "seq-5", sens: "sortant", nature: "nous", canal: "linkedin", body: "Hello Lucy", sentAt: "2026-12-11T09:00:00Z" },
        { id: "inbox-88", sens: "entrant", nature: "reponse", canal: "linkedin", body: "Recontactez-moi en janvier", sentAt: "2026-12-12T09:00:00Z", relance: { statut: "proposee", date: "2027-01-05" } },
      ] } },
    });
    const r = await lireProspects(d, "u1", { prospectId: 1 });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Lucy Macnamara");
    expect(r.message).toContain("étape 1 (id 11)");
    expect(r.message).toContain("Hello Lucy");
    expect(r.message).toContain("active");
    expect(r.message).toContain("Discussion #71");
    expect(r.message).toContain("message 88");
    expect(r.message).toContain("Recontactez-moi en janvier");
    expect(appels.map((a) => `${a.methode} ${a.chemin}`)).toContain("GET /api/reponses/71");
  });

  it("détail : la langue de ses messages et ce qui la fait retenir", async () => {
    const { d } = faux({ "GET /api/leads/1/suivi": { statut: 200, corps: { etat: { code: "a_valider", phrase: "À valider" }, fil: [], action: null, langue: { langue: "en", source: "pays", pays: "GB", autres: [11] } } } });
    const r = await lireProspects(d, "u1", { prospectId: 1 });
    expect(r.message).toContain("on lui écrit en anglais (son pays : GB)");
    expect(r.message).toContain("etapeId 11");
  });

  it("prospect inconnu", async () => {
    const { d } = faux();
    const r = await lireProspects(d, "u1", { prospectId: 99 });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/introuvable/);
  });
});

describe("modifierProspect", () => {
  it("fiche et étape par PATCH avec les colonnes de Naya", async () => {
    const { d, ecritures } = faux();
    const r = await modifierProspect(d, "u1", { prospectId: 1, nom: "Lucy M.", email: "lucy@aspiga.com", linkedin: "https://linkedin.com/in/l", poste: "CEO", etape: "no_follow" });
    expect(r.ok).toBe(true);
    expect(ecritures()).toEqual([{ methode: "PATCH", chemin: "/api/leads/1", corps: { name: "Lucy M.", email: "lucy@aspiga.com", linkedinUrl: "https://linkedin.com/in/l", role: "CEO", stage: "no_follow" } }]);
  });

  it("brief, changement de campagne et archivage par leurs routes", async () => {
    const { d, ecritures } = faux();
    await modifierProspect(d, "u1", { prospectId: 1, brief: { raison: "x" }, campagneId: 4, archiver: true });
    expect(ecritures()).toEqual([
      { methode: "PATCH", chemin: "/api/leads/1/brief", corps: { raison: "x" } },
      { methode: "POST", chemin: "/api/leads/bulk-move", corps: { ids: [1], campaignId: 4 } },
      { methode: "POST", chemin: "/api/leads/bulk-archive", corps: { ids: [1] } },
    ]);
  });

  it("la langue du prospect par sa route ; les messages écrits avec elle sont signalés, pas remplacés", async () => {
    const { d, ecritures } = faux({ "PATCH /api/leads/1/langue": { statut: 200, corps: { langue: { langue: "en", source: "choix" }, retires: 1, gardes: 3 } } });
    const r = await modifierProspect(d, "u1", { prospectId: 1, langue: "en" });
    expect(ecritures()).toEqual([{ methode: "PATCH", chemin: "/api/leads/1/langue", corps: { langue: "en" } }]);
    expect(r.message).toContain("on lui écrit en anglais");
    expect(r.message).toContain("3 messages écrits avec elle sont encore en français");
    expect(r.message).toContain("naya_message_sequence");
  });

  it("changer l'e-mail d'un prospect validé : accord", async () => {
    const { d, ecritures } = faux();
    const ap = await modifierProspect(d, "u1", { prospectId: 2, email: "autre@uw.com" });
    expect(ap.message).toContain("autre@uw.com");
    expect(ecritures()).toEqual([]);
    await modifierProspect(d, "u1", { prospectId: 2, email: "autre@uw.com", confirmation: codeDe(ap.message) });
    expect(ecritures()).toEqual([{ methode: "PATCH", chemin: "/api/leads/2", corps: { email: "autre@uw.com" } }]);
  });

  it("étape inconnue refusée sans appel", async () => {
    const { d, ecritures } = faux();
    const r = await modifierProspect(d, "u1", { prospectId: 1, etape: "gagne" });
    expect(r.ok).toBe(false);
    expect(ecritures()).toEqual([]);
  });

  it("404 traduit", async () => {
    const { d } = faux({ "PATCH /api/leads/1": { statut: 404, corps: { message: "Lead not found or access denied" } } });
    const r = await modifierProspect(d, "u1", { prospectId: 1, nom: "X" });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/introuvable/);
  });
});

describe("supprimerProspects", () => {
  it("sans code : aperçu avec les noms et un code, rien de supprimé", async () => {
    const { d, ecritures } = faux();
    const r = await supprimerProspects(d, "u1", { prospectIds: [1, 2] });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Lucy Macnamara");
    expect(r.message).toContain("Ben Horvath");
    expect(r.message).toMatch(/« \d+\.[0-9a-f]{8}\.[0-9a-f]{32} »/);
    expect(ecritures()).toEqual([]);
  });

  it("avec le code : suppression définitive", async () => {
    const { d, ecritures } = faux({ "POST /api/leads/bulk-delete": { statut: 200, corps: { supprimes: 2, ids: [1, 2], refuses: [], bloques: 0 } } });
    const apercu = await supprimerProspects(d, "u1", { prospectIds: [1, 2] });
    const confirmation = codeDe(apercu.message);
    const r = await supprimerProspects(d, "u1", { prospectIds: [2, 1], confirmation });
    expect(r.ok).toBe(true);
    expect(ecritures()).toEqual([{ methode: "POST", chemin: "/api/leads/bulk-delete", corps: { ids: [2, 1] } }]);
    expect(r.message).toMatch(/2 prospects supprimés/);
  });

  it("plus de 100 refusé", async () => {
    const { d } = faux();
    const r = await supprimerProspects(d, "u1", { prospectIds: Array.from({ length: 101 }, (_, i) => i + 1) });
    expect(r.ok).toBe(false);
  });

  it("code faux : refus, rien de supprimé", async () => {
    const { d, ecritures } = faux();
    const r = await supprimerProspects(d, "u1", { prospectIds: [1], confirmation: "123.abc" });
    expect(r.ok).toBe(false);
    expect(ecritures()).toEqual([]);
  });
});

describe("messageSequence", () => {
  it("réécrire par PUT", async () => {
    const { d, ecritures } = faux({ "PUT /api/leads/1/step-messages/11": { statut: 200, corps: { stepId: 11, body: "Nouveau", defauts: [] } } });
    const r = await messageSequence(d, "u1", { prospectId: 1, etapeId: 11, action: "reecrire", objet: "Idée", texte: "Nouveau" });
    expect(r.ok).toBe(true);
    expect(ecritures()).toEqual([{ methode: "PUT", chemin: "/api/leads/1/step-messages/11", corps: { subject: "Idée", body: "Nouveau" } }]);
  });

  it("réécrire le message d'un prospect validé : accord, aperçu du nouveau texte", async () => {
    const { d, ecritures } = faux();
    const args = { prospectId: 2, etapeId: 11, action: "reecrire" as const, texte: "Texte B" };
    const ap = await messageSequence(d, "u1", args);
    expect(ap.message).toContain("Texte B");
    expect(ecritures()).toEqual([]);
    await messageSequence(d, "u1", { ...args, confirmation: codeDe(ap.message) });
    expect(ecritures()).toEqual([{ methode: "PUT", chemin: "/api/leads/2/step-messages/11", corps: { subject: null, body: "Texte B" } }]);
  });

  it("écarter avec une raison", async () => {
    const { d, ecritures } = faux();
    await messageSequence(d, "u1", { prospectId: 1, etapeId: 11, action: "ecarter", raison: "trop_long", precision: "3 lignes max" });
    expect(ecritures()).toEqual([{ methode: "POST", chemin: "/api/leads/1/step-messages/11/ecarter", corps: { raison: "trop_long", texte: "3 lignes max" } }]);
  });

  it("raison inconnue refusée sans appel", async () => {
    const { d, ecritures } = faux();
    const r = await messageSequence(d, "u1", { prospectId: 1, etapeId: 11, action: "ecarter", raison: "bof" });
    expect(r.ok).toBe(false);
    expect(ecritures()).toEqual([]);
  });
});

describe("sequenceProspect", () => {
  const MSGS = { "GET /api/leads/1/step-messages": { statut: 200, corps: [{ stepId: 11, stepOrder: 1, channel: "linkedin", role: "invitation", body: "Hello Lucy", subject: null, defauts: [] }] } };

  it("valider sans code : aperçu des messages, rien d'écrit", async () => {
    const { d, ecritures } = faux(MSGS);
    const r = await sequenceProspect(d, "u1", { action: "valider", prospectId: 1 });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Hello Lucy");
    expect(r.message).toMatch(/« \d+\.[0-9a-f]{8}\.[0-9a-f]{32} »/);
    expect(ecritures()).toEqual([]);
  });

  it("valider avec le code", async () => {
    const { d, ecritures } = faux(MSGS);
    const c = codeDe((await sequenceProspect(d, "u1", { action: "valider", prospectId: 1 })).message);
    const r = await sequenceProspect(d, "u1", { action: "valider", prospectId: 1, confirmation: c });
    expect(r.ok).toBe(true);
    expect(ecritures()).toEqual([{ methode: "POST", chemin: "/api/leads/1/validate", corps: { forcer: false } }]);
  });

  it("messages à revoir : étapes listées et option forcer", async () => {
    const { d } = faux({ ...MSGS, "POST /api/leads/1/validate": { statut: 409, corps: { message: "messages_a_revoir", aRevoir: [{ stepId: 29, canal: "email", defauts: [{ code: "trop_long", raison: "trop long" }] }] } } });
    const c = codeDe((await sequenceProspect(d, "u1", { action: "valider", prospectId: 1 })).message);
    const r = await sequenceProspect(d, "u1", { action: "valider", prospectId: 1, confirmation: c });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/forcer/);
    expect(r.message).toContain("trop long");
    expect(r.message).toContain("email (etapeId 29)");
  });

  it("forcer change le code", async () => {
    const { d, ecritures } = faux(MSGS);
    const c = codeDe((await sequenceProspect(d, "u1", { action: "valider", prospectId: 1 })).message);
    const r = await sequenceProspect(d, "u1", { action: "valider", prospectId: 1, forcer: true, confirmation: c });
    expect(r.ok).toBe(false);
    expect(ecritures()).toEqual([]);
  });

  it("dévalider, retirer : directs", async () => {
    const { d, ecritures } = faux();
    await sequenceProspect(d, "u1", { action: "devalider", prospectId: 1 });
    await sequenceProspect(d, "u1", { action: "retirer", prospectId: 1 });
    expect(ecritures().map((a) => a.chemin)).toEqual(["/api/leads/1/unvalidate", "/api/leads/1/unenroll"]);
  });

  it("invitation acceptée réveille la séquence : accord", async () => {
    const { d, ecritures } = faux();
    const ap = await sequenceProspect(d, "u1", { action: "invitation_acceptee", prospectId: 1 });
    expect(ecritures()).toEqual([]);
    await sequenceProspect(d, "u1", { action: "invitation_acceptee", prospectId: 1, confirmation: codeDe(ap.message) });
    expect(ecritures().map((a) => a.chemin)).toEqual(["/api/leads/1/invitation-acceptee"]);
  });

  it("valider : un message réécrit après l'aperçu invalide le code", async () => {
    const etat = { body: "Hello Lucy" };
    const { d, ecritures } = faux();
    const appelerBase = d.appeler;
    d.appeler = async (u, m, c, corps) => c === "/api/leads/1/step-messages"
      ? { statut: 200, corps: [{ stepId: 11, stepOrder: 1, channel: "linkedin", role: "premier_message", body: etat.body, subject: null, defauts: [] }] }
      : appelerBase(u, m, c, corps);
    const c = codeDe((await sequenceProspect(d, "u1", { action: "valider", prospectId: 1 })).message);
    etat.body = "Texte B jamais montré";
    const r = await sequenceProspect(d, "u1", { action: "valider", prospectId: 1, confirmation: c });
    expect(r.ok).toBe(false);
    expect(ecritures()).toEqual([]);
  });

  it("plus de 5 à inscrire : refus avant l'aperçu, pas de code", async () => {
    const { d, ecritures } = faux();
    const r = await sequenceProspect(d, "u1", { action: "inscrire", prospectIds: [1, 2, 3, 4, 5, 6], campagneId: 9 });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/salve/);
    expect(r.message).not.toMatch(/« \d+\./);
    expect(ecritures()).toEqual([]);
  });

  it("inscrire un prospect avec accord", async () => {
    const { d, ecritures } = faux();
    const c = codeDe((await sequenceProspect(d, "u1", { action: "inscrire", prospectId: 1 })).message);
    await sequenceProspect(d, "u1", { action: "inscrire", prospectId: 1, confirmation: c });
    expect(ecritures()).toEqual([{ methode: "POST", chemin: "/api/leads/1/enroll", corps: {} }]);
  });

  it("inscrire plusieurs : route de campagne", async () => {
    const { d, ecritures } = faux({ "POST /api/prospection/campaigns/9/enroll": { statut: 200, corps: { enrolled: 2, skipped: 0 } } });
    const args = { action: "inscrire" as const, prospectIds: [2, 1], campagneId: 9 };
    const c = codeDe((await sequenceProspect(d, "u1", args)).message);
    const r = await sequenceProspect(d, "u1", { ...args, confirmation: c });
    expect(ecritures()).toEqual([{ methode: "POST", chemin: "/api/prospection/campaigns/9/enroll", corps: { leadIds: [2, 1] } }]);
    expect(r.ok).toBe(true);
  });
});

describe("discussion", () => {
  it("chaque action vers sa route", async () => {
    const { d, ecritures } = faux({ "POST /api/reponses/7/proposition": { statut: 200, corps: { texte: "Merci Lucy" } } });
    const p = await discussion(d, "u1", { conversationId: 7, action: "proposer" });
    expect(p.message).toContain("Merci Lucy");
    await discussion(d, "u1", { conversationId: 7, action: "traitee" });
    await discussion(d, "u1", { conversationId: 7, action: "relance_valider", messageId: 88, date: "2027-01-05" });
    await discussion(d, "u1", { conversationId: 7, action: "relance_refuser", messageId: 88 });
    await discussion(d, "u1", { conversationId: 7, action: "relance_texte", messageId: 88, texte: "Bonjour" });
    await discussion(d, "u1", { conversationId: 7, action: "relance_date", messageId: 88, date: "2027-01-06" });
    await discussion(d, "u1", { conversationId: 7, action: "relance_proposer", messageId: 88 });
    expect(ecritures()).toEqual([
      { methode: "POST", chemin: "/api/reponses/7/proposition" },
      { methode: "POST", chemin: "/api/reponses/7/traitee" },
      { methode: "POST", chemin: "/api/reponses/7/relances/88/valider", corps: { date: "2027-01-05" } },
      { methode: "POST", chemin: "/api/reponses/7/relances/88/refuser" },
      { methode: "POST", chemin: "/api/reponses/7/relances/88/texte", corps: { texte: "Bonjour" } },
      { methode: "POST", chemin: "/api/reponses/7/relances/88/date", corps: { date: "2027-01-06" } },
      { methode: "POST", chemin: "/api/reponses/7/relances/88/proposition" },
    ]);
  });

  it("pas une réponse relance la séquence : accord", async () => {
    const { d, ecritures } = faux();
    const ap = await discussion(d, "u1", { conversationId: 7, action: "pas_une_reponse" });
    expect(ecritures()).toEqual([]);
    await discussion(d, "u1", { conversationId: 7, action: "pas_une_reponse", confirmation: codeDe(ap.message) });
    expect(ecritures()).toEqual([{ methode: "POST", chemin: "/api/reponses/7/pas-une-reponse" }]);
  });

  it("relance sans messageId refusée", async () => {
    const { d, ecritures } = faux();
    const r = await discussion(d, "u1", { conversationId: 7, action: "relance_refuser" });
    expect(r.ok).toBe(false);
    expect(ecritures()).toEqual([]);
  });
});

describe("envoyerReponse", () => {
  const CONV = { "GET /api/reponses/7": { statut: 200, corps: { conversation: { id: 7, channel: "email" }, lead: { id: 1, name: "Lucy Macnamara", email: "lucy@aspiga.com" }, messages: [] } } };

  it("sans code : aperçu destinataire, canal, texte ; rien ne part", async () => {
    const { d, ecritures } = faux(CONV);
    const r = await envoyerReponse(d, "u1", { conversationId: 7, texte: "Merci Lucy" });
    expect(r.message).toContain("Lucy Macnamara");
    expect(r.message).toContain("email");
    expect(r.message).toContain("Merci Lucy");
    expect(ecritures()).toEqual([]);
  });

  it("avec le code et le même texte : envoi", async () => {
    const { d, ecritures } = faux(CONV);
    const c = codeDe((await envoyerReponse(d, "u1", { conversationId: 7, texte: "Merci Lucy" })).message);
    const r = await envoyerReponse(d, "u1", { conversationId: 7, texte: "Merci Lucy", confirmation: c });
    expect(r.ok).toBe(true);
    expect(ecritures()).toEqual([{ methode: "POST", chemin: "/api/reponses/7/envoyer", corps: { texte: "Merci Lucy" } }]);
  });

  it("texte changé après l'aperçu : refus, rien ne part", async () => {
    const { d, ecritures } = faux(CONV);
    const c = codeDe((await envoyerReponse(d, "u1", { conversationId: 7, texte: "Merci Lucy" })).message);
    const r = await envoyerReponse(d, "u1", { conversationId: 7, texte: "Merci Lucy !", confirmation: c });
    expect(r.ok).toBe(false);
    expect(ecritures()).toEqual([]);
  });
});

describe("campagneAction", () => {
  it("supprimer avec accord", async () => {
    const { d, ecritures } = faux({ "GET /api/prospection/campaigns": { statut: 200, corps: [{ id: 9, name: "Offre JMD" }] } });
    const ap = await campagneAction(d, "u1", { campagneId: 9, action: "supprimer" });
    expect(ap.message).toContain("Offre JMD");
    expect(ap.message).toContain("2 prospect");
    expect(ecritures()).toEqual([]);
    await campagneAction(d, "u1", { campagneId: 9, action: "supprimer", confirmation: codeDe(ap.message) });
    expect(ecritures()).toEqual([{ methode: "DELETE", chemin: "/api/prospection/campaigns/9" }]);
  });

  it("salve avec accord", async () => {
    const { d, ecritures } = faux({ "POST /api/prospection/campaigns/9/salves": { statut: 200, corps: { programmes: 10, demandes: 10, ecartes: 0 } } });
    const args = { campagneId: 9, action: "salve" as const, nombre: 10, parJour: 5 };
    const c = codeDe((await campagneAction(d, "u1", args)).message);
    const r = await campagneAction(d, "u1", { ...args, confirmation: c });
    expect(r.ok).toBe(true);
    expect(ecritures()).toEqual([{ methode: "POST", chemin: "/api/prospection/campaigns/9/salves", corps: { nombre: 10, parJour: 5 } }]);
  });

  it("salves, arrêter, routine : directs", async () => {
    const { d, appels } = faux({ "GET /api/prospection/campaigns/9/salves": { statut: 200, corps: [{ id: 3, parJour: 5, total: 10 }] } });
    await campagneAction(d, "u1", { campagneId: 9, action: "salves" });
    await campagneAction(d, "u1", { campagneId: 9, action: "arreter_salve", salveId: 3 });
    await campagneAction(d, "u1", { campagneId: 9, action: "routine", actif: false });
    await campagneAction(d, "u1", { campagneId: 9, action: "routine_maintenant" });
    expect(appels.map((a) => `${a.methode} ${a.chemin}`)).toEqual([
      "GET /api/prospection/campaigns/9/salves", "POST /api/prospection/salves/3/arreter",
      "PATCH /api/prospection/campaigns/9/routine", "POST /api/prospection/campaigns/9/routine/run",
    ]);
    expect(appels[2].corps).toEqual({ actif: false });
  });
});

describe("invitation sans note", () => {
  it("est dite, pas affichée vide", async () => {
    const { d } = faux({ "GET /api/leads/1/step-messages": { statut: 200, corps: [{ stepId: 11, stepOrder: 1, channel: "linkedin", role: "invitation", subject: null, body: "", edited: true, defauts: [] }] } });
    const r = await lireProspects(d, "u1", { prospectId: 1 });
    expect(r.message).toContain("(invitation sans note)");
  });
});

describe("lireProspects : suivi et « À toi de jouer »", () => {
  it("détail : où on en est, puis le fil daté", async () => {
    const { d } = faux({
      "GET /api/leads/2/suivi": { statut: 200, corps: {
        etat: { code: "en_cours", phrase: "Message envoyé le 12 déc. · relance prévue le 17 déc." },
        action: { type: "invitation_acceptee" },
        fil: [
          { type: "envoye", canal: "linkedin", date: "2026-12-10T09:00:00.000Z", role: "invitation", stepId: 11, texte: "", sansNote: true, accepteeLe: "2026-12-11T09:00:00.000Z", conditionAVenir: null },
          { type: "recu", canal: "linkedin", date: "2026-12-13T09:00:00.000Z", role: null, stepId: null, texte: "Happy to chat", sansNote: false, accepteeLe: null, conditionAVenir: null },
          { type: "a_venir", canal: "linkedin", date: "2026-12-17T09:00:00.000Z", dateEstimee: true, role: "relance", stepId: 13, texte: "Relance", sansNote: false, accepteeLe: null, conditionAVenir: null },
        ],
      } },
      "GET /api/leads/2/step-messages": { statut: 200, corps: [{ stepId: 13, stepOrder: 3, channel: "linkedin", role: "relance", subject: null, body: "Relance", edited: false, qualite: "ok", defauts: [] }] },
    });
    const r = await lireProspects(d, "u1", { prospectId: 2 });
    expect(r.message).toContain("## Où on en est\nMessage envoyé le 12 déc. · relance prévue le 17 déc.");
    expect(r.message).toContain("envoyé le 10 déc. · invitation (sans note) · acceptée le 11 déc.");
    expect(r.message).toContain("reçu le 13 déc. · Happy to chat");
    expect(r.message).toContain("prévu le 17 déc. (estimé) · relance (etapeId 13)");
    expect(r.message.indexOf("## Où on en est")).toBeLessThan(r.message.indexOf("## Messages de séquence"));
  });

  it("détail : une réaction à un post se lit comme telle, jamais comme un envoi à venir", async () => {
    const { d } = faux({
      "GET /api/leads/2/suivi": { statut: 200, corps: {
        etat: { code: "en_cours", phrase: "En séquence" }, action: null,
        fil: [
          { type: "reaction", canal: "linkedin", date: "2026-12-12T09:00:00.000Z", role: null, stepId: null, texte: "Notre regard", reaction: { genre: "commentaire", compte: "perso" } },
          { type: "reaction", canal: "linkedin", date: "2026-12-13T09:00:00.000Z", role: null, stepId: null, texte: "", reaction: { genre: "like", compte: "page" } },
        ],
      } },
    });
    const r = await lireProspects(d, "u1", { prospectId: 2 });
    expect(r.message).toContain("- le 12 déc., a commenté un post LinkedIn de l'utilisatrice « Notre regard »");
    expect(r.message).toContain("- le 13 déc., a aimé un post de sa page LinkedIn d'entreprise");
    expect(r.message).not.toContain("etapeId null");
  });

  it("liste d'une campagne : « À toi de jouer » et comptes par état en tête", async () => {
    const { d } = faux({
      "GET /api/prospection/a-faire?campagneId=9": { statut: 200, corps: {
        lignes: [{ type: "a_valider", campagneId: 9, campagneNom: "Angleterre", nombre: 1, prospectIds: [1] }],
        comptes: { 9: { a_valider: 1, prets: 0, en_cours: 1, ont_repondu: 0, termines: 0, ecartes: 0, autres: 0 } },
        etats: { 1: "a_valider", 2: "en_cours" }, salvesEnCours: [], sansCampagne: 0,
      } },
    });
    const r = await lireProspects(d, "u1", { campagneId: 9 });
    expect(r.message).toContain("À toi de jouer : 1 prospect(s) à valider (#1)");
    expect(r.message).toContain("États : à valider 1 · en cours 1");
    expect(r.message.indexOf("À toi de jouer")).toBeLessThan(r.message.indexOf("Lucy"));
  });

  it("sans campagne ni « à faire » : liste inchangée", async () => {
    const { d } = faux();
    const r = await lireProspects(d, "u1", { etape: "connection_sent" });
    expect(r.message).not.toContain("À toi de jouer");
  });
});
