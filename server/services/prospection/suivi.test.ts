import { describe, it, expect } from "vitest";
import { construireSuivi, type EntreeSuivi } from "./suivi";

const J = (j: number, h = 9) => new Date(Date.UTC(2026, 11, j, h, 0, 0));

const STEPS: EntreeSuivi["steps"] = [
  { id: 11, stepOrder: 1, channel: "linkedin", delayDays: 0, condition: "always", role: "invitation" },
  { id: 12, stepOrder: 2, channel: "linkedin", delayDays: 1, condition: "if_invite_accepted", role: "premier_message" },
  { id: 13, stepOrder: 3, channel: "linkedin", delayDays: 5, condition: "if_invite_accepted", role: "relance" },
  { id: 14, stepOrder: 4, channel: "email", delayDays: 7, condition: "if_invite_not_accepted", role: "email_ouverture" },
];

function entree(p: Partial<EntreeSuivi> & { lead?: Partial<EntreeSuivi["lead"]> } = {}): EntreeSuivi {
  return {
    steps: STEPS,
    etat: null,
    envois: [],
    messages: [],
    aVenir: [
      { stepId: 11, subject: null, body: "Hello Sam, note", edited: false, qualite: "ok" },
      { stepId: 12, subject: null, body: "Merci d'avoir accepté", edited: false, qualite: "ok" },
    ],
    conversations: [],
    maintenant: J(14),
    ...p,
    lead: { id: 1, stage: "messages_ready", validatedAt: null, linkedinConnectedAt: null, archivedAt: null, ...(p.lead ?? {}) },
  };
}

const enSequence = (currentStep: number, nextRunAt: Date | null, status = "active") =>
  ({ status, currentStep, nextRunAt, lastStepSentAt: J(10), repliedAt: null });

describe("à valider", () => {
  it("pas encore contacté : action valider, messages à venir", () => {
    const s = construireSuivi(entree());
    expect(s.etat).toEqual({ code: "a_valider", phrase: "Ses messages sont prêts. Il reste à les relire." });
    expect(s.action).toEqual({ type: "valider" });
    expect(s.fil.filter((e) => e.type === "a_venir").map((e) => e.stepId)).toContain(11);
    expect(s.fil.find((e) => e.stepId === 12)?.texte).toBe("Merci d'avoir accepté");
  });
});

describe("remarques du contrôle qualité", () => {
  it("la fiche reçoit les raisons de chaque message à venir, pas seulement son statut", () => {
    const defauts = [{ code: "objet", raison: "Objet trop long." }];
    const s = construireSuivi(entree({ aVenir: [{ stepId: 11, subject: null, body: "Hello", edited: false, qualite: "a_revoir", defauts }] }));
    expect(s.fil.find((e) => e.stepId === 11)?.defauts).toEqual(defauts);
    expect(s.fil.find((e) => e.stepId === 12)?.defauts).toEqual([]);
  });
});

describe("invitation sans note", () => {
  it("un corps vide est une invitation sans note, pas un message manquant", () => {
    const s = construireSuivi(entree({ aVenir: [{ stepId: 11, subject: null, body: "", edited: true, qualite: "ok" }] }));
    expect(s.fil.find((e) => e.stepId === 11)).toMatchObject({ type: "a_venir", sansNote: true, texte: "" });
  });
  it("un corps pas encore rédigé n'est pas « sans note »", () => {
    const s = construireSuivi(entree({ aVenir: [] }));
    expect(s.fil.find((e) => e.stepId === 11)).toMatchObject({ sansNote: false, texte: "" });
  });
});

describe("envoyé, texte parti", () => {
  it("montre le texte réellement envoyé, jamais le brouillon", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connection_sent" },
      etat: enSequence(1, J(15)),
      envois: [{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) }],
      messages: [{ id: 50, messageType: "step_1_invite", subject: null, body: "Hello", sentAt: J(10) }],
      aVenir: [{ stepId: 11, subject: null, body: "Brouillon", edited: false, qualite: "ok" }],
    }));
    const inv = s.fil.find((e) => e.stepId === 11)!;
    expect(inv).toMatchObject({ type: "envoye", texte: "Hello", date: J(10).toISOString(), dateEstimee: false });
  });
});

