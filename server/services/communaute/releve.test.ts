import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MessageCommunaute, ReglageCommunaute } from "@shared/schema";
import { IgErreur } from "./instagram";
import { releverCompte, type CompteCommunaute, type DepsReleve } from "./releve";
import type { SortieTri } from "./tri-ia";

const MAINTENANT = new Date("2026-12-07T10:00:00Z");
const H = 3600_000;
const iso = (msAvant: number) => new Date(MAINTENANT.getTime() - msAvant).toISOString();

const compte: CompteCommunaute = {
  id: 6, userId: "u", projectId: 15, accountId: "ig6", accountName: "agencejmd", accessToken: "tok",
  permissions: ["instagram_business_basic", "instagram_business_manage_comments"],
};

function monde(o: { commentaires?: any[]; reglage?: Partial<ReglageCommunaute>; tri?: (texte: string) => Partial<SortieTri> } = {}) {
  const base: MessageCommunaute[] = [];
  let reglage: ReglageCommunaute = {
    socialAccountId: 6, userId: "u", projectId: 15, repondSeule: true, pauseJusqua: null, rodageJusqua: null, premierReleveLe: null,
    curseurCommentaires: null, curseurMessages: null, tacheGroupeeId: null, tacheGroupeeDate: null, tacheRevueId: null, revueVueLe: null,
    updatedAt: null, ...o.reglage,
  };
  let commentaires = o.commentaires ?? [];
  const deps: DepsReleve = {
    ig: {
      mediasRecents: vi.fn(async () => [{ id: "m1", timestamp: iso(48 * H), caption: "Le post", permalink: "p", thumbnail: null }]),
      commentairesDe: vi.fn(async () => commentaires),
      conversationsDepuis: vi.fn(async () => []),
      messagesDe: vi.fn(async () => []),
      masquerCommentaire: vi.fn(async () => {}),
      usageRecent: () => 0,
      remettreUsage: () => {},
    },
    trier: vi.fn(async (_u, _p, _c, lot) => new Map(lot.map((m: any) => [m.ref, {
      categorie: "simple", motif: "remerciement", prospect: false, raison: "merci", reponse: "Merci à toi !", ...o.tri?.(m.texte),
    } as SortieTri]))),
    reglage: vi.fn(async () => reglage),
    majReglage: vi.fn(async (_id, patch) => { reglage = { ...reglage, ...patch }; }),
    inserer: vi.fn(async (lignes) => {
      const nouveaux: MessageCommunaute[] = [];
      for (const l of lignes) {
        if (base.some((b) => b.externalId === l.externalId)) continue;
        const m = { id: base.length + 1, statut: "nouveau", ...l } as any as MessageCommunaute;
        base.push(m); nouveaux.push(m);
      }
      return nouveaux;
    }),
    majMessage: vi.fn(async (id, patch) => { Object.assign(base.find((b) => b.id === id)!, patch); }),
    marquerRepondus: vi.fn(async (_c, ids: string[]) => {
      for (const b of base) if (ids.includes(b.externalId) && b.statut === "reponse_en_attente") b.statut = "repondu_toi";
    }),
    envoyesDepuisNaya: vi.fn(async () => ({
      ids: new Set(base.flatMap((b) => (b.reponseExternalId ? [b.reponseExternalId] : []))), textes: new Set(base.flatMap((b) => (b.texteEnvoye ? [b.texteEnvoye] : []))),
    })),
    marquerTraites: vi.fn(async (_c, ids: string[]) => {
      for (const b of base) if (ids.includes(b.externalId) && ["a_toi", "a_verifier", "fenetre_fermee"].includes(b.statut)) b.statut = "repondu_toi";
    }),
    restesNouveaux: vi.fn(async () => base.filter((b) => b.statut === "nouveau")),
    auteurConnu: vi.fn(async () => false),
    texteDe: vi.fn(async () => null),
    contexteTri: vi.fn(async () => ({ compte: "agencejmd", voix: "", regles: [], exemples: [], dernieresReponses: [] })),
    idsEtHandlesPropres: vi.fn(async () => ({ ids: new Set(["own"]), handles: new Set(["agencejmd"]) })),
    handlesProspects: vi.fn(async () => new Set<string>()),
    reponsesAutoDuJour: vi.fn(async () => 0),
    postsNaya: vi.fn(async () => new Map([["m1", 77]])),
    now: () => MAINTENANT,
  };
  return { deps, base, get reglage() { return reglage; }, set commentaires(c: any[]) { commentaires = c; } };
}

