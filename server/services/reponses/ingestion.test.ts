import { describe, it, expect, vi } from "vitest";
import { traiterEvenement, normaliser, adressesPropresDepuis, marquerDernierMessageRepondu, noterTonalite, type DepsIngestion, type EvenementNormalise } from "./ingestion";
import { RAISON_ECRIT_TOI_MEME, sequencesAMettreEnPause } from "./message-manuel";
import { corpsEmailGmail } from "../prospection-sender";
import { planAcceptance } from "../sequence-signals";

const NOW = new Date("2026-11-02T10:00:00Z");

/** Base en mémoire : juste assez pour observer les effets de traiterEvenement. */
function fausseBase() {
  const lead: any = { id: 7, userId: "u1", projectId: 3, name: "Marc Dupont", company: "Acme", stage: "connection_sent", linkedinProviderId: "ACo-marc", linkedinConnectedAt: null, email: "marc@acme.fr" };
  const db = {
    leads: new Map<number, any>([[7, lead]]),
    state: { leadId: 7, status: "active", currentStep: 1, nextRunAt: new Date("2026-11-03T08:00:00Z"), delayAnchorAt: null } as any,
    conversations: [] as any[],
    messages: [] as any[],
    tasks: [] as any[],
    outreach: [{ id: 50, leadId: 7, sentAt: new Date("2026-10-30T09:00:00Z"), responseReceived: false, responseDate: null }] as any[],
    brouillonsSupprimes: 0,
    feedback: 0,
    deconnexions: [] as any[],
    reconnexions: [] as any[],
    suivis: [] as any[],
    ecrituresEtat: [] as any[],
  };
  const deps: DepsIngestion = {
    now: () => NOW,
    compteParId: vi.fn(async (id: string) => (id === "acc-li" ? { userId: "u1", projectId: null, canal: "linkedin" as const }
      : id === "acc-gm" ? { userId: "u1", projectId: null, canal: "email" as const } : null)),
    leadParFil: vi.fn(async (_u: string, ids: string[]) => (db.conversations.some((c) => ids.includes(c.providerChatId)) ? 7 : null)),
    leadParProviderId: vi.fn(async (_u: string, p: string) => (p === "ACo-marc" ? 7 : null)),
    leadParPublicId: vi.fn(async () => null),
    leadContacteParEmail: vi.fn(async (_u: string, e: string) => (e === "marc@acme.fr" ? 7 : null)),
    getLead: vi.fn(async (id: number) => db.leads.get(id)),
    updateLead: vi.fn(async (id: number, _u: string, p: any) => { Object.assign(db.leads.get(id), p); }),
    messageExiste: vi.fn(async (pm: string) => db.messages.some((m) => m.providerMessageId === pm)),
    getConversation: vi.fn(async (leadId: number, channel: string) => db.conversations.find((c) => c.leadId === leadId && c.channel === channel)),
    updateConversation: vi.fn(async (id: number, p: any) => { Object.assign(db.conversations.find((c) => c.id === id), p); }),
    ajouterMessage: vi.fn(async (row: any) => {
      if (db.messages.some((m) => m.providerMessageId === row.providerMessageId)) return false;
      db.messages.push(row); return true;
    }),
    dernierEntrantAt: vi.fn(async (cid: number) => {
      const d = db.messages.filter((m) => m.conversationId === cid && m.sens === "entrant").map((m) => m.sentAt.getTime());
      return d.length ? new Date(Math.max(...d)) : null;
    }),
    // Transaction simulée : même contrat que storage.enregistrerEntrantInbox.
    enregistrerEntrant: vi.fn(async (row: any, msg: any, plan: any) => {
      let c = db.conversations.find((x) => x.leadId === row.leadId && x.channel === row.channel);
      if (!c) { c = { id: db.conversations.length + 1, taskId: null, etatAvantReponse: null, ...row }; db.conversations.push(c); }
      if (db.messages.some((m) => m.providerMessageId === msg.providerMessageId)) return null;
      db.messages.push({ ...msg, conversationId: c.id });
      const p = plan(db.state ? { ...db.state } : undefined, { ...c });
      if (p.state) { db.ecrituresEtat.push(p.state); if (db.state.status !== "unsubscribed") Object.assign(db.state, p.state); }
      Object.assign(c, p.conv);
      return { ...c };
    }),
    attacherTache: vi.fn(async (cid: number, ancien: number | null, nouveau: number) => {
      const c = db.conversations.find((x) => x.id === cid);
      if ((c.taskId ?? null) !== ancien) return false;
      c.taskId = nouveau; return true;
    }),
    supprimerTache: vi.fn(async (id: number) => { db.tasks = db.tasks.filter((t) => t.id !== id); }),
    supprimerBrouillonsLinkedIn: vi.fn(async () => { db.brouillonsSupprimes++; }),
    dernierMessageEnvoye: vi.fn(async () => db.outreach[0]),
    collegues: vi.fn(async () => [] as number[]),
    suspendreSequence: vi.fn(async () => undefined),
    updateOutreachMessage: vi.fn(async (id: number, p: any) => { Object.assign(db.outreach.find((o) => o.id === id), p); }),
    getTask: vi.fn(async (id: number) => db.tasks.find((t) => t.id === id)),
    createTask: vi.fn(async (t: any) => { const row = { id: 100 + db.tasks.length, completed: false, archivedAt: null, ...t }; db.tasks.push(row); return row; }),
    completeTask: vi.fn(async (id: number) => { db.tasks.find((t) => t.id === id).completed = true; }),
    markFeedbackReplied: vi.fn(async () => { db.feedback++; }),
    classerTonalite: vi.fn(async () => "positive" as const),
    setLeadLinkedinConnected: vi.fn(async (leadId: number, at: Date) => {
      const l = db.leads.get(leadId);
      l.linkedinConnectedAt = planAcceptance(l.linkedinConnectedAt, at, db.state.status, NOW).linkedinConnectedAt;
    }),
    marquerSuivi: vi.fn(async (...a: any[]) => { db.suivis.push(a); }),
    deconnecterCompte: vi.fn(async (c: any, at: Date) => { db.deconnexions.push({ ...c, at }); }),
    reconnecterCompte: vi.fn(async (c: any) => { db.reconnexions.push({ ...c }); }),
    fuseau: vi.fn(async () => "Europe/Paris"),
    messagesConversation: vi.fn(async (cid: number) => db.messages.filter((m) => m.conversationId === cid)),
    adressesPropres: vi.fn(async () => ["jeanne@gmail.com"]),
  };
  return { db, deps, lead };
}

