import { describe, expect, it, vi } from "vitest";
import type { MessageCommunaute, ReglageCommunaute } from "@shared/schema";
import { synchroniserTaches, type DepsTaches } from "./taches";

const MAINTENANT = new Date("2026-12-07T10:00:00Z"); // 11 h Paris
const H = 3600_000;
let n = 0;
const msg = (o: Partial<MessageCommunaute> = {}): MessageCommunaute => {
  n++;
  return {
    id: n, userId: "u", projectId: 15, socialAccountId: 6, type: "commentaire", externalId: `c${n}`, parentExternalId: null, mediaExternalId: "m1",
    contentId: null, conversationId: null, auteurId: `a${n}`, auteurHandle: `fan${n}`, auteurNom: null, texte: "question ?", recuLe: new Date(MAINTENANT.getTime() - H),
    categorie: "a_toi", motif: "question", raison: "pose une question", prospect: false, important: false, categorieCorrigee: null, statut: "a_toi",
    brouillon: "Oui !", texteEnvoye: null, reponseExternalId: null, envoyerApres: null, tacheId: null, leadId: null, createdAt: null, updatedAt: null, ...o,
  };
};

function monde(messages: MessageCommunaute[], reglage: Partial<ReglageCommunaute> = {}, maintenant = MAINTENANT) {
  const taches = new Map<number, any>();
  let prochain = 100;
  let r: ReglageCommunaute = {
    socialAccountId: 6, userId: "u", projectId: 15, repondSeule: true, pauseJusqua: null, rodageJusqua: null, premierReleveLe: new Date("2026-12-01T00:00:00Z"),
    curseurCommentaires: null, curseurMessages: null, tacheGroupeeId: null, tacheGroupeeDate: null, tacheRevueId: null, revueVueLe: null, updatedAt: null, ...reglage,
  };
  const deps: DepsTaches = {
    comptes: vi.fn(async () => [{ id: 6, accountName: "agencejmd", projectId: 15 }]),
    reglage: vi.fn(async () => r),
    majReglage: vi.fn(async (_id, patch) => { r = { ...r, ...patch }; }),
    messagesDuCompte: vi.fn(async () => messages),
    tache: vi.fn(async (id) => taches.get(id) ?? null),
    createTask: vi.fn(async (t) => { const id = prochain++; taches.set(id, { id, completed: false, createdAt: maintenant, ...t }); return { id }; }),
    updateTask: vi.fn(async (id, patch) => { Object.assign(taches.get(id), patch); }),
    completeTask: vi.fn(async (id) => { taches.get(id).completed = true; }),
    majMessage: vi.fn(async (id, patch) => { Object.assign(messages.find((m) => m.id === id)!, patch); }),
    reponsesAutoEnvoyeesDuJour: vi.fn(async () => 0),
    now: () => maintenant,
  };
  return { deps, taches, get reglage() { return r; }, messages };
}

