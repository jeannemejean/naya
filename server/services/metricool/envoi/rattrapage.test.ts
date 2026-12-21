import { describe, expect, it, vi } from "vitest";
import { passageRattrapage, MESSAGE_CLIENT_TROP_TARD, type DepsRattrapage } from "./rattrapage";

const MAINTENANT = new Date("2026-12-21T10:00:00.000Z");
const ENVOYE = { id: 7, userId: "u1", projectId: 15, platform: "instagram", contentStatus: "ready", postStatus: "pending", publishedAt: null, supprimeLe: null,
  metricoolRef: "901:instagram", origine: null, updatedAt: MAINTENANT };

function deps(posts: any[]) {
  const d = {
    maintenant: () => MAINTENANT,
    postsASuivre: vi.fn(async () => posts),
    retirer: vi.fn(async () => ({ ok: true })),
    mettreAJour: vi.fn(async () => ({ rien: true })),
    majPost: vi.fn(async () => ({})),
    signaler: vi.fn(async () => {}),
    attendClient: vi.fn(async () => false),
    envoyer: vi.fn(async () => ({ envoi: "programme" })),
    aLaMain: vi.fn(async () => {}),
  };
  return d as typeof d & DepsRattrapage;
}

describe("passageRattrapage", () => {
  it("dévalidé ou à la corbeille : retiré ; validé : mis à jour si son empreinte a changé", async () => {
    const d = deps([
      { ...ENVOYE, id: 1, contentStatus: "draft" },
      { ...ENVOYE, id: 2, supprimeLe: MAINTENANT },
      { ...ENVOYE, id: 3 },
      { ...ENVOYE, id: 4, postStatus: "failed" },
    ]);
    expect(await passageRattrapage(d, "u1")).toEqual({ retires: 2, misAJour: 1, interrompus: 0, envoyes: 0, aLaMain: 0 });
    expect(d.retirer.mock.calls.map((c: any) => c[1].id)).toEqual([1, 2]);
    // Un échec n'est jamais renvoyé seul : il attend « Renvoyer » ou une modification.
    expect(d.mettreAJour.mock.calls.map((c: any) => c[1].id)).toEqual([3]);
  });

  it("resté en envoi plus de 15 minutes : échec « à vérifier », jamais renvoyé seul", async () => {
    const vieux = new Date(MAINTENANT.getTime() - 16 * 60_000);
    const d = deps([
      { ...ENVOYE, id: 5, metricoolRef: null, postStatus: "uploading", updatedAt: vieux },
      { ...ENVOYE, id: 6, metricoolRef: null, postStatus: "uploading", updatedAt: new Date(MAINTENANT.getTime() - 60_000) },
    ]);
    expect(await passageRattrapage(d, "u1")).toEqual({ retires: 0, misAJour: 0, interrompus: 1, envoyes: 0, aLaMain: 0 });
    const message = "Envoi interrompu : vérifie dans Metricool qu'il n'y est pas en double.";
    expect(d.majPost).toHaveBeenCalledWith(5, "u1", { postStatus: "failed", lastError: message });
    expect(d.signaler).toHaveBeenCalledWith("u1", expect.objectContaining({ id: 5 }), message);
    expect(d.retirer).not.toHaveBeenCalled();
    expect(d.mettreAJour).not.toHaveBeenCalled();
  });

  it("un raté sur un post n'arrête pas les autres", async () => {
    const d = deps([{ ...ENVOYE, id: 1, contentStatus: "draft" }, { ...ENVOYE, id: 3 }]);
    d.retirer.mockRejectedValueOnce(new Error("réseau"));
    expect(await passageRattrapage(d, "u1")).toEqual({ retires: 0, misAJour: 1, interrompus: 0, envoyes: 0, aLaMain: 0 });
  });

  it("en attente du client : part dès qu'il valide ; trop tard : échec et tâche, jamais envoyé après l'heure", async () => {
    const attente = { ...ENVOYE, metricoolRef: null, envoiMetricool: { attendClient: true } };
    const demain = new Date(MAINTENANT.getTime() + 24 * 3600_000);
    const d = deps([
      { ...attente, id: 1, scheduledFor: demain },
      { ...attente, id: 2, scheduledFor: demain },
      { ...attente, id: 3, scheduledFor: new Date(MAINTENANT.getTime() + 60_000) },
      { ...attente, id: 4, scheduledFor: demain, contentStatus: "draft" },
    ]);
    d.attendClient.mockImplementation(async (_u: string, p: any) => p.id === 2 || p.id === 3);
    expect(await passageRattrapage(d, "u1")).toEqual({ retires: 0, misAJour: 0, interrompus: 0, envoyes: 1, aLaMain: 0 });
    expect(d.envoyer.mock.calls.map((c: any) => c[1].id)).toEqual([1]);
    expect(d.majPost).toHaveBeenCalledWith(3, "u1", { postStatus: "failed", lastError: MESSAGE_CLIENT_TROP_TARD });
    expect(d.signaler).toHaveBeenCalledWith("u1", expect.objectContaining({ id: 3 }), MESSAGE_CLIENT_TROP_TARD);
    // Dévalidé entre-temps : il n'attend plus rien.
    expect(d.majPost).toHaveBeenCalledWith(4, "u1", { envoiMetricool: { attendClient: false } });
    expect(d.retirer).not.toHaveBeenCalled();
  });

  it("un envoi en échec n'est pas renvoyé seul, mais s'il attend le client il sort de Metricool", async () => {
    const d = deps([{ ...ENVOYE, id: 8, postStatus: "failed" }, { ...ENVOYE, id: 9, postStatus: "failed" }]);
    d.attendClient.mockImplementation(async (_u: string, p: any) => p.id === 8);
    expect(await passageRattrapage(d, "u1")).toEqual({ retires: 0, misAJour: 1, interrompus: 0, envoyes: 0, aLaMain: 0 });
    expect(d.mettreAJour.mock.calls.map((c: any) => c[1].id)).toEqual([8]);
  });

  it("une story que le client valide après son heure garde sa journée : à publier soi-même, jamais en échec avant minuit", async () => {
    // MAINTENANT : 11 h à Paris ; la story était prévue à 9 h.
    const story = { ...ENVOYE, metricoolRef: null, postFormat: "story", envoiMetricool: { attendClient: true }, scheduledFor: new Date("2026-12-21T08:00:00Z") };
    const d = deps([
      { ...story, id: 1 },
      { ...story, id: 2 },
      { ...story, id: 3, scheduledFor: new Date("2026-12-20T08:00:00Z") },
      { ...story, id: 4, postFormat: "feed_image" },
    ]);
    d.attendClient.mockImplementation(async (_u: string, p: any) => p.id === 2);
    expect(await passageRattrapage(d, "u1")).toEqual({ retires: 0, misAJour: 0, interrompus: 0, envoyes: 0, aLaMain: 1 });
    // Validée par le client : la tâche « Publier » du jour ; il attend encore : elle attend avec lui.
    expect(d.aLaMain.mock.calls.map((c: any) => c[1].id)).toEqual([1]);
    expect(d.envoyer).not.toHaveBeenCalled();
    // La veille, ou une photo : l'échec d'avant.
    expect(d.majPost.mock.calls.map((c: any) => c[0])).toEqual([3, 4]);
    expect(d.signaler.mock.calls.map((c: any) => c[1].id)).toEqual([3, 4]);
  });
});
