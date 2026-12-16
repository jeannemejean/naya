import { describe, expect, it } from "vitest";
import { noteInvitation } from "../linkedin";
import { memeTexte, sequencesAMettreEnPause, type MessageSortant, type TracesSequence } from "./message-manuel";

const H = (h: number, min = 0) => new Date(Date.UTC(2026, 10, 2, h, min));
const JOUR_AVANT = new Date("2026-10-30T09:00:00Z");
const NAYA = "Bonjour Marc, votre nouvelle boutique rue de Turenne m'a fait m'arrêter. Vous ouvrez la suivante au printemps ?";

const evt = (x: Partial<MessageSortant> = {}): MessageSortant => ({ body: "Salut Marc, ravi de t'avoir croisé hier au salon, on se cale un café ?", sentAt: H(10), ...x });
/** Une séquence active, première étape LinkedIn partie il y a trois jours. */
const traces = (x: Partial<TracesSequence> = {}): TracesSequence => ({
  sequences: [{ leadId: 7, status: "active", enrolledAt: new Date("2026-10-29T09:00:00Z"), delayAnchorAt: null }],
  messages: [{ leadId: 7, canal: "linkedin", messageType: "step_1_message", texte: NAYA, sentAt: JOUR_AVANT, providerMessageId: null }],
  envois: [{ leadId: 7, canal: "linkedin", stepOrder: 1, status: "sent", le: JOUR_AVANT }],
  ...x,
});
const juger = (e = evt(), t = traces(), canal: "linkedin" | "email" = "linkedin", sortants: string[] = []) => sequencesAMettreEnPause(e, canal, t, sortants);

describe("un message écrit à la main", () => {
  it("met la séquence en pause", () => expect(juger()).toEqual([7]));
  it("même avant le premier envoi de Naya", () => expect(juger(evt(), traces({ messages: [], envois: [] }))).toEqual([7]));
  it("même s'il commence comme celui de Naya (« Bonjour Marc »)", () => {
    expect(juger(evt({ body: "Bonjour Marc, merci pour votre accueil hier, je vous envoie la proposition dont on a parlé ce soir." }))).toEqual([7]);
  });
  it("même s'il cite le mail de Naya sous sa réponse", () => {
    expect(juger(evt({ body: `Je complète mon message d'avant-hier avec le lien promis.\n\nLe 30 oct., Jeanne a écrit :\n> ${NAYA}` }))).toEqual([7]);
  });
  it("même s'il reprend un texte préparé que Naya n'a pas encore envoyé", () => {
    // Le texte de l'étape 2 n'est pas dans les traces d'envoi : rien n'est parti de Naya.
    expect(juger(evt({ body: "Je me permets de revenir vers vous au sujet de la boutique de la rue de Turenne." }))).toEqual([7]);
  });
  it("toutes les fiches actives de la même personne", () => {
    const t = traces();
    t.sequences.push({ leadId: 8, status: "active", enrolledAt: null, delayAnchorAt: null }, { leadId: 9, status: "completed", enrolledAt: null, delayAnchorAt: null });
    expect(juger(evt(), t)).toEqual([7, 8]);
  });
});