describe("claimed", () => {
  it("une étape réservée sans date d'envoi est « envoi en cours »", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connected", linkedinConnectedAt: J(11) },
      etat: enSequence(1, J(12)),
      envois: [
        { stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) },
        { stepOrder: 2, channel: "linkedin", status: "claimed", sentAt: null },
      ],
    }));
    expect(s.fil.find((e) => e.stepId === 12)?.type).toBe("envoi_en_cours");
  });
});

describe("acceptée", () => {
  it("date d'acceptation sur l'invitation, branche « non acceptée » retirée", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connected", linkedinConnectedAt: J(11) },
      etat: enSequence(1, J(12)),
      envois: [{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) }],
    }));
    expect(s.fil.find((e) => e.stepId === 11)?.accepteeLe).toBe(J(11).toISOString());
    expect(s.fil.some((e) => e.stepId === 14)).toBe(false);
    expect(s.fil.find((e) => e.stepId === 12)?.conditionAVenir).toBeNull();
  });
});

describe("branches", () => {
  it("rien de tranché : les deux branches à venir, marquées", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connection_sent" },
      etat: enSequence(1, J(15)),
      envois: [{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) }],
    }));
    expect(s.fil.find((e) => e.stepId === 12)?.conditionAVenir).toBe("si_acceptee");
    expect(s.fil.find((e) => e.stepId === 14)?.conditionAVenir).toBe("si_non_acceptee");
    expect(s.etat).toEqual({ code: "invitation_envoyee", phrase: "Invitation envoyée le 10 déc., en attente d'acceptation" });
  });
});

describe("dates à venir", () => {
  it("la prochaine prend nextRunAt, la suivante s'ajoute son délai ; toutes estimées", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connected", linkedinConnectedAt: J(11) },
      etat: enSequence(2, J(17)),
      envois: [
        { stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) },
        { stepOrder: 2, channel: "linkedin", status: "sent", sentAt: J(12) },
      ],
      messages: [{ id: 51, messageType: "step_2", subject: null, body: "Message", sentAt: J(12) }],
      steps: [...STEPS.slice(0, 3), { id: 15, stepOrder: 4, channel: "linkedin", delayDays: 7, condition: "if_invite_accepted", role: "cloture" }],
    }));
    expect(s.fil.find((e) => e.stepId === 13)).toMatchObject({ date: J(17).toISOString(), dateEstimee: true });
    expect(s.fil.find((e) => e.stepId === 15)).toMatchObject({ date: J(24).toISOString(), dateEstimee: true });
    expect(s.etat).toEqual({ code: "en_cours", phrase: "Message envoyé le 12 déc. · relance prévue le 17 déc." });
  });
});

describe("réponse", () => {
  it("message reçu dans le fil, action répondre, séquence arrêtée", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "in_discussion", linkedinConnectedAt: J(11) },
      etat: { ...enSequence(2, null, "stopped_replied"), repliedAt: J(13) },
      envois: [
        { stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) },
        { stepOrder: 2, channel: "linkedin", status: "sent", sentAt: J(12) },
      ],
      messages: [{ id: 51, messageType: "step_2", subject: null, body: "Message", sentAt: J(12) }],
      conversations: [{ id: 7, channel: "linkedin", statut: "a_traiter", messages: [
        { sens: "sortant", nature: "nous", subject: null, body: "Message", sentAt: J(12) },
        { sens: "entrant", nature: "reponse", subject: null, body: "Happy to chat", sentAt: J(13) },
      ] }],
    }));
    const recus = s.fil.filter((e) => e.type === "recu");
    expect(recus).toHaveLength(1);
    expect(recus[0]).toMatchObject({ texte: "Happy to chat", date: J(13).toISOString() });
    expect(s.fil.filter((e) => e.type === "sortant")).toHaveLength(0); // déjà dans le fil comme envoi
    expect(s.action).toEqual({ type: "repondre", conversationId: 7 });
    expect(s.etat).toEqual({ code: "a_repondu", phrase: "A répondu le 13 déc. · séquence arrêtée" });
    expect(s.fil.some((e) => e.type === "a_venir")).toBe(false);
  });
});

