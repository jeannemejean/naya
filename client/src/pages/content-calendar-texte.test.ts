// « Générer par IA » dans la fenêtre du calendrier : quel chemin, et ce qui revient au formulaire.
import { describe, it, expect, vi, afterEach } from "vitest";
import { demanderTexte } from "./content-calendar-texte";

const formulaire = { title: "Trois façons", body: "", platform: "linkedin", goal: "awareness", pillar: "" };
const repondre = (status: number, corps: unknown) => {
  const f = vi.fn(async (_u: string, _i?: any) => ({ ok: status < 400, status, json: async () => corps }));
  vi.stubGlobal("fetch", f);
  return f;
};
afterEach(() => vi.unstubAllGlobals());

describe("demanderTexte", () => {
  it("un post qui existe : la rédaction de l'atelier, avec ce qui est écrit dans la fenêtre ; seul le texte change", async () => {
    const f = repondre(200, { body: "Le texte" });
    expect(await demanderTexte({ postId: 283, projectId: 15, form: formulaire })).toEqual({ body: "Le texte" });
    expect(f.mock.calls[0][0]).toBe("/api/atelier/posts/283/proposer");
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ texte: "", titre: "Trois façons" });
  });
  it("un nouveau post : le titre écrit reste, un titre vide est rempli, l'intention aussi", async () => {
    repondre(200, { title: "Proposé", body: "Le texte", intent: "awareness" });
    expect(await demanderTexte({ postId: null, projectId: 15, form: formulaire })).toEqual({ body: "Le texte", intent: "awareness" });
    const f = repondre(200, { title: "Proposé", body: "Le texte", intent: null });
    expect(await demanderTexte({ postId: null, projectId: null, form: { ...formulaire, title: " " } })).toEqual({ body: "Le texte", title: "Proposé", intent: "" });
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ platform: "linkedin", goal: "awareness", projectId: null });
  });
  it("refus ou texte vide : une erreur avec son code, jamais un champ vidé", async () => {
    repondre(400, { message: "marque_absente" });
    await expect(demanderTexte({ postId: null, projectId: 15, form: formulaire })).rejects.toThrow("marque_absente");
    repondre(200, { body: "" });
    await expect(demanderTexte({ postId: 283, projectId: 15, form: formulaire })).rejects.toThrow("redaction_failed");
  });
});