const reponseLinkedIn = (over: Partial<EvenementNormalise> = {}): EvenementNormalise => ({
  kind: "message", accountId: "acc-li", providerMessageId: "msg-1", chatId: "chat-1", fromSelf: false,
  senderProviderId: "ACo-marc", body: "Avec plaisir, on s'appelle jeudi ?", sentAt: new Date("2026-11-02T09:30:00Z"), ...over,
});

describe("traiterEvenement — vraie réponse", () => {
  it("répondeur parti quatre secondes après notre envoi : la séquence attend son retour, rien à traiter", async () => {
    const { db, deps } = fausseBase();
    db.outreach[0] = { ...db.outreach[0], sentAt: new Date("2026-11-02T09:29:56Z") };
    await traiterEvenement(reponseLinkedIn({ body: "Hi, I'm out of office, back on Monday 9th November." }), deps);
    expect(db.conversations[0].statut).toBe("traitee");
    expect(deps.classerTonalite).not.toHaveBeenCalled();
  });

  it("réponse LinkedIn : arrêt, conversation à traiter, tâche, stade, feedback", async () => {
    const { db, deps, lead } = fausseBase();
    await traiterEvenement(reponseLinkedIn(), deps);

    expect(db.state.status).toBe("stopped_replied");
    expect(db.state.repliedAt).toEqual(new Date("2026-11-02T09:30:00Z"));
    expect(db.state.nextRunAt).toBeNull();
    expect(db.brouillonsSupprimes).toBe(1);
    expect(db.outreach[0]).toMatchObject({ responseReceived: true, responseDate: new Date("2026-11-02T09:30:00Z") });
    expect(lead.stage).toBe("in_discussion");
    expect(db.feedback).toBe(1);

    expect(db.conversations).toHaveLength(1);
    const conv = db.conversations[0];
    expect(conv).toMatchObject({ leadId: 7, channel: "linkedin", statut: "a_traiter", nonLu: true, providerChatId: "chat-1", unipileAccountId: "acc-li" });
    expect(conv.etatAvantReponse).toMatchObject({ status: "active", currentStep: 1 });
    expect(db.messages).toEqual([expect.objectContaining({ providerMessageId: "msg-1", sens: "entrant", nature: "reponse", conversationId: conv.id })]);

    expect(db.tasks).toHaveLength(1);
    expect(db.tasks[0]).toMatchObject({
      userId: "u1", title: "Répondre à Marc Dupont (Acme) — LinkedIn", type: "outreach", category: "conversion",
      leadId: 7, projectId: 3, scheduledDate: "2026-11-02", estimatedDuration: 10, source: "reponse_prospect",
      actionData: { lien: `/outreach?onglet=reponses&conversation=${conv.id}` },
    });
    expect(conv.taskId).toBe(db.tasks[0].id);
  });

  it("suites : le sens de chaque réponse est noté, la relance prévue retirée ; rien hors du fil", async () => {
    const { db, deps } = fausseBase();
    deps.ecrireSuite = vi.fn(async () => {});
    deps.archiverSuites = vi.fn(async () => {});
    deps.suitesActives = () => true;
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(deps.archiverSuites).toHaveBeenCalledWith("u1", 7);
    expect(deps.ecrireSuite).toHaveBeenLastCalledWith(db.conversations[0].id, { le: "2026-11-02T09:30:00.000Z", tonalite: "positive" });
    (deps.classerTonalite as any).mockResolvedValueOnce("negative");
    await traiterEvenement(reponseLinkedIn({ providerMessageId: "msg-2", sentAt: new Date("2026-11-03T09:30:00Z") }), deps);
    expect(deps.ecrireSuite).toHaveBeenLastCalledWith(db.conversations[0].id, { le: "2026-11-03T09:30:00.000Z", tonalite: "negative" });
    expect(db.outreach[0].reponseTonalite).toBe("positive"); // les statistiques restent sur la première
    deps.suitesActives = () => false;
    await traiterEvenement(reponseLinkedIn({ providerMessageId: "msg-3", sentAt: new Date("2026-11-04T09:30:00Z") }), deps);
    expect(deps.ecrireSuite).toHaveBeenCalledTimes(2);
  });

  it("le prospect répond de ne plus lui écrire : tout ce qui était prévu pour lui est retiré, proposition comprise", async () => {
    const { db, deps } = fausseBase();
    deps.archiverSuites = vi.fn(async () => {});
    deps.archiverTaches = vi.fn(async () => {});
    await traiterEvenement(reponseLinkedIn({ body: "STOP, ne m'écrivez plus, désinscrivez-moi." }), deps);
    expect(db.state.status).toBe("unsubscribed");
    expect(deps.archiverTaches).toHaveBeenCalledExactlyOnceWith("u1", 7);
  });

  it("R13 : l'état d'avant garde le stade d'avant (s'il est déplacé) et l'instant de la réponse", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(db.conversations[0].etatAvantReponse).toMatchObject({
      stageAvant: "connection_sent", repondueLe: "2026-11-02T09:30:00.000Z",
    });
  });

  it("R13 : stade non déplacé (déjà en discussion ou plus loin) → pas de stageAvant", async () => {
    const { db, deps, lead } = fausseBase();
    lead.stage = "proposal_sent";
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(db.conversations[0].etatAvantReponse.stageAvant).toBeUndefined();
    expect(lead.stage).toBe("proposal_sent");
  });

  it("même événement deux fois : une tâche, un message", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn(), deps);
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(db.tasks).toHaveLength(1);
    expect(db.messages).toHaveLength(1);
    expect(db.feedback).toBe(1);
  });

  it("deuxième réponse avant que Jeanne réponde : pas de seconde tâche, état d'avant gardé", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn(), deps);
    await traiterEvenement(reponseLinkedIn({ providerMessageId: "msg-2", body: "Ou vendredi ?", sentAt: new Date("2026-11-02T09:40:00Z") }), deps);
    expect(db.tasks).toHaveLength(1);
    expect(db.messages).toHaveLength(2);
    expect(db.conversations[0].etatAvantReponse).toMatchObject({ status: "active" });
    expect(db.state.repliedAt).toEqual(new Date("2026-11-02T09:30:00Z"));
  });

  it("une nouvelle réponse après une tâche cochée en recrée une", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn(), deps);
    db.tasks[0].completed = true;
    await traiterEvenement(reponseLinkedIn({ providerMessageId: "msg-2", sentAt: new Date("2026-11-02T11:00:00Z") }), deps);
    expect(db.tasks).toHaveLength(2);
    expect(db.conversations[0].taskId).toBe(db.tasks[1].id);
  });

  it("« stop » : en plus, désinscrit", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn({ body: "Stop" }), deps);
    expect(db.state.status).toBe("unsubscribed");
    expect(db.tasks).toHaveLength(1);
  });

  it("stade jamais reculé, no_follow jamais touché", async () => {
    for (const stage of ["proposal_sent", "signed", "no_follow", "in_discussion"]) {
      const { deps, lead } = fausseBase();
      lead.stage = stage;
      await traiterEvenement(reponseLinkedIn(), deps);
      expect(lead.stage).toBe(stage);
    }
  });

  it("réponse par email : rattachée par l'adresse, tâche « — email »", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "mail-1", threadId: "th-1", fromSelf: false,
      senderEmail: "marc@acme.fr", subject: "Re: Acme", body: "Oui, intéressé.", sentAt: new Date("2026-11-02T09:00:00Z"),
    }, deps);
    expect(db.conversations[0]).toMatchObject({ channel: "email", providerChatId: "th-1" });
    expect(db.messages[0]).toMatchObject({ subject: "Re: Acme", nature: "reponse" });
    expect(db.tasks[0].title).toBe("Répondre à Marc Dupont (Acme) — email");
  });

  it("mode test : la réponse à un prospect test arrive dans Réponses comme une vraie, sans nourrir l'apprentissage", async () => {
    const { db, deps, lead } = fausseBase();
    lead.tags = ["naya_test"];
    db.state.status = "completed"; // étape 1 seulement : séquence terminée dès l'envoi
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "mail-t", threadId: "th-t", fromSelf: false,
      senderEmail: "marc@acme.fr", subject: "Re: Test", body: "Bien reçu.", sentAt: new Date("2026-11-02T09:00:00Z"),
    }, deps);
    expect(db.conversations[0]).toMatchObject({ channel: "email", statut: "a_traiter", nonLu: true });
    expect(db.messages[0]).toMatchObject({ nature: "reponse", sens: "entrant" });
    expect(db.tasks).toHaveLength(1);
    expect(db.state.status).toBe("stopped_replied");
    expect(deps.markFeedbackReplied).not.toHaveBeenCalled();
    expect(deps.classerTonalite).not.toHaveBeenCalled();
    expect(db.feedback).toBe(0);
  });
});