describe("linkedin à la main", () => {
  it("le brouillon attend : action sur l'étape", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connected", linkedinConnectedAt: J(11) },
      etat: { ...enSequence(1, null, "awaiting_linkedin") },
      envois: [
        { stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) },
        { stepOrder: 2, channel: "linkedin", status: "draft", sentAt: null },
      ],
      messages: [{ id: 52, messageType: "step_2", subject: null, body: "À envoyer", sentAt: null }],
    }));
    const e = s.fil.find((x) => x.stepId === 12)!;
    expect(e).toMatchObject({ type: "a_venir", texte: "À envoyer", action: { type: "linkedin_a_envoyer", outreachMessageId: 52 } });
    expect(s.action).toEqual({ type: "linkedin_a_envoyer", outreachMessageId: 52 });
  });
});

describe("ordre", () => {
  it("par date, les éléments sans date à la fin dans l'ordre des étapes", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connection_sent" },
      etat: enSequence(1, null, "paused"),
      envois: [{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) }],
    }));
    expect(s.fil.map((e) => e.stepId)).toEqual([11, 12, 13, 14]);
    expect(s.fil[1].date).toBeNull();
  });
});

describe("invitation sans retour", () => {
  it("propose « elle a accepté » sur l'invitation", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connection_sent" },
      etat: enSequence(1, J(15)),
      envois: [{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) }],
    }));
    expect(s.action).toEqual({ type: "invitation_acceptee" });
    expect(s.fil.find((e) => e.stepId === 11)?.action).toEqual({ type: "invitation_acceptee" });
  });
});

describe("écarté", () => {
  it("rien ne part, aucune action", () => {
    const s = construireSuivi(entree({ lead: { stage: "no_follow" } }));
    expect(s.etat).toEqual({ code: "ecarte", phrase: "Cette personne est écartée. Plus aucun message ne part." });
    expect(s.action).toBeNull();
    expect(s.fil.some((e) => e.type === "a_venir")).toBe(false);
  });
});

describe("autres états", () => {
  it("validé pas encore inscrit : prêt", () => {
    expect(construireSuivi(entree({ lead: { validatedAt: J(9) } })).etat).toEqual({ code: "pret", phrase: "Ses messages sont validés. Il reste à programmer l'envoi." });
  });
  it("hors séquence", () => {
    expect(construireSuivi(entree({ lead: { stage: "connected" }, aVenir: [] })).etat).toEqual({ code: "hors_sequence", phrase: "Pas encore en séquence" });
  });
  it("retenu à cause d'un salon : la phrase dit la vraie raison", () => {
    const attention = "Tu ne vas plus à Who's Next et ce message l'annonce encore : rien n'est envoyé. Corrige-le, puis valide-le à nouveau.";
    const s = construireSuivi(entree({ etat: enSequence(0, null, "paused"), lead: { enrichedProfile: { nayaSequence: { tropProcheConsecutifs: 0, stepId: 11, attention } } } as any }));
    expect(s.etat).toEqual({ code: "retenu", phrase: attention });
    expect(s.action).toEqual({ type: "valider" });
  });
  it("en séquence mais plus validé : retenu, action valider", () => {
    const s = construireSuivi(entree({ etat: enSequence(0, J(15)) }));
    expect(s.etat.code).toBe("retenu");
    expect(s.action).toEqual({ type: "valider" });
  });
  it("séquence terminée", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "followup2_sent" },
      etat: { ...enSequence(3, null, "completed"), lastStepSentAt: J(20) },
      envois: [{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) }],
    }));
    expect(s.etat).toEqual({ code: "termine", phrase: "Tout est parti, sans réponse. Le dernier message date du 20 déc." });
  });
});

