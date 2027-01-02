import { describe, expect, it } from "vitest";
import { compterFil, etapeDuFil, type ProspectDuFil } from "./etapes";

const MAINTENANT = new Date("2027-01-02T12:00:00Z");
const il_y_a = (jours: number) => new Date(MAINTENANT.getTime() - jours * 86_400_000);
const base: ProspectDuFil = {
  stage: "identified", validatedAt: null, archivedAt: null, test: false, enrichi: true, emailConnu: false, emailCherche: true,
  briefSansRaison: false, messages: 0, messagesEdites: false, redactionPrevue: false, connecte: false,
  sequence: null, attention: null, conversationATraiter: false, linkedinAEnvoyer: false, touche: false, dernierCanal: null,
};
const seq = (o: Partial<NonNullable<ProspectDuFil["sequence"]>> = {}) => ({ status: "active", nextRunAt: il_y_a(-2), lastStepSentAt: null, ...o });
const lire = (o: Partial<ProspectDuFil>, rechercheOuverte = true) => {
  const r = etapeDuFil({ ...base, ...o }, { maintenant: MAINTENANT, rechercheOuverte });
  return r && `${r.etape}/${r.motif}`;
};

describe("Naya prépare", () => {
  it("un profil pas encore lu", () => expect(lire({ enrichi: false, emailCherche: false })).toBe("prepare/profil"));
  it("lu, mais l'adresse e-mail n'est pas encore cherchée", () => {
    expect(lire({ stage: "messages_ready", messages: 3, emailCherche: false })).toBe("prepare/recherche_email");
  });
  it("une personne sans raison d'écrire passe aussi par la recherche avant le tri", () => {
    expect(lire({ briefSansRaison: true, emailCherche: false })).toBe("prepare/recherche_email");
  });
  it("l'adresse déjà connue, ou la recherche fermée pour ce compte, n'attend rien", () => {
    expect(lire({ stage: "messages_ready", messages: 3, emailConnu: true, emailCherche: false })).toBe("a_toi/relire");
    expect(lire({ stage: "messages_ready", messages: 3, emailCherche: false }, false)).toBe("a_toi/relire");
  });
  it("messages en cours d'écriture", () => expect(lire({ redactionPrevue: true })).toBe("prepare/redaction"));
  it("« messages prêts » dont aucun texte n'est encore écrit : Naya l'écrit", () => {
    expect(lire({ stage: "messages_ready", messages: 0 })).toBe("prepare/redaction");
    expect(lire({ stage: "messages_ready", messages: 0, validatedAt: il_y_a(1) })).toBe("a_toi/relire");
  });
  it("messages écrits ailleurs (Claude) sans que Naya ait lu le profil : rien à préparer de plus", () => {
    expect(lire({ stage: "messages_ready", enrichi: false, messages: 5, messagesEdites: true })).toBe("a_toi/relire");
  });
});

describe("À toi", () => {
  it("une réponse passe avant tout, même après « Terminé »", () => {
    expect(lire({ conversationATraiter: true, sequence: seq({ status: "stopped_replied" }) })).toBe("a_toi/reponse");
    expect(lire({ conversationATraiter: true, stage: "no_follow" })).toBe("a_toi/reponse");
  });
  it("un message LinkedIn à envoyer à la main", () => {
    expect(lire({ validatedAt: il_y_a(1), linkedinAEnvoyer: true, sequence: seq({ status: "awaiting_linkedin" }) })).toBe("a_toi/linkedin");
  });
  it("messages prêts", () => expect(lire({ stage: "messages_ready", messages: 3 })).toBe("a_toi/relire"));
  it("validé au téléphone, pas encore programmé", () => {
    expect(lire({ stage: "messages_ready", messages: 3, validatedAt: il_y_a(1) })).toBe("a_toi/relire");
  });
  it("sans raison précise d'écrire : à trier", () => expect(lire({ briefSansRaison: true })).toBe("a_toi/trier"));
  it("« messages prêts » sans aucun message ni raison d'écrire : à trier, rien ne partirait", () => {
    expect(lire({ stage: "messages_ready", briefSansRaison: true })).toBe("a_toi/trier");
  });
  it("un message écrit à la main se passe de raison", () => {
    expect(lire({ stage: "messages_ready", briefSansRaison: true, messages: 2, messagesEdites: true })).toBe("a_toi/relire");
  });
  it("lu, sans message et sans rédaction prévue : ne reste pas coincé chez Naya", () => expect(lire({})).toBe("a_toi/trier"));
  it("programmé, puis validation retirée ou message à corriger", () => {
    expect(lire({ stage: "messages_ready", sequence: seq() })).toBe("a_toi/relire");
    expect(lire({ stage: "messages_ready", validatedAt: il_y_a(1), sequence: seq({ status: "paused" }), attention: "x" })).toBe("a_toi/relire");
  });
});