describe("traiterEvenement — collègues de la même entreprise", () => {
  it("une vraie réponse met en pause les collègues en séquence", async () => {
    const { deps, lead } = fausseBase();
    (deps.collegues as any).mockResolvedValue([8, 9]);
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(deps.collegues).toHaveBeenCalledWith(lead, "u1");
    expect(deps.suspendreSequence).toHaveBeenCalledTimes(2);
    expect(deps.suspendreSequence).toHaveBeenCalledWith(8, expect.stringContaining("entreprise"));
  });

  it("un message automatique ne suspend personne", async () => {
    const { deps } = fausseBase();
    (deps.collegues as any).mockResolvedValue([8]);
    await traiterEvenement(reponseLinkedIn({ body: "Je suis absente du bureau jusqu'au 12 novembre.", subject: "Réponse automatique : absence" } as any), deps);
    expect(deps.suspendreSequence).not.toHaveBeenCalled();
  });

  it("l'échec de la pause n'empêche ni la tâche ni la réponse", async () => {
    const { db, deps } = fausseBase();
    (deps.collegues as any).mockRejectedValue(new Error("db"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(db.tasks).toHaveLength(1);
  });
});

describe("traiterEvenement — messages de Jeanne", () => {
  it("fromSelf sans conversation : rien", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn({ fromSelf: true, providerMessageId: "moi-1" }), deps);
    expect(db.conversations).toHaveLength(0);
    expect(db.messages).toHaveLength(0);
    expect(db.state.status).toBe("active");
  });

  it("fil ne contenant que le message de Jeanne (acceptation avec note) : aucun arrêt", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn({ fromSelf: true, providerMessageId: "note-1", body: "Ravie d'échanger, Marc." }), deps);
    expect(db.state.status).toBe("active");
    expect(db.tasks).toHaveLength(0);
    expect(db.ecrituresEtat).toHaveLength(0);
  });

  it("Jeanne répond depuis son téléphone : conversation traitée, tâche cochée", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn(), deps);
    await traiterEvenement(reponseLinkedIn({ fromSelf: true, providerMessageId: "moi-1", sentAt: new Date("2026-11-02T10:00:00Z") }), deps);
    expect(db.messages[1]).toMatchObject({ sens: "sortant", nature: "nous" });
    expect(db.conversations[0].statut).toBe("traitee");
    expect(db.tasks[0].completed).toBe(true);
  });

  it("Jeanne écrit depuis son téléphone : la relance du jour est cochée (le brouillon ne repartira pas)", async () => {
    const { db, deps } = fausseBase();
    const cocher = vi.fn(async () => undefined);
    deps.cocherRelancePrete = cocher;
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(cocher).not.toHaveBeenCalled(); // un message du prospect ne coche rien
    const at = new Date("2026-11-02T10:00:00Z");
    await traiterEvenement(reponseLinkedIn({ fromSelf: true, providerMessageId: "moi-1", sentAt: at }), deps);
    expect(cocher).toHaveBeenCalledWith(expect.objectContaining({ id: db.conversations[0].id }), expect.any(String), at);
    // Un échec ici ne casse jamais l'ingestion.
    cocher.mockRejectedValueOnce(new Error("base"));
    await expect(traiterEvenement(reponseLinkedIn({ fromSelf: true, providerMessageId: "moi-2", sentAt: new Date("2026-11-02T11:00:00Z") }), deps)).resolves.toBeUndefined();
  });

  it("message de Jeanne plus ancien que la dernière réponse : la conversation reste à traiter", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn(), deps);
    await traiterEvenement(reponseLinkedIn({ fromSelf: true, providerMessageId: "moi-0", sentAt: new Date("2026-11-02T09:00:00Z") }), deps);
    expect(db.conversations[0].statut).toBe("a_traiter");
    expect(db.tasks[0].completed).toBe(false);
  });
});