describe("jamais joint", () => {
  it("rien n'est arrivé : ce n'est pas une absence de réponse", () => {
    const s = construireSuivi(entree({ lead: { validatedAt: J(9), stage: "messages_ready" }, etat: { ...enSequence(1, null, "failed"), lastStepSentAt: null } }));
    expect(s.etat).toEqual({ code: "termine", phrase: "Aucun message ne lui est arrivé." });
  });
  it("séquence finie sans rien envoyer : jamais joint aussi", () => {
    const s = construireSuivi(entree({ lead: { validatedAt: J(9), stage: "messages_ready" }, etat: { ...enSequence(3, null, "completed"), lastStepSentAt: null } }));
    expect(s.etat).toEqual({ code: "termine", phrase: "Aucun message ne lui est arrivé." });
  });
  it("un e-mail revenu à l'envoyeur se dit refusé, et ne compte pas comme un message reçu", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connection_sent" }, etat: enSequence(1, null, "bounced"),
      envois: [{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) }],
      messages: [{ id: 50, messageType: "step_1_invite", subject: null, body: "Hello", sentAt: J(10), bouncedAt: J(10) }],
    }));
    expect(s.etat.phrase).toBe("Aucun message ne lui est arrivé.");
    expect(s.fil.find((e) => e.stepId === 11)).toMatchObject({ type: "envoye", refuse: true });
  });
});

describe("désinscrite", () => {
  it("se dit, au lieu de « sans réponse »", () => {
    const s = construireSuivi(entree({ lead: { validatedAt: J(9), stage: "connection_sent" }, etat: enSequence(1, null, "unsubscribed") }));
    expect(s.etat.phrase).toBe("Cette personne s'est désinscrite. Plus aucun message ne part.");
  });
});

describe("rajoutée après un premier passage", () => {
  it("ce qui lui a déjà été écrit reste dans le fil, avec les messages à venir", () => {
    const s = construireSuivi(entree({
      lead: { stage: "messages_ready" }, etat: null, envois: [],
      messages: [{ id: 50, messageType: "step_2", subject: "Bath", body: "Un premier essai", sentAt: J(2), platform: "email" }],
    }));
    expect(s.fil[0]).toMatchObject({ type: "envoye", canal: "email", texte: "Un premier essai", sujet: "Bath", stepId: null, date: J(2).toISOString() });
    expect(s.fil.filter((e) => e.type === "a_venir").map((e) => e.stepId)).toContain(12);
  });
});

describe("pause", () => {
  it("une séquence en pause le dit", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connected", linkedinConnectedAt: J(11) },
      etat: { ...enSequence(2, null, "paused") },
      envois: [
        { stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) },
        { stepOrder: 2, channel: "linkedin", status: "sent", sentAt: J(12) },
      ],
      messages: [{ id: 51, messageType: "step_2", subject: null, body: "Message", sentAt: J(12) }],
    }));
    expect(s.etat).toEqual({ code: "en_cours", phrase: "Message envoyé le 12 déc. · séquence en pause" });
  });
});

describe("revue finale", () => {
  it("validé mais sorti de « messages prêts » : pas « prêt »", () => {
    expect(construireSuivi(entree({ lead: { validatedAt: J(9), stage: "connected" } })).etat.code).toBe("hors_sequence");
  });
  it("invitation envoyée en attente : la branche « si acceptée » n'a pas de date (le délai part de l'acceptation)", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connection_sent" },
      etat: enSequence(1, J(24)),
      envois: [{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) }],
    }));
    expect(s.fil.find((e) => e.stepId === 12)).toMatchObject({ date: null, conditionAVenir: "si_acceptee" });
    expect(s.fil.find((e) => e.stepId === 14)).toMatchObject({ date: J(24).toISOString(), conditionAVenir: "si_non_acceptee" });
  });
  it("un envoi en cours sans date reste avant les étapes à venir", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connected", linkedinConnectedAt: J(11) },
      etat: enSequence(1, J(15)),
      envois: [
        { stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) },
        { stepOrder: 2, channel: "linkedin", status: "claimed", sentAt: null },
      ],
    }));
    const types = s.fil.map((e) => e.type);
    expect(types.indexOf("envoi_en_cours")).toBeLessThan(types.indexOf("a_venir"));
  });
});

describe("en préparation", () => {
  it("identifié : la phrase dit que Naya le prépare", () => {
    expect(construireSuivi(entree({ lead: { stage: "identified" }, aVenir: [] })).etat).toEqual({ code: "hors_sequence", phrase: "Naya lit son profil et prépare ses messages." });
  });
});