const com = (id: string, texte: string, msAvant = H, from = { id: "u9", username: "lea" }, parentId: string | null = null) =>
  ({ id, texte, recuLe: iso(msAvant), auteurId: from.id, auteurHandle: from.username, parentId });

describe("releverCompte", () => {
  it("sans permission commentaires et sans messages → rien", async () => {
    const w = monde({ commentaires: [com("c1", "merci")] });
    const r = await releverCompte(w.deps, { ...compte, permissions: ["instagram_business_basic"] });
    expect(r).toEqual({ nouveaux: 0, reportes: false });
    expect(w.deps.ig.mediasRecents).not.toHaveBeenCalled();
  });

  it("premier relevé avec 40 « merci » simples → 0 réponse en attente, tous rien, rodage posé", async () => {
    const w = monde({ commentaires: Array.from({ length: 40 }, (_, i) => com(`c${i}`, "merci", (i + 1) * H)) });
    const r = await releverCompte(w.deps, compte);
    expect(r.nouveaux).toBe(40);
    expect(w.base.filter((m) => m.statut === "reponse_en_attente")).toHaveLength(0);
    expect(w.base.every((m) => m.statut === "rien")).toBe(true);
    expect(w.reglage.premierReleveLe).toEqual(MAINTENANT);
    expect(w.reglage.rodageJusqua?.toISOString()).toBe("2026-12-14T10:00:00.000Z");
    expect(w.reglage.curseurCommentaires).toEqual(MAINTENANT);
    expect(w.base[0]).toMatchObject({ contentId: 77, projectId: 15, mediaExternalId: "m1", type: "commentaire" });
  });

  it("relevé suivant, en rodage : un « merci » → réponse en attente à +2 h", async () => {
    const w = monde({
      commentaires: [com("c1", "merci", 10 * 60_000)],
      reglage: { premierReleveLe: new Date(MAINTENANT.getTime() - 24 * H), rodageJusqua: new Date(MAINTENANT.getTime() + 24 * H), curseurCommentaires: new Date(MAINTENANT.getTime() - H) },
    });
    await releverCompte(w.deps, compte);
    expect(w.base[0]).toMatchObject({ statut: "reponse_en_attente", brouillon: "Merci à toi !", categorie: "simple" });
    expect(w.base[0].envoyerApres?.toISOString()).toBe("2026-12-07T12:00:00.000Z");
  });

  it("même commentaire relu deux fois → inséré une fois", async () => {
    const w = monde({ commentaires: [com("c1", "merci")], reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") } });
    await releverCompte(w.deps, compte);
    const r2 = await releverCompte(w.deps, compte);
    expect(w.base).toHaveLength(1);
    expect(r2.nouveaux).toBe(0);
  });

  it("spam → commentaire masqué", async () => {
    const w = monde({ commentaires: [com("c1", "promo crypto")], tri: () => ({ categorie: "spam", motif: "spam", reponse: "" }), reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") } });
    await releverCompte(w.deps, compte);
    expect(w.deps.ig.masquerCommentaire).toHaveBeenCalledWith("c1", true, "tok");
    expect(w.base[0].statut).toBe("masque");
  });

  it("limite Instagram → curseur inchangé et reporté", async () => {
    const curseur = new Date("2026-12-07T08:00:00Z");
    const w = monde({ reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z"), curseurCommentaires: curseur } });
    (w.deps.ig.commentairesDe as any).mockRejectedValueOnce(new IgErreur("limite", "trop"));
    const r = await releverCompte(w.deps, compte);
    expect(r).toEqual({ nouveaux: 0, reportes: true });
    expect(w.reglage.curseurCommentaires).toEqual(curseur);
  });

  it("usage ≥ 80 % → reporté sans rien insérer", async () => {
    const w = monde({ commentaires: [com("c1", "merci")], reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") } });
    w.deps.ig.usageRecent = () => 85;
    const r = await releverCompte(w.deps, compte);
    expect(r.reportes).toBe(true);
    expect(w.base).toHaveLength(0);
  });

  it("compte sans projet → un simple passe en à toi", async () => {
    const w = monde({ commentaires: [com("c1", "merci", 10 * 60_000)], reglage: { projectId: null, premierReleveLe: new Date("2026-12-01T00:00:00Z") } });
    await releverCompte(w.deps, { ...compte, projectId: null });
    expect(w.base[0]).toMatchObject({ statut: "a_toi", brouillon: "Merci à toi !" });
  });

  it("réponse de l'auteur propre → rien ; le commentaire auquel elle répond → répondu par toi", async () => {
    const w = monde({
      commentaires: [com("c1", "trop bien", 3 * H), com("c2", "merci !", 2 * H, { id: "own", username: "agencejmd" }, "c1")],
      tri: () => ({ categorie: "a_toi", motif: "question" }),
      reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") },
    });
    await releverCompte(w.deps, compte);
    expect(w.base.find((m) => m.externalId === "c2")).toMatchObject({ statut: "rien", type: "reponse_commentaire", parentExternalId: "c1" });
    expect(w.base.find((m) => m.externalId === "c1")?.statut).toBe("repondu_toi");
  });

  it("plafond de 25 réponses auto par jour", async () => {
    const w = monde({
      commentaires: Array.from({ length: 5 }, (_, i) => com(`c${i}`, "merci", 10 * 60_000)),
      reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") },
    });
    (w.deps.reponsesAutoDuJour as any).mockResolvedValue(23);
    await releverCompte(w.deps, compte);
    expect(w.base.filter((m) => m.statut === "reponse_en_attente")).toHaveLength(2);
    expect(w.base.filter((m) => m.statut === "a_toi")).toHaveLength(3);
  });

  it("message privé : premier message d'un inconnu → à toi (nouvelle conversation) ; message propre → rien", async () => {
    process.env.INSTAGRAM_MESSAGES_SCOPE = "1";
    try {
      const w = monde({ reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") } });
      (w.deps.ig.conversationsDepuis as any).mockResolvedValue([{ id: "conv1", misAJour: iso(0) }]);
      (w.deps.ig.messagesDe as any).mockResolvedValue([
        { id: "x1", texte: "merci pour le post", recuLe: iso(20 * 60_000), auteurId: "u9", auteurHandle: "lea", auteurNom: null },
        { id: "x2", texte: "avec plaisir", recuLe: iso(10 * 60_000), auteurId: "ig6", auteurHandle: "agencejmd", auteurNom: null },
      ]);
      await releverCompte(w.deps, { ...compte, permissions: ["instagram_business_manage_messages"] });
      expect(w.base.find((m) => m.externalId === "x2")?.statut).toBe("rien");
      // Déjà répondu par le compte après lui : répondu par toi, pas de réponse auto.
      expect(w.base.find((m) => m.externalId === "x1")).toMatchObject({ statut: "repondu_toi", type: "message_prive", conversationId: "conv1" });
      expect(w.reglage.curseurMessages).toEqual(MAINTENANT);

      const w2 = monde({ reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") } });
      (w2.deps.ig.conversationsDepuis as any).mockResolvedValue([{ id: "conv2", misAJour: iso(0) }]);
      (w2.deps.ig.messagesDe as any).mockResolvedValue([
        { id: "y1", texte: "merci !", recuLe: iso(20 * 60_000), auteurId: "u7", auteurHandle: "max", auteurNom: null },
      ]);
      await releverCompte(w2.deps, { ...compte, permissions: ["instagram_business_manage_messages"] });
      expect(w2.base[0].statut).toBe("a_toi");
    } finally {
      delete process.env.INSTAGRAM_MESSAGES_SCOPE;
    }
  });
  it("réponse proposée non sûre (mention, lien) → à toi, jamais en attente", async () => {
    const w = monde({ commentaires: [com("c1", "merci", 10 * 60_000)], tri: () => ({ reponse: "Merci ! Suivez @promo_xyz" }), reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") } });
    await releverCompte(w.deps, compte);
    expect(w.base[0]).toMatchObject({ statut: "a_toi", brouillon: "Merci ! Suivez @promo_xyz" });
  });
  it("réponse en attente, puis Jeanne répond dans l'app → répondu par toi, plus d'envoi", async () => {
    const w = monde({ commentaires: [com("c1", "merci", 30 * 60_000)], reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") } });
    await releverCompte(w.deps, compte);
    expect(w.base[0].statut).toBe("reponse_en_attente");
    w.commentaires = [com("c1", "merci", 30 * 60_000), com("c2", "merci à toi !", 5 * 60_000, { id: "own", username: "agencejmd" }, "c1")];
    await releverCompte(w.deps, compte);
    expect(w.base.find((m) => m.externalId === "c1")?.statut).toBe("repondu_toi");
  });
  describe("un message « à toi » auquel Jeanne a répondu dans l'app", () => {
    const moi = { id: "own", username: "agencejmd" };
    const tom = { id: "u5", username: "tom" };
    const aToi = { tri: () => ({ categorie: "a_toi" as const, motif: "question" as const }), reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") } };
    const statut = (w: ReturnType<typeof monde>, id: string) => w.base.find((m) => m.externalId === id)?.statut;

    it("commentaire : il n'est plus à traiter", async () => {
      const c1 = com("c1", "tu fais des audits ?", 3 * H);
      const w = monde({ commentaires: [c1], ...aToi });
      await releverCompte(w.deps, compte);
      expect(statut(w, "c1")).toBe("a_toi");
      w.commentaires = [c1, com("c2", "oui, écris-moi", H, moi, "c1")];
      await releverCompte(w.deps, compte);
      expect(statut(w, "c1")).toBe("repondu_toi");
    });

    it("à plusieurs dans le fil, seule la personne nommée est traitée ; la question de l'autre reste", async () => {
      const fil = [com("c1", "c'est où ?", 5 * H), com("c2", "et le prix ?", 4 * H, tom, "c1")];
      const w = monde({ commentaires: fil, ...aToi });
      await releverCompte(w.deps, compte);
      w.commentaires = [...fil, com("c3", "@tom 40 euros", H, moi, "c1")];
      await releverCompte(w.deps, compte);
      expect([statut(w, "c1"), statut(w, "c2")]).toEqual(["a_toi", "repondu_toi"]);
      w.commentaires = [...fil, com("c3", "@tom 40 euros", H, moi, "c1"), com("c4", "à Paris", H / 2, moi, "c1")];
      await releverCompte(w.deps, compte);
      expect(statut(w, "c1")).toBe("repondu_toi");
    });

    it("la réponse envoyée par Naya à quelqu'un d'autre du fil ne ferme pas la question", async () => {
      const fil = [com("c1", "c'est où ?", 5 * H), com("c2", "merci", 4 * H, tom, "c1")];
      const w = monde({ commentaires: fil, ...aToi });
      await releverCompte(w.deps, compte);
      Object.assign(w.base.find((m) => m.externalId === "c2")!, { statut: "repondu_naya", reponseExternalId: "r9", texteEnvoye: "Merci à toi !" });
      w.commentaires = [...fil, com("r9", "Merci à toi !", H, moi, "c1")];
      await releverCompte(w.deps, compte);
      expect(statut(w, "c1")).toBe("a_toi");
    });

    it("message privé : répondu dans l'app, même après la fenêtre de 24 h", async () => {
      const x1 = { id: "x1", texte: "tu fais des audits ?", recuLe: iso(30 * H), auteurId: "u9", auteurHandle: "lea", auteurNom: null };
      const w = monde(aToi);
      w.deps.sourcePour = vi.fn(async () => ({ ...w.deps.ig, capacites: { commentaires: true, messages: true, masquer: false } }));
      (w.deps.ig.conversationsDepuis as any).mockResolvedValue([{ id: "conv1", misAJour: iso(0) }]);
      (w.deps.ig.messagesDe as any).mockResolvedValue([x1]);
      await releverCompte(w.deps, compte);
      w.base[0].statut = "fenetre_fermee";
      (w.deps.ig.messagesDe as any).mockResolvedValue([x1, { id: "x2", texte: "oui !", recuLe: iso(H), auteurId: "ig6", auteurHandle: "agencejmd", auteurNom: null }]);
      await releverCompte(w.deps, compte);
      expect(statut(w, "x1")).toBe("repondu_toi");
    });
  });
  it("messages restés « nouveau » (redémarrage pendant le tri) → triés au relevé suivant", async () => {
    const w = monde({ commentaires: [com("c1", "c'est combien ?", 30 * 60_000)], tri: () => ({ categorie: "a_toi", motif: "prix" }), reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") } });
    (w.deps.trier as any).mockRejectedValueOnce(new Error("redémarrage"));
    await expect(releverCompte(w.deps, compte)).rejects.toThrow();
    expect(w.base[0].statut).toBe("nouveau");
    await releverCompte(w.deps, compte);
    expect(w.base[0]).toMatchObject({ statut: "a_toi", important: true });
  });
  it("source Metricool : lit sans permission Instagram ; spam mis de côté sans masquer", async () => {
    const w = monde({ commentaires: [com("c1", "promo crypto")], tri: () => ({ categorie: "spam", motif: "spam", reponse: "" }), reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") } });
    const source = { ...w.deps.ig, capacites: { commentaires: true, messages: false, masquer: false } };
    w.deps.sourcePour = vi.fn(async () => source);
    await releverCompte(w.deps, { ...compte, permissions: [] });
    expect(w.deps.ig.masquerCommentaire).not.toHaveBeenCalled();
    expect(w.base[0]).toMatchObject({ categorie: "spam", statut: "rien" });
  });
  it("source Metricool : messages privés lus sans INSTAGRAM_MESSAGES_SCOPE", async () => {
    const w = monde({ reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") }, tri: () => ({ categorie: "a_toi", motif: "question" }) });
    (w.deps.ig.conversationsDepuis as any).mockResolvedValue([{ id: "conv9", misAJour: iso(0) }]);
    (w.deps.ig.messagesDe as any).mockResolvedValue([{ id: "z1", texte: "tu fais des audits ?", recuLe: iso(10 * 60_000), auteurId: "u7", auteurHandle: "max", auteurNom: null }]);
    w.deps.sourcePour = vi.fn(async () => ({ ...w.deps.ig, capacites: { commentaires: true, messages: true, masquer: false } }));
    await releverCompte(w.deps, { ...compte, permissions: [] });
    expect(w.base.find((m) => m.externalId === "z1")).toMatchObject({ type: "message_prive", statut: "a_toi" });
  });
  it("page LinkedIn : une réponse signée du nom de la page est la sienne → rien", async () => {
    const w = monde({
      commentaires: [com("li1", "Super analyse", 3 * H, { id: "Camille Durand", username: "Camille Durand" }), com("li2", "Merci Camille !", 2 * H, { id: "Agence JMD", username: "Agence JMD" }, "li1")],
      tri: () => ({ categorie: "a_toi", motif: "question" }),
      reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") },
    });
    w.deps.sourcePour = vi.fn(async () => ({ ...w.deps.ig, capacites: { commentaires: true, messages: false, masquer: false } }));
    await releverCompte(w.deps, { ...compte, id: -6238528, accountId: "urn:li:organization:839", permissions: [], nomsPropres: ["Agence JMD"] });
    expect(w.base.find((m) => m.externalId === "li2")?.statut).toBe("rien");
    expect(w.base.find((m) => m.externalId === "li1")?.statut).toBe("repondu_toi");
  });
  it("page LinkedIn : un commentaire signé de l'identifiant de la page (lu par la source) est le sien → rien", async () => {
    const w = monde({
      commentaires: [com("li3", "La lecture complète : https://agencejmd.com/article", 2 * H, { id: "urn:li:organization:839", username: "urn:li:organization:839" })],
      reglage: { premierReleveLe: new Date("2026-12-01T00:00:00Z") },
    });
    w.deps.sourcePour = vi.fn(async () => ({ ...w.deps.ig, selfId: () => "urn:li:organization:839", capacites: { commentaires: true, messages: false, masquer: false } }));
    await releverCompte(w.deps, { ...compte, id: -6238528, accountId: "linkedin:6238528", permissions: [], nomsPropres: ["Agence JMD"] });
    expect(w.base[0]).toMatchObject({ statut: "rien", categorie: "rien" });
    expect(w.deps.trier).not.toHaveBeenCalled();
  });
});