describe("traiterEvenement — Jeanne écrit elle-même à un prospect en séquence", () => {
  const NAYA = "Bonjour Marc, votre nouvelle boutique m'a fait m'arrêter. Vous ouvrez la suivante au printemps ?";
  const PARTI = new Date("2026-10-30T09:00:00Z");
  const moi = (over: Partial<EvenementNormalise> = {}) =>
    reponseLinkedIn({ fromSelf: true, providerMessageId: "moi-1", body: "Marc, je te rappelle demain comme promis.", ...over });
  /** La base de test, avec ce que Naya a envoyé et l'écriture de pause. */
  function avecSequence() {
    const m = fausseBase();
    const pauses: { leadId: number; raison: string }[] = [];
    m.deps.tracesSequence = vi.fn(async () => ({
      sequences: [{ leadId: 7, status: m.db.state.status, enrolledAt: new Date("2026-10-29T09:00:00Z"), delayAnchorAt: m.db.state.delayAnchorAt }],
      messages: [{ leadId: 7, canal: "linkedin", messageType: "step_1_invitation", texte: NAYA, sentAt: PARTI, providerMessageId: null }],
      envois: [{ leadId: 7, canal: "linkedin", stepOrder: 1, status: "sent", le: PARTI }],
    }));
    m.deps.mettreEnPause = vi.fn(async (leadId: number, raison: string) => {
      if (m.db.state.status !== "active") return false;
      Object.assign(m.db.state, { status: "paused", nextRunAt: null });
      pauses.push({ leadId, raison });
      return true;
    });
    return { ...m, pauses };
  }

  it("la séquence passe en pause et dit pourquoi ; ni tâche, ni conversation, ni message stocké", async () => {
    const { db, deps, pauses } = avecSequence();
    await traiterEvenement(moi(), deps);
    expect(db.state).toMatchObject({ status: "paused", nextRunAt: null });
    expect(pauses).toEqual([{ leadId: 7, raison: RAISON_ECRIT_TOI_MEME }]);
    expect(db.tasks).toHaveLength(0);
    expect(db.conversations).toHaveLength(0);
    expect(db.messages).toHaveLength(0);
  });

  it("la note d'invitation de Naya qui ouvre le fil à l'acceptation : aucune pause", async () => {
    const { db, deps } = avecSequence();
    await traiterEvenement(moi({ providerMessageId: "note-1", body: NAYA }), deps);
    expect(db.state.status).toBe("active");
    expect(deps.mettreEnPause).not.toHaveBeenCalled();
  });

  it("fil déjà ouvert (après une absence) et séquence encore active : pause aussi, message gardé dans le fil", async () => {
    const { db, deps } = avecSequence();
    db.conversations.push({ id: 1, leadId: 7, channel: "linkedin", providerChatId: "chat-1", statut: "traitee", nonLu: false, taskId: null });
    await traiterEvenement(moi(), deps);
    expect(db.state.status).toBe("paused");
    expect(db.messages[0]).toMatchObject({ sens: "sortant", nature: "nous" });
    expect(db.tasks).toHaveLength(0);
  });

  it("l'écho d'une réponse envoyée depuis la boîte de Naya : aucune pause", async () => {
    const { db, deps } = avecSequence();
    db.conversations.push({ id: 1, leadId: 7, channel: "linkedin", providerChatId: "chat-1", statut: "traitee", nonLu: false, taskId: null });
    db.messages.push({ conversationId: 1, providerMessageId: "boite-1", sens: "sortant", nature: "nous", body: "Avec plaisir, mardi ?", sentAt: new Date("2026-11-02T09:29:00Z") });
    await traiterEvenement(moi({ providerMessageId: "echo-1", body: "Avec plaisir, mardi ?" }), deps);
    expect(db.state.status).toBe("active");
  });

  it("le vrai e-mail de Naya, tel que Gmail le renvoie en HTML : reconnu à son seul texte", async () => {
    const texte = "Bonjour Marc,\n\nL'ouverture de « Turenne » & l'atelier m'ont donné une idée : c'est \"le\" moment ?";
    const evt = normaliser({
      event: "mail_sent", account_id: "acc-gm", email_id: "autre", date: "2026-11-05T09:00:00Z", to_attendees: [{ identifier: "marc@acme.fr" }],
      body: corpsEmailGmail(texte, "Jeanne Mejean", "Agence JMD, Paris", "https://x.fr/d?a=1&b=2"),
    })!;
    const traces = {
      sequences: [{ leadId: 7, status: "active", enrolledAt: null, delayAnchorAt: null }],
      messages: [{ leadId: 7, canal: "email", messageType: "step_1", texte, sentAt: PARTI, providerMessageId: null }], envois: [],
    };
    expect(evt.body).toContain("Agence JMD");
    expect(sequencesAMettreEnPause(evt, "email", traces)).toEqual([]);
    expect(sequencesAMettreEnPause({ ...evt, body: "Marc, je t'appelle demain." }, "email", traces)).toEqual([7]);
  });

  it("un message du prospect ne passe jamais par là : la séquence s'arrête comme avant", async () => {
    const { db, deps } = avecSequence();
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(db.state.status).toBe("stopped_replied");
    expect(deps.tracesSequence).not.toHaveBeenCalled();
  });

  it("jamais contacté par Naya mais en séquence : retrouvé par son profil, mis en pause", async () => {
    const { db, deps } = avecSequence();
    deps.leadParProviderId = vi.fn(async () => null); // « déjà contacté » : non
    deps.leadEnSequence = vi.fn(async () => 7);
    await traiterEvenement(moi({ senderPublicId: "marc-dupont" }), deps);
    expect(deps.leadEnSequence).toHaveBeenCalledWith("u1", { providerId: "ACo-marc", publicId: "marc-dupont", email: null });
    expect(db.state.status).toBe("paused");
    // Un message reçu de quelqu'un que Naya n'a jamais contacté reste ignoré.
    await traiterEvenement(reponseLinkedIn({ providerMessageId: "m-9" }), deps);
    expect(deps.leadEnSequence).toHaveBeenCalledTimes(1);
    expect(db.messages).toHaveLength(0);
  });

  it("une lecture en panne ne casse rien et ne met rien en pause", async () => {
    const { db, deps } = avecSequence();
    deps.tracesSequence = vi.fn(async () => { throw new Error("db"); });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(traiterEvenement(moi(), deps)).resolves.toBeUndefined();
    expect(db.state.status).toBe("active");
  });
});