describe("synchroniserTaches", () => {
  it("15 à toi dont 2 importants → 3 tâches ; second passage → aucune création", async () => {
    const messages = [
      ...Array.from({ length: 13 }, () => msg()),
      msg({ important: true, motif: "prix", raison: "demande un devis pour son restaurant de quartier à Lyon centre" }),
      msg({ important: true, motif: "critique", auteurHandle: "colere" }),
    ];
    const w = monde(messages);
    await synchroniserTaches(w.deps, "u");
    expect(w.deps.createTask).toHaveBeenCalledTimes(3);
    const titres = [...w.taches.values()].map((t) => t.title);
    expect(titres).toContain("Répondre à 13 messages — agencejmd");
    const devis = [...w.taches.values()].find((t) => t.title.startsWith(`Répondre à @${messages[13].auteurHandle}`));
    expect(devis.title.length).toBeLessThanOrEqual(`Répondre à @${messages[13].auteurHandle} (agencejmd) — `.length + 60);
    expect(devis).toMatchObject({ type: "content", source: "communaute", scheduledDate: "2026-12-07", estimatedDuration: 10, projectId: 15, actionData: { lien: `/communaute?message=${messages[13].id}` } });
    expect(w.taches.get(w.reglage.tacheGroupeeId!).actionData).toEqual({ lien: "/communaute?compte=6" });
    await synchroniserTaches(w.deps, "u");
    expect(w.deps.createTask).toHaveBeenCalledTimes(3);
    expect(w.deps.updateTask).not.toHaveBeenCalled();
  });

  it("un à toi de plus → titre mis à jour ; tous traités → tâche groupée cochée", async () => {
    const messages = Array.from({ length: 13 }, () => msg());
    const w = monde(messages);
    await synchroniserTaches(w.deps, "u");
    messages.push(msg());
    await synchroniserTaches(w.deps, "u");
    expect(w.taches.get(w.reglage.tacheGroupeeId!).title).toBe("Répondre à 14 messages — agencejmd");
    for (const m of messages) m.statut = "repondu_toi";
    await synchroniserTaches(w.deps, "u");
    expect(w.taches.get(w.reglage.tacheGroupeeId!).completed).toBe(true);
  });

  it("singulier : 1 message", async () => {
    const w = monde([msg()]);
    await synchroniserTaches(w.deps, "u");
    expect([...w.taches.values()][0].title).toBe("Répondre à 1 message — agencejmd");
  });

  it("tâche groupée d'hier → cochée, nouvelle tâche aujourd'hui", async () => {
    const w = monde([msg()]);
    w.taches.set(50, { id: 50, completed: false, title: "Répondre à 1 message — agencejmd" });
    await w.deps.majReglage(6, { tacheGroupeeId: 50, tacheGroupeeDate: "2026-12-06" });
    await synchroniserTaches(w.deps, "u");
    expect(w.taches.get(50).completed).toBe(true);
    expect(w.reglage.tacheGroupeeDate).toBe("2026-12-07");
    expect(w.reglage.tacheGroupeeId).not.toBe(50);
  });

  it("message privé : sa tâche porte l'heure limite ; urgente à 3 h de la fermeture", async () => {
    const recent = msg({ type: "message_prive", conversationId: "c", recuLe: new Date(MAINTENANT.getTime() - 2 * H) });
    const tard = msg({ type: "message_prive", conversationId: "c", recuLe: new Date(MAINTENANT.getTime() - 22 * H) });
    const w = monde([recent, tard]);
    await synchroniserTaches(w.deps, "u");
    const tRecent = w.taches.get(recent.tacheId!);
    const tTard = w.taches.get(tard.tacheId!);
    expect(tRecent.urgent).toBe(false);
    expect(tRecent.title).toContain("avant 09:00"); // fermeture : demain 9 h Paris
    expect(tTard.urgent).toBe(true);
    // Le temps passe : la première entre dans les 3 dernières heures.
    const w2 = monde([recent], {}, new Date(MAINTENANT.getTime() + 22 * H));
    w2.taches.set(recent.tacheId!, { ...tRecent });
    await synchroniserTaches(w2.deps, "u");
    expect(w2.taches.get(recent.tacheId!).urgent).toBe(true);
  });

  it("tâche d'un message qui n'est plus à toi → cochée", async () => {
    const m = msg({ important: true, motif: "collab" });
    const w = monde([m]);
    await synchroniserTaches(w.deps, "u");
    m.statut = "ignore";
    await synchroniserTaches(w.deps, "u");
    expect(w.taches.get(m.tacheId!).completed).toBe(true);
  });

  it("revue du rodage : une par jour, à 17:30, cochée après revueVueLe", async () => {
    const w = monde([], { rodageJusqua: new Date(MAINTENANT.getTime() + 48 * H) });
    (w.deps.reponsesAutoEnvoyeesDuJour as any).mockResolvedValue(4);
    await synchroniserTaches(w.deps, "u");
    await synchroniserTaches(w.deps, "u");
    expect(w.deps.createTask).toHaveBeenCalledTimes(1);
    const revue = w.taches.get(w.reglage.tacheRevueId!);
    expect(revue).toMatchObject({ title: "Jeter un œil aux réponses de Naya (4)", scheduledTime: "17:30", actionData: { lien: "/communaute?onglet=journal" } });
    await w.deps.majReglage(6, { revueVueLe: MAINTENANT });
    await synchroniserTaches(w.deps, "u");
    expect(revue.completed).toBe(true);
  });

  it("revue déplacée à un autre jour par le planning : pas de deuxième revue le même jour (10 déc. 2026 : 4 revues créées le 8)", async () => {
    const w = monde([], { rodageJusqua: new Date(MAINTENANT.getTime() + 48 * H) });
    (w.deps.reponsesAutoEnvoyeesDuJour as any).mockResolvedValue(1);
    await synchroniserTaches(w.deps, "u");
    w.taches.get(w.reglage.tacheRevueId!).scheduledDate = "2026-12-10"; // repoussée par la reprise
    await synchroniserTaches(w.deps, "u");
    expect(w.deps.createTask).toHaveBeenCalledTimes(1);
  });

  it("la revue d'un jour passé encore ouverte est cochée ; celle du jour la remplace", async () => {
    const hier = new Date(MAINTENANT.getTime() - 24 * H);
    const w = monde([], { rodageJusqua: new Date(MAINTENANT.getTime() + 48 * H), tacheRevueId: 50 });
    w.taches.set(50, { id: 50, title: "Jeter un œil aux réponses de Naya (1)", completed: false, scheduledDate: "2026-12-09", createdAt: hier });
    (w.deps.reponsesAutoEnvoyeesDuJour as any).mockResolvedValue(2);
    await synchroniserTaches(w.deps, "u");
    expect(w.taches.get(50).completed).toBe(true);
    expect(w.deps.createTask).toHaveBeenCalledTimes(1);
    expect(w.taches.get(w.reglage.tacheRevueId!).title).toBe("Jeter un œil aux réponses de Naya (2)");
  });

  it("revue du jour cochée à la main sans ouvrir le journal : pas de nouvelle revue", async () => {
    const w = monde([], { rodageJusqua: new Date(MAINTENANT.getTime() + 48 * H) });
    (w.deps.reponsesAutoEnvoyeesDuJour as any).mockResolvedValue(1);
    await synchroniserTaches(w.deps, "u");
    w.taches.get(w.reglage.tacheRevueId!).completed = true;
    await synchroniserTaches(w.deps, "u");
    expect(w.deps.createTask).toHaveBeenCalledTimes(1);
  });

  it("hors rodage ou sans réponse auto → pas de revue", async () => {
    const w = monde([]);
    (w.deps.reponsesAutoEnvoyeesDuJour as any).mockResolvedValue(4);
    await synchroniserTaches(w.deps, "u");
    expect(w.deps.createTask).not.toHaveBeenCalled();
  });
  it("LinkedIn : un nom avec espace n'a pas d'@ dans le titre", async () => {
    const m = msg({ important: true, motif: "collab", auteurHandle: "Camille Durand", raison: "propose un partenariat" });
    const w = monde([m]);
    (w.deps.comptes as any).mockResolvedValue([{ id: -6238528, accountName: "Agence JMD · LinkedIn", projectId: 15 }]);
    await synchroniserTaches(w.deps, "u");
    expect([...w.taches.values()][0].title).toBe("Répondre à Camille Durand (Agence JMD · LinkedIn) — propose un partenariat");
  });
});