describe("En route", () => {
  const valide = { stage: "messages_ready", validatedAt: il_y_a(1), messages: 3 };
  it("programmé", () => expect(lire({ ...valide, sequence: seq() })).toBe("en_route/programme"));
  it("invitation partie, pas encore acceptée", () => {
    expect(lire({ ...valide, stage: "connection_sent", touche: true, dernierCanal: "linkedin", sequence: seq({ lastStepSentAt: il_y_a(1) }) })).toBe("en_route/invitation");
  });
  it("un message parti, le suivant viendra", () => {
    expect(lire({ ...valide, stage: "connection_sent", touche: true, dernierCanal: "email", sequence: seq({ lastStepSentAt: il_y_a(1) }) })).toBe("en_route/envoye");
  });
  it("dernier message parti il y a moins d'une semaine : la personne peut encore répondre", () => {
    expect(lire({ ...valide, touche: true, sequence: seq({ status: "completed", lastStepSentAt: il_y_a(3) }) })).toBe("en_route/envoye");
  });
  it("en pause après un premier message", () => {
    expect(lire({ ...valide, stage: "connection_sent", touche: true, attention: "x", sequence: seq({ status: "paused", lastStepSentAt: il_y_a(9) }) })).toBe("en_route/pause");
  });
  it("réponse traitée : la conversation continue", () => {
    expect(lire({ ...valide, stage: "in_discussion", sequence: seq({ status: "stopped_replied" }) })).toBe("en_route/conversation");
  });
  it("contact noté à la main, hors séquence", () => expect(lire({ stage: "connection_sent" })).toBe("en_route/envoye"));
});

describe("Terminé", () => {
  it("écarté", () => expect(lire({ stage: "no_follow" })).toBe("termine/ecarte"));
  it("jamais joint : aucun message n'est parti, même rangé sans suite ensuite", () => {
    expect(lire({ validatedAt: il_y_a(9), sequence: seq({ status: "failed" }) })).toBe("termine/jamais_joint");
    expect(lire({ stage: "no_follow", sequence: seq({ status: "failed" }) })).toBe("termine/jamais_joint");
  });
  it("séquence finie sans qu'un seul message soit parti : jamais joint, pas « sans réponse »", () => {
    expect(lire({ sequence: seq({ status: "completed", lastStepSentAt: null }) })).toBe("termine/jamais_joint");
    expect(lire({ sequence: seq({ status: "completed", lastStepSentAt: il_y_a(9) }) })).toBe("termine/jamais_joint");
  });
  it("adresse refusée : rien n'est arrivé", () => expect(lire({ sequence: seq({ status: "bounced" }) })).toBe("termine/jamais_joint"));
  it("sans réponse, une semaine après le dernier message", () => {
    expect(lire({ touche: true, sequence: seq({ status: "completed", lastStepSentAt: il_y_a(8) }) })).toBe("termine/sans_reponse");
  });
  it("écarté après avoir reçu des messages", () => {
    expect(lire({ stage: "no_follow", touche: true, sequence: seq({ status: "paused", lastStepSentAt: il_y_a(8) }) })).toBe("termine/ecarte");
  });
  it("signé, désinscrit", () => {
    expect(lire({ stage: "signed" })).toBe("termine/signe");
    expect(lire({ sequence: seq({ status: "unsubscribed" }) })).toBe("termine/desinscrit");
  });
});

it("ni les fiches archivées ni les prospects test n'ont d'étape", () => {
  expect(lire({ archivedAt: il_y_a(1) })).toBeNull();
  expect(lire({ test: true })).toBeNull();
});

it("compte par campagne, et détaille « À toi »", () => {
  const p = (campagneId: number, etape: any, motif: any) => ({ campagneId, etape, motif });
  expect(compterFil([p(1, "a_toi", "relire"), p(1, "a_toi", "trier"), p(1, "en_route", "programme"), p(2, "prepare", "profil")])).toEqual({
    1: { prepare: 0, a_toi: 2, en_route: 1, termine: 0, reponse: 0, linkedin: 0, relire: 1, trier: 1 },
    2: { prepare: 1, a_toi: 0, en_route: 0, termine: 0, reponse: 0, linkedin: 0, relire: 0, trier: 0 },
  });
});

describe("validée avant que son adresse soit cherchée", () => {
  it("n'attend pas une recherche que Naya ne fera pas", () => {
    const p = {
      stage: "messages_ready", validatedAt: new Date("2027-01-01"), archivedAt: null, test: false, enrichi: true, emailConnu: false, emailCherche: false,
      briefSansRaison: false, messages: 3, messagesEdites: false, redactionPrevue: false, connecte: false, sequence: null, attention: null,
      conversationATraiter: false, linkedinAEnvoyer: false, touche: false, dernierCanal: null,
    } as ProspectDuFil;
    expect(etapeDuFil(p, { maintenant: new Date("2027-01-02"), rechercheOuverte: true })).toEqual({ etape: "a_toi", motif: "relire" });
  });
});