describe("traiterEvenement — notre propre email renvoyé comme « reçu »", () => {
  it("adressé au prospect et pas envoyé par lui : traité comme un message de Jeanne, aucun arrêt", async () => {
    const { db, deps } = fausseBase();
    db.conversations.push({ id: 1, leadId: 7, channel: "email", providerChatId: "th-1", statut: "traitee", nonLu: false, taskId: null });
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "em-naya", threadId: "th-1", fromSelf: false,
      senderEmail: "jeanne@gmail.com", destinataires: ["marc@acme.fr"], body: "Bonjour Marc", sentAt: NOW,
    }, deps);
    expect(db.state.status).toBe("active");
    expect(db.tasks).toHaveLength(0);
    expect(db.messages[0]).toMatchObject({ sens: "sortant", nature: "nous" });
  });

  it("I1 : réponse à tous d'un collègue (rattachée par le fil, prospect en To) : c'est une RÉPONSE, la séquence s'arrête", async () => {
    const { db, deps } = fausseBase();
    db.conversations.push({ id: 1, leadId: 7, channel: "email", providerChatId: "th-1", statut: "traitee", nonLu: false, taskId: null, etatAvantReponse: null });
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "coll-1", threadId: "th-1", fromSelf: false,
      senderEmail: "assistante@acme.fr", destinataires: ["marc@acme.fr", "jeanne@gmail.com"],
      subject: "Re: Acme", body: "Marc est intéressé, voici ses dispos.", sentAt: new Date("2026-11-02T09:40:00Z"),
    }, deps);
    expect(db.state.status).toBe("stopped_replied");
    expect(db.conversations[0]).toMatchObject({ statut: "a_traiter", nonLu: true });
    expect(db.messages[0]).toMatchObject({ sens: "entrant", nature: "reponse" });
    expect(db.tasks).toHaveLength(1);
  });

  it("I1 : expéditeur = adresse du Gmail de Jeanne (casse/espaces différents) : c'est nous", async () => {
    const { db, deps } = fausseBase();
    db.conversations.push({ id: 1, leadId: 7, channel: "email", providerChatId: "th-1", statut: "traitee", nonLu: false, taskId: null });
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "moi-gm", threadId: "th-1", fromSelf: false,
      senderEmail: " Jeanne@Gmail.com", destinataires: ["marc@acme.fr"], body: "Relance", sentAt: NOW,
    }, deps);
    expect(db.state.status).toBe("active");
    expect(db.tasks).toHaveLength(0);
    expect(db.messages[0]).toMatchObject({ sens: "sortant", nature: "nous" });
    expect(deps.adressesPropres).toHaveBeenCalledWith({ userId: "u1", projectId: null, canal: "email" }, "acc-gm");
  });

  it("I1 : lecture des adresses propres en échec → réponse (jamais avalée)", async () => {
    const { db, deps } = fausseBase();
    db.conversations.push({ id: 1, leadId: 7, channel: "email", providerChatId: "th-1", statut: "traitee", nonLu: false, taskId: null, etatAvantReponse: null });
    deps.adressesPropres = vi.fn(async () => { throw new Error("db"); });
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "x-1", threadId: "th-1", fromSelf: false,
      senderEmail: "jeanne@gmail.com", destinataires: ["marc@acme.fr"], body: "Re", sentAt: NOW,
    }, deps);
    expect(db.state.status).toBe("stopped_replied");
  });

  it("I1 : adressesPropresDepuis — utilisatrice : expédition + Gmail ; client : senderEmail du client seulement", async () => {
    const s: any = {
      getUserPreferences: vi.fn(async () => ({ prospectionSenderEmail: "Jeanne@Agence.com" })),
      getConnexionProjet: vi.fn(async () => ({ senderEmail: "contact@client.fr" })),
    };
    const gm = vi.fn(async () => "jeanne@gmail.com");
    expect(await adressesPropresDepuis(s, { userId: "u1", projectId: null, canal: "email" }, "acc-gm", gm))
      .toEqual(["jeanne@agence.com", "jeanne@gmail.com"]);
    expect(await adressesPropresDepuis(s, { userId: "u1", projectId: 9, canal: "linkedin" }, "acc-li", gm))
      .toEqual(["contact@client.fr"]);
    expect(s.getConnexionProjet).toHaveBeenCalledWith("u1", 9);
  });

  it("écho Gmail d'une réponse envoyée depuis la boîte (autre identifiant, même texte < 10 min) : pas de doublon, conversation traitée", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "rep-1", threadId: "th-1", fromSelf: false, senderEmail: "marc@acme.fr",
      subject: "Re: Votre offre", body: "Oui, parlons-en.", sentAt: new Date("2026-11-02T09:00:00Z"),
    }, deps);
    const conv = db.conversations[0];
    // La réponse envoyée depuis Naya, stockée avec l'id renvoyé par Unipile à l'envoi.
    db.messages.push({ conversationId: conv.id, providerMessageId: "unipile-envoi-1", sens: "sortant", nature: "nous",
      body: "Avec plaisir, mardi ?", sentAt: new Date("2026-11-02T09:55:00Z") });
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "gmail-echo-1", threadId: "th-1", fromSelf: true,
      destinataires: ["marc@acme.fr"], body: " Avec plaisir, mardi ? ", sentAt: new Date("2026-11-02T09:56:00Z"),
    }, deps);
    expect(db.messages.filter((m) => m.sens === "sortant")).toHaveLength(1);
    expect(conv.statut).toBe("traitee");
    // Même texte mais hors fenêtre : c'est un autre message, il est stocké.
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "gmail-2", threadId: "th-1", fromSelf: true,
      destinataires: ["marc@acme.fr"], body: "Avec plaisir, mardi ?", sentAt: new Date("2026-11-02T10:30:00Z"),
    }, deps);
    expect(db.messages.filter((m) => m.sens === "sortant")).toHaveLength(2);
  });
});