describe("réactions à ses posts", () => {
  const reactions: EntreeSuivi["reactions"] = [
    { genre: "commentaire", compte: "perso", reseau: "linkedin", le: J(12), texte: "Notre  regard\nsur la saison", idee: "la saison" },
    { genre: "like", compte: "instagram", reseau: "instagram", le: J(8), texte: null, idee: "les coulisses" },
  ];
  const envoyee = { lead: { validatedAt: J(9), stage: "connection_sent" }, etat: enSequence(1, J(24)), envois: [{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) }] };

  it("prennent leur place dans le fil, à leur date", () => {
    const s = construireSuivi(entree({ ...envoyee, reactions }));
    expect(s.fil.slice(0, 3).map((e) => [e.type, e.date?.slice(0, 10)])).toEqual([["reaction", "2026-12-08"], ["envoye", "2026-12-10"], ["reaction", "2026-12-12"]]);
    expect(s.fil[2]).toMatchObject({ canal: "linkedin", texte: "Notre regard sur la saison", reaction: { genre: "commentaire", compte: "perso" }, action: null });
    // Sans le texte du post, son idée.
    expect(s.fil[0]).toMatchObject({ canal: "instagram", texte: "les coulisses", reaction: { genre: "like", compte: "instagram" } });
  });
  it("ne changent ni l'état, ni l'action", () => {
    const sans = construireSuivi(entree(envoyee));
    const avec = construireSuivi(entree({ ...envoyee, reactions }));
    expect(avec.etat).toEqual(sans.etat);
    expect(avec.action).toEqual(sans.action);
  });
  it("un long post est coupé", () => {
    const s = construireSuivi(entree({ reactions: [{ genre: "like", compte: "perso", reseau: "linkedin", le: J(12), texte: "a".repeat(400), idee: null }] }));
    expect(s.fil.find((e) => e.type === "reaction")!.texte).toHaveLength(140);
  });
});

describe("séquence en pause : la fiche dit pourquoi", () => {
  const raison = "Tu as écrit toi-même à ce prospect : séquence en pause.";
  const enPause = (attention: string | null, plus: any = {}) => construireSuivi(entree({
    lead: { validatedAt: J(9), stage: "connection_sent", enrichedProfile: { nayaSequence: { attention } }, ...plus },
    etat: enSequence(1, null, "paused"),
    envois: [{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: J(10) }],
  }));
  it("la raison remplace la phrase, même invitation encore en attente", () => {
    expect(enPause(raison).etat.phrase).toBe(raison);
    expect(enPause(raison, { linkedinConnectedAt: J(11) }).etat.phrase).toBe(raison);
  });
  it("sans raison notée, la phrase d'avant", () => {
    expect(enPause(null, { linkedinConnectedAt: J(11) }).etat.phrase).toBe("Invitation envoyée le 10 déc. · séquence en pause");
  });
  it("une vieille raison ne parle plus quand la séquence tourne", () => {
    const s = construireSuivi(entree({
      lead: { validatedAt: J(9), stage: "connection_sent", enrichedProfile: { nayaSequence: { attention: raison } } }, etat: enSequence(1, J(15)),
    }));
    expect(s.etat.phrase).not.toBe(raison);
  });
});

describe("suite envoyée à la main", () => {
  it("rejoint le fil sur son canal, sans toucher à l'état", () => {
    const s = construireSuivi(entree({
      etat: enSequence(4, null, "completed"),
      messages: [{ id: 9, messageType: "suite", subject: null, body: "Bonjour Sam, je vous écris ici.", sentAt: J(13), platform: "instagram" }],
    }));
    expect(s.fil.filter((e) => e.type === "sortant")).toEqual([expect.objectContaining({ canal: "instagram", texte: "Bonjour Sam, je vous écris ici.", date: J(13).toISOString() })]);
    expect(s.etat.code).toBe("termine");
  });
  it("le même message relevé ensuite dans la boîte n'apparaît pas deux fois", () => {
    const s = construireSuivi(entree({
      etat: enSequence(4, null, "completed"),
      messages: [{ id: 9, messageType: "suite", subject: null, body: "Bonjour Sam", sentAt: J(13), platform: "email" }],
      conversations: [{ id: 1, channel: "email", statut: "traitee", messages: [{ sens: "sortant", nature: "nous", subject: null, body: " Bonjour  Sam ", sentAt: J(13, 10) }] }],
    }));
    expect(s.fil.filter((e) => e.type === "sortant")).toHaveLength(1);
  });
});