describe("jamais un envoi de Naya", () => {
  it("le même texte, aux espaces, accents et ponctuation près, des jours plus tard (note relue à l'acceptation)", () => {
    expect(juger(evt({ body: ` ${NAYA.replace(/ /g, "  ").replace("'", "’")}\n`, sentAt: new Date("2026-11-20T09:00:00Z") }))).toEqual([]);
  });
  it("la note d'invitation coupée à 300 caractères", () => {
    const long = `${NAYA} ${"Je travaille avec des maisons comme la vôtre. ".repeat(10)}`;
    const t = traces();
    t.messages[0].texte = long;
    expect(noteInvitation(long).length).toBeLessThanOrEqual(300);
    expect(juger(evt({ body: noteInvitation(long) }), t)).toEqual([]);
  });
  it("son e-mail, avec la signature et le lien de désinscription ajoutés au bas", () => {
    const t = traces({
      messages: [{ leadId: 7, canal: "email", messageType: "step_2", texte: NAYA, sentAt: JOUR_AVANT, providerMessageId: null }],
      envois: [{ leadId: 7, canal: "email", stepOrder: 2, status: "sent", le: JOUR_AVANT }],
    });
    expect(juger(evt({ body: `${NAYA}\n\nJeanne Mejean\nAgence JMD\nSe désinscrire` }), t, "email")).toEqual([]);
  });
  it("un identifiant fournisseur connu, quel que soit le texte", () => {
    const t = traces();
    t.messages[0].providerMessageId = "gm-77";
    expect(juger(evt({ identifiants: ["em-1", "gm-77"] }), t)).toEqual([]);
  });
  it("un mail qui porte l'en-tête de désinscription de Naya", () => {
    expect(juger(evt({ headers: { "list-unsubscribe": "<https://x>" } }), traces(), "email")).toEqual([]);
  });
  it("un envoi en vol, ou parti sans texte journalisé", () => {
    const enVol = traces({ envois: [{ leadId: 7, canal: "linkedin", stepOrder: 2, status: "claimed", le: JOUR_AVANT }] });
    expect(juger(evt(), enVol)).toEqual([]);
    const sansTexte = traces({ messages: [] });
    expect(juger(evt(), sansTexte)).toEqual([]);
  });
  it("un envoi sur ce canal dans les dix minutes, avant ou après", () => {
    for (const le of [H(9, 55), H(10, 5)]) {
      const t = traces();
      t.messages[0].sentAt = le;
      t.envois[0].le = le;
      expect(juger(evt(), t), le.toISOString()).toEqual([]);
    }
  });
  it("une réponse déjà envoyée depuis la boîte de Naya", () => {
    expect(juger(evt({ body: "Avec plaisir, mardi ?" }), traces(), "linkedin", ["Avec plaisir, mardi ?"])).toEqual([]);
  });
  it("l'envoi fait à l'autre fiche de la même personne", () => {
    const t = traces({ messages: [], envois: [] });
    t.messages.push({ leadId: 8, canal: "linkedin", messageType: "step_1_message", texte: NAYA, sentAt: JOUR_AVANT, providerMessageId: null });
    expect(juger(evt({ body: NAYA }), t)).toEqual([]);
  });
  it("un brouillon LinkedIn préparé par Naya, qu'elle envoie elle-même", () => {
    const t = traces();
    t.messages.push({ leadId: 7, canal: "linkedin", messageType: "step_2", texte: "Merci d'avoir accepté, je vous montre ?", sentAt: null, providerMessageId: null });
    expect(juger(evt({ body: "Merci d'avoir accepté, je vous montre ?" }), t)).toEqual([]);
  });
});

describe("dans le doute, rien", () => {
  it("un message sans texte (invitation sans note, message vocal)", () => {
    for (const body of [undefined, "", "  \n", "…"]) expect(juger(evt({ body }))).toEqual([]);
  });
  it("une invitation de Naya sans note ne ressemble à rien : elle ne bloque pas la pause", () => {
    const t = traces();
    t.messages[0].texte = "";
    expect(juger(evt(), t)).toEqual([7]);
  });
  it("un message d'avant la séquence, ou d'avant sa reprise (webhook relivré)", () => {
    const t = traces();
    t.sequences[0].enrolledAt = H(11);
    expect(juger(evt(), t)).toEqual([]);
    const reprise = traces();
    reprise.sequences[0].delayAnchorAt = H(11);
    expect(juger(evt(), reprise)).toEqual([]);
  });
  it("une séquence qui n'est pas active reste comme elle est", () => {
    for (const status of ["awaiting_linkedin", "paused", "completed", "stopped_replied", "unsubscribed", "failed"]) {
      const t = traces();
      t.sequences[0].status = status;
      expect(juger(evt(), t), status).toEqual([]);
    }
  });
});

describe("memeTexte", () => {
  it("par le début, jamais avec un texte vide", () => {
    expect(memeTexte("Merci !", "merci")).toBe(true);
    expect(memeTexte("", "Merci")).toBe(false);
    expect(memeTexte("Bonjour Marc, une idée", "Bonjour Lucie, une idée")).toBe(false);
  });
});