describe("traiterEvenement — automatiques, relations, suivi, comptes", () => {
  it("absence : message stocké, nextRunAt décalé, état toujours active, pas de tâche", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "ooo-1", fromSelf: false, senderEmail: "marc@acme.fr",
      subject: "Absence", body: "Je suis absent du bureau jusqu'au 12 novembre.", sentAt: NOW,
    }, deps);
    expect(db.state.status).toBe("active");
    expect(db.state.nextRunAt.toISOString().slice(0, 10)).toBe("2026-11-13");
    expect(db.tasks).toHaveLength(0);
    expect(db.messages[0]).toMatchObject({ nature: "absence" });
    expect(db.conversations[0]).toMatchObject({ statut: "traitee", nonLu: false });
    expect(db.feedback).toBe(0);
  });

  it("accusé : stocké, rien d'autre", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "ack-1", fromSelf: false, senderEmail: "marc@acme.fr",
      body: "Nous avons bien reçu votre message.", headers: { "auto-submitted": "auto-replied" }, sentAt: NOW,
    }, deps);
    expect(db.messages[0]).toMatchObject({ nature: "accuse" });
    expect(db.ecrituresEtat).toHaveLength(0);
    expect(db.tasks).toHaveLength(0);
  });

  it("new_relation plus récente que l'existante : date existante gardée, stade inchangé", async () => {
    const { db, deps, lead } = fausseBase();
    lead.linkedinConnectedAt = new Date("2026-10-31T08:00:00Z");
    await traiterEvenement({ kind: "relation", accountId: "acc-li", fromSelf: false, senderProviderId: "ACo-marc", sentAt: NOW }, deps);
    expect(deps.setLeadLinkedinConnected).toHaveBeenCalledWith(7, NOW);
    expect(lead.linkedinConnectedAt).toEqual(new Date("2026-10-31T08:00:00Z"));
    expect(lead.stage).toBe("connection_sent");
    expect(db.messages).toHaveLength(0);
  });

  it("suivi : ouverture rattachée au message de l'étape du label", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement({ kind: "suivi", accountId: "acc-gm", fromSelf: false, suivi: "ouvert", label: "lead:7:step:2", sentAt: NOW }, deps);
    expect(db.suivis).toEqual([["u1", 7, 2, "openedAt", NOW]]);
    await traiterEvenement({ kind: "suivi", accountId: "acc-gm", fromSelf: false, suivi: "clic", label: "pas-a-nous", sentAt: NOW }, deps);
    expect(db.suivis).toHaveLength(1);
  });

  it("compte en erreur : déconnecté sur son canal ; CONNECTING : rien ; OK / RECONNECTED : reconnecté", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement({ kind: "compte", accountId: "acc-li", fromSelf: false, statutCompte: "CONNECTING", sentAt: NOW }, deps);
    expect(db.deconnexions).toHaveLength(0);
    expect(db.reconnexions).toHaveLength(0);
    await traiterEvenement({ kind: "compte", accountId: "acc-li", fromSelf: false, statutCompte: "CREDENTIALS", sentAt: NOW }, deps);
    expect(db.deconnexions).toEqual([{ userId: "u1", projectId: null, canal: "linkedin", at: NOW }]);
    await traiterEvenement({ kind: "compte", accountId: "acc-gm", fromSelf: false, statutCompte: "OK", sentAt: NOW }, deps);
    await traiterEvenement({ kind: "compte", accountId: "acc-li", fromSelf: false, statutCompte: "RECONNECTED", sentAt: NOW }, deps);
    expect(db.reconnexions).toEqual([{ userId: "u1", projectId: null, canal: "email" }, { userId: "u1", projectId: null, canal: "linkedin" }]);
  });

  it("compte déconnecté : ses webhooks restent rattachés (l'identifiant n'est pas retiré)", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement({ kind: "compte", accountId: "acc-li", fromSelf: false, statutCompte: "ERROR", sentAt: NOW }, deps);
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(db.state.status).toBe("stopped_replied");
  });

  it("compte inconnu : aucune écriture", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn({ accountId: "inconnu" }), deps);
    await traiterEvenement({ kind: "compte", accountId: "inconnu", fromSelf: false, statutCompte: "ERROR", sentAt: NOW }, deps);
    expect(db.conversations).toHaveLength(0);
    expect(db.messages).toHaveLength(0);
    expect(db.deconnexions).toHaveLength(0);
    expect(deps.leadParProviderId).not.toHaveBeenCalled();
  });

  it("aucun lead : rien n'est stocké", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement({
      kind: "mail", accountId: "acc-gm", providerMessageId: "perso-1", fromSelf: false, senderEmail: "maman@famille.fr", body: "Bisous", sentAt: NOW,
    }, deps);
    expect(db.conversations).toHaveLength(0);
    expect(db.messages).toHaveLength(0);
  });
});

describe("traiterEvenement — robustesse (revue)", () => {
  it("création de tâche en échec : la réponse reste enregistrée, à traiter, séquence arrêtée", async () => {
    const { db, deps } = fausseBase();
    (deps.createTask as any).mockRejectedValueOnce(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(db.state.status).toBe("stopped_replied");
    expect(db.conversations[0]).toMatchObject({ statut: "a_traiter", nonLu: true, taskId: null });
    expect(db.conversations[0].etatAvantReponse).toMatchObject({ status: "active" });
    expect(db.messages).toHaveLength(1);
    expect(db.feedback).toBe(1); // les suites indépendantes continuent
  });

  it("deux réponses simultanées : la tâche perdante est supprimée (une seule tâche)", async () => {
    const { db, deps } = fausseBase();
    (deps.attacherTache as any).mockImplementationOnce(async () => false);
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(deps.supprimerTache).toHaveBeenCalledWith(100);
    expect(db.tasks).toHaveLength(0);
  });

  const chatExistant = (db: any) =>
    db.conversations.push({ id: 1, leadId: 7, channel: "linkedin", providerChatId: "chat-1", statut: "traitee", nonLu: false, taskId: null });

  it("identifiant stocké dans un autre format, absent des participants : c'est une RÉPONSE (jamais avalée)", async () => {
    const { db, deps } = fausseBase();
    chatExistant(db);
    // Stocké « ACo-marc », le webhook parle d'« ACw-marc » (Sales Nav) : aucune preuve que ce n'est pas lui.
    await traiterEvenement(reponseLinkedIn({ senderProviderId: "ACw-marc", participants: ["ACw-marc", "ACw-jeanne"] }), deps);
    expect(db.state.status).toBe("stopped_replied");
    expect(db.messages[0]).toMatchObject({ sens: "entrant", nature: "reponse" });
    expect(db.tasks).toHaveLength(1);
  });

  it("sans participants dans le payload : réponse aussi", async () => {
    const { db, deps } = fausseBase();
    chatExistant(db);
    await traiterEvenement(reponseLinkedIn({ senderProviderId: "ACw-marc" }), deps);
    expect(db.state.status).toBe("stopped_replied");
  });

  it("identifiant stocké présent parmi les participants et expéditeur différent : c'est Jeanne", async () => {
    const { db, deps } = fausseBase();
    chatExistant(db);
    await traiterEvenement(reponseLinkedIn({ senderProviderId: "ACo-jeanne", participants: ["ACo-marc", "ACo-jeanne"] }), deps);
    expect(db.state.status).toBe("active");
    expect(db.tasks).toHaveLength(0);
    expect(db.messages[0]).toMatchObject({ sens: "sortant", nature: "nous" });
  });

  it("is_sender (fromSelf) : c'est Jeanne", async () => {
    const { db, deps } = fausseBase();
    chatExistant(db);
    await traiterEvenement(reponseLinkedIn({ fromSelf: true, senderProviderId: "ACw-marc" }), deps);
    expect(db.state.status).toBe("active");
    expect(db.messages[0]).toMatchObject({ sens: "sortant" });
  });
});

describe("marquerDernierMessageRepondu", () => {
  const quand = new Date("2026-11-06T09:00:00Z");

  it("marque le dernier message envoyé", async () => {
    const deps = { dernierMessageEnvoye: vi.fn(async () => ({ id: 4, responseReceived: false }) as any), updateOutreachMessage: vi.fn(async () => undefined) };
    await marquerDernierMessageRepondu(deps, 3, quand);
    expect(deps.dernierMessageEnvoye).toHaveBeenCalledWith(3);
    expect(deps.updateOutreachMessage).toHaveBeenCalledWith(4, { responseReceived: true, responseDate: quand });
  });

  it("ne réécrit pas une réponse déjà notée", async () => {
    const deps = { dernierMessageEnvoye: vi.fn(async () => ({ id: 4, responseReceived: true }) as any), updateOutreachMessage: vi.fn(async () => undefined) };
    await marquerDernierMessageRepondu(deps, 3, quand);
    expect(deps.updateOutreachMessage).not.toHaveBeenCalled();
  });

  it("aucun message envoyé : rien à marquer", async () => {
    const deps = { dernierMessageEnvoye: vi.fn(async () => undefined), updateOutreachMessage: vi.fn(async () => undefined) };
    await marquerDernierMessageRepondu(deps, 3, quand);
    expect(deps.updateOutreachMessage).not.toHaveBeenCalled();
  });
});

describe("noterTonalite", () => {
  const base = (dernier: any, tonalite: any = "positive") => ({
    dernierMessageEnvoye: vi.fn(async () => dernier),
    updateOutreachMessage: vi.fn(async () => undefined),
    classerTonalite: vi.fn(async () => tonalite),
  });

  it("classe la première réponse et la note sur le message qui l'a obtenue", async () => {
    const deps = base({ id: 4, reponseTonalite: null });
    await noterTonalite(deps, { userId: "u", projectId: 7, leadId: 3, texte: "Avec plaisir, envoyez-moi ça", desinscription: false });
    expect(deps.classerTonalite).toHaveBeenCalledWith({ userId: "u", projectId: 7, texte: "Avec plaisir, envoyez-moi ça" });
    expect(deps.updateOutreachMessage).toHaveBeenCalledWith(4, { reponseTonalite: "positive" });
  });
  it("demande de désinscription : négative, sans appel à l'IA", async () => {
    const deps = base({ id: 4, reponseTonalite: null });
    await noterTonalite(deps, { userId: "u", projectId: 7, leadId: 3, texte: "Retirez-moi", desinscription: true });
    expect(deps.classerTonalite).not.toHaveBeenCalled();
    expect(deps.updateOutreachMessage).toHaveBeenCalledWith(4, { reponseTonalite: "negative" });
  });
  it("déjà classée, ou classement impossible : rien n'est écrit", async () => {
    const deja = base({ id: 4, reponseTonalite: "neutre" });
    await noterTonalite(deja, { userId: "u", projectId: 7, leadId: 3, texte: "Merci", desinscription: false });
    expect(deja.updateOutreachMessage).not.toHaveBeenCalled();
    const illisible = base({ id: 4, reponseTonalite: null }, null);
    await noterTonalite(illisible, { userId: "u", projectId: 7, leadId: 3, texte: "…", desinscription: false });
    expect(illisible.updateOutreachMessage).not.toHaveBeenCalled();
  });
});

describe("le sens de chaque réponse, pour la suite (suites 2026-12-16)", () => {
  const base = (dernier: any, tonalite: any = "negative") => ({
    dernierMessageEnvoye: vi.fn(async () => dernier), updateOutreachMessage: vi.fn(async () => undefined),
    classerTonalite: vi.fn(async () => tonalite), ecrireSuite: vi.fn(async () => {}),
  });
  const a = { userId: "u", projectId: 7, leadId: 3, texte: "Finalement non", desinscription: false, suite: { conversationId: 1, le: new Date("2026-12-16T08:00:00Z") } };
  it("une réponse suivante est lue elle aussi, sans toucher aux statistiques de la première", async () => {
    const deps = base({ id: 4, reponseTonalite: "positive" });
    await noterTonalite(deps, a);
    expect(deps.ecrireSuite).toHaveBeenCalledWith(1, { le: "2026-12-16T08:00:00.000Z", tonalite: "negative" });
    expect(deps.updateOutreachMessage).not.toHaveBeenCalled();
  });
  it("la première : lue une seule fois, pour les deux", async () => {
    const deps = base({ id: 4, reponseTonalite: null });
    await noterTonalite(deps, a);
    expect(deps.classerTonalite).toHaveBeenCalledTimes(1);
    expect(deps.updateOutreachMessage).toHaveBeenCalledWith(4, { reponseTonalite: "negative" });
    expect(deps.ecrireSuite).toHaveBeenCalledTimes(1);
  });
  it("lecture impossible : la suite est notée « à choisir »", async () => {
    const deps = base({ id: 4, reponseTonalite: null }, null);
    await noterTonalite(deps, a);
    expect(deps.ecrireSuite).toHaveBeenCalledWith(1, { le: "2026-12-16T08:00:00.000Z", tonalite: null });
    expect(deps.updateOutreachMessage).not.toHaveBeenCalled();
  });
  it("un prospect test a une suite, mais n'entre jamais dans les statistiques", async () => {
    const deps = base({ id: 4, reponseTonalite: null });
    await noterTonalite(deps, { ...a, test: true });
    expect(deps.ecrireSuite).toHaveBeenCalledTimes(1);
    expect(deps.updateOutreachMessage).not.toHaveBeenCalled();
  });
});

describe("normaliser", () => {
  it("message LinkedIn reçu", () => {
    const e = normaliser({
      event: "message_received", account_id: "acc-li", account_info: { type: "LINKEDIN", user_id: "ACo-jeanne" },
      chat_id: "chat-1", message_id: "msg-1", message: "Bonjour", timestamp: "2026-11-02T09:30:00.000Z",
      sender: { attendee_provider_id: "ACo-marc", attendee_profile_url: "https://www.linkedin.com/in/marc-dupont/" },
      attendees: [{ attendee_provider_id: "ACo-jeanne" }, { attendee_provider_id: "ACo-marc" }],
    });
    expect(e).toMatchObject({ kind: "message", accountId: "acc-li", providerMessageId: "msg-1", chatId: "chat-1", fromSelf: false, senderProviderId: "ACo-marc", senderPublicId: "marc-dupont", body: "Bonjour", participants: ["ACo-jeanne", "ACo-marc"] });
    expect(e!.sentAt.toISOString()).toBe("2026-11-02T09:30:00.000Z");
  });

  it("message LinkedIn envoyé par Jeanne : fromSelf, l'interlocuteur est l'autre participant", () => {
    const e = normaliser({
      event: "message_received", account_id: "acc-li", account_info: { user_id: "ACo-jeanne" }, chat_id: "c", message_id: "m",
      message: "Hello", timestamp: "2026-11-02T09:30:00Z", sender: { attendee_provider_id: "ACo-jeanne" },
      attendees: [{ attendee_provider_id: "ACo-jeanne" }, { attendee_provider_id: "ACo-marc", attendee_profile_url: "https://www.linkedin.com/in/marc" }],
    });
    expect(e).toMatchObject({ fromSelf: true, senderProviderId: "ACo-marc", senderPublicId: "marc" });
  });

  it("email reçu : texte brut, adresse en minuscules, fil et réponse à", () => {
    const e = normaliser({
      event: "mail_received", account_id: "acc-gm", email_id: "em-1", provider_id: "gm-1", message_id: "<x@mail>", thread_id: "th-1",
      date: "2026-11-02T09:00:00Z", from_attendee: { identifier: " Marc@Acme.fr " }, to_attendees: [{ identifier: "jeanne@gmail.com" }],
      subject: "Re: Acme", body: "<p>Oui</p>", body_plain: "Oui", folders: ["INBOX"], in_reply_to: { message_id: "<y@mail>", id: "em-0" },
      headers: [{ name: "Auto-Submitted", value: "auto-replied" }],
    });
    expect(e).toMatchObject({ kind: "mail", providerMessageId: "em-1", threadId: "th-1", fromSelf: false, senderEmail: "marc@acme.fr", body: "Oui", subject: "Re: Acme", destinataires: ["jeanne@gmail.com"] });
    expect(e!.inReplyTo).toEqual(["em-0", "<y@mail>"]);
    expect(e!.headers).toEqual({ "auto-submitted": "auto-replied" });
  });

  it("email envoyé (dossier Envoyés) : fromSelf, interlocuteur = destinataire ; HTML sans citation", () => {
    const e = normaliser({
      event: "mail_received", account_id: "acc-gm", email_id: "em-2", date: "2026-11-02T09:00:00Z", role: "sent",
      from_attendee: { identifier: "jeanne@gmail.com" }, to_attendees: [{ identifier: "marc@acme.fr" }],
      body: "<div>Merci&nbsp;Marc</div><blockquote>vieux texte</blockquote>",
    });
    expect(e).toMatchObject({ fromSelf: true, senderEmail: "marc@acme.fr", body: "Merci Marc" });
  });

  it("email : tous ses identifiants, l'envoi de Naya n'en retient qu'un", () => {
    const e = normaliser({
      event: "mail_sent", account_id: "acc-gm", email_id: "em-3", provider_id: "gm-3", message_id: "<z@mail>", date: "2026-11-02T09:00:00Z",
      to_attendees: [{ identifier: "marc@acme.fr" }], body_plain: "Bonjour",
    });
    expect(e!.identifiants).toEqual(["em-3", "gm-3", "<z@mail>"]);
  });

  it("is_sender présent : fromSelf même si les identifiants diffèrent", () => {
    const e = normaliser({
      event: "message_received", account_id: "acc-li", account_info: { user_id: "urn-x" }, chat_id: "c", message_id: "m",
      message: "Hello", is_sender: true, sender: { attendee_provider_id: "ACo-jeanne" },
      attendees: [{ attendee_provider_id: "ACo-marc" }],
    });
    expect(e).toMatchObject({ fromSelf: true, senderProviderId: "ACo-marc" });
  });

  it("relation, suivi, statut de compte ; inconnus → null", () => {
    expect(normaliser({ event: "new_relation", account_id: "acc-li", user_provider_id: "ACo-marc", user_public_identifier: "marc" }))
      .toMatchObject({ kind: "relation", senderProviderId: "ACo-marc", senderPublicId: "marc", fromSelf: false });
    expect(normaliser({ event: "mail_opened", account_id: "acc-gm", label: "lead:7:step:2", date: "2026-11-02T09:00:00Z" }))
      .toMatchObject({ kind: "suivi", suivi: "ouvert", label: "lead:7:step:2" });
    expect(normaliser({ event: "mail_link_clicked", account_id: "acc-gm", label: "lead:7:step:2" })).toMatchObject({ suivi: "clic" });
    expect(normaliser({ AccountStatus: { account_id: "acc-li", account_type: "LINKEDIN", message: "CREDENTIALS" } }))
      .toMatchObject({ kind: "compte", accountId: "acc-li", statutCompte: "CREDENTIALS" });
    expect(normaliser({ event: "message_reaction", account_id: "a" })).toBeNull();
    expect(normaliser({ event: "message_received" })).toBeNull();
    expect(normaliser(null)).toBeNull();
    expect(normaliser("texte")).toBeNull();
  });
});

describe("traiterEvenement — fil conducteur", () => {
  it("avec `rattacher` (interrupteur) : la tâche « Répondre à » prend l'objectif et l'étape donnés", async () => {
    const { db, deps } = fausseBase();
    const rattacher = vi.fn(async () => ({ goalId: 4, milestoneId: 40 }));
    await traiterEvenement(reponseLinkedIn(), { ...deps, rattacher });
    expect(rattacher).toHaveBeenCalledWith("u1", { projectId: 3, leadId: 7, type: "outreach" });
    expect(db.tasks[0]).toMatchObject({ goalId: 4, milestoneId: 40, leadId: 7, userId: "u1" });
  });

  it("sans `rattacher` : la tâche est créée comme avant, sans objectif ni étape", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn(), deps);
    expect(db.tasks[0]).not.toHaveProperty("goalId");
    expect(db.tasks[0]).not.toHaveProperty("milestoneId");
  });
});

describe("traiterEvenement — accueil v2 (urgences)", () => {
  it("sous interrupteur : la tâche « Répondre à » est urgente", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn(), { ...deps, urgentPour: () => true });
    expect(db.tasks[0]).toMatchObject({ urgent: true, source: "reponse_prospect" });
  });
  it("hors interrupteur : aucun champ urgent", async () => {
    const { db, deps } = fausseBase();
    await traiterEvenement(reponseLinkedIn(), { ...deps, urgentPour: () => false });
    expect(db.tasks[0]).not.toHaveProperty("urgent");
  });
});
