// Rectificatifs BOAMP dans le passage de veille (spec 2026-12-09). Aucun réseau, aucune base.
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../claude", () => ({ callClaudeDetailed: vi.fn(), assertNotTruncated: vi.fn() }));
const { passageVeilleAO, _reinitialiserEchecs, prevenirSi } = await import("./pipeline");
import type { Existant } from "./dedupe";
import type { Fetch } from "./sources";
import type { DepsVeilleAO } from "./pipeline";

const MAINTENANT = new Date("2026-12-09T06:00:00Z");
const original = { idweb: "26-108811", nature: "APPEL_OFFRE", etat: "INITIAL", objet: "Campagne de communication de la ville", nomacheteur: "Ville", dateparution: "2026-12-07", datelimitereponse: "2026-12-14T11:00:00+00:00", contractfolderid: "698f10cf-e76c-4a30-aff2-1187428a0eec", annonce_lie: null, donnees: "{}" };
const rectif = { ...original, idweb: "26-115148", etat: "RECTIFICATIF", dateparution: "2026-12-08", datelimitereponse: "2026-12-18T11:00:00+00:00", annonce_lie: ["26-108811"], donnees: JSON.stringify({ x: { "efbc:ChangeDescription": { "#text": "Report de la date limite." } } }) };
const annulation = { idweb: "26-118782", nature: "ANNULATION", etat: "INITIAL", dateparution: "2026-12-08", annonce_lie: ["26-95135"], donnees: JSON.stringify({ MAPA: { annulation: { infosAnnulation: "Sans suite." } } }) };

const ligne = (o: Partial<Existant> = {}): Existant => ({
  id: 1, source: "boamp", sourceId: "26-108811", reference: "BOAMP 26-108811", lienAvis: null, objet: original.objet,
  acheteur: "Ville", dateLimite: new Date("2026-12-14T11:00:00Z"), avisLies: [], dossier: null, statut: "repere", ...o,
});

/** Collecte : `collecte` ; suivi (requête annonce_lie) : `suivi`. */
function fetchDe(collecte: unknown[], suivi: unknown[]): { fetch: Fetch; urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    fetch: async (url) => {
      urls.push(url);
      const where = new URL(url).searchParams.get("where") ?? "";
      const results = where.includes("annonce_lie in") || where.includes("contractfolderid in") ? suivi : collecte;
      return { ok: true, status: 200, json: async () => ({ total_count: results.length, results }) };
    },
  };
}

function deps(existants: Existant[], f: Fetch, over: Partial<DepsVeilleAO> = {}) {
  const d: DepsVeilleAO = {
    fetch: f,
    existants: vi.fn(async () => existants),
    inserer: vi.fn(async () => {}),
    rafraichir: vi.fn(async () => {}),
    contexte: vi.fn(async () => ""),
    qualifier: vi.fn(async () => { throw new Error("pas d'IA attendue"); }),
    estBloquee: vi.fn(async () => false),
    modifier: vi.fn(async (_u, id, m) => ({ id, statut: "repere", objet: original.objet, projectId: null, modif: { avisId: m.avisId, type: m.type, publieLe: m.publieLe, ancienneDateLimite: null, nouvelleDateLimite: m.dateLimite?.toISOString() ?? null, resume: m.resume, lien: m.lien } })),
    prevenir: vi.fn(async () => {}),
    ...over,
  };
  return d;
}

beforeEach(() => _reinitialiserEchecs());

describe("rectificatif collecté par la veille", () => {
  it("n'est ni requalifié ni inséré : il modifie la ligne d'origine", async () => {
    const { fetch } = fetchDe([rectif], []);
    const d = deps([ligne()], fetch);
    const b = await passageVeilleAO("u1", d, { maintenant: MAINTENANT, sources: ["boamp"] });
    expect(d.qualifier).not.toHaveBeenCalled();
    expect(d.inserer).not.toHaveBeenCalled();
    expect(b.nouveaux).toBe(0);
    expect(b.modifies).toBe(1);
    const [, id, m] = (d.modifier as any).mock.calls[0];
    expect(id).toBe(1);
    expect(m).toMatchObject({ avisId: "26-115148", type: "rectificatif", resume: "Report de la date limite." });
    expect(m.dateLimite.toISOString()).toBe("2026-12-18T11:00:00.000Z");
  });

  it("sans `modifier` (ancien branchement) : comportement inchangé, rien n'est rattaché", async () => {
    const { fetch } = fetchDe([rectif], []);
    const d = deps([ligne()], fetch, { modifier: undefined, prevenir: undefined, qualifier: vi.fn(async () => { throw new Error("x"); }) });
    const b = await passageVeilleAO("u1", d, { maintenant: MAINTENANT, sources: ["boamp"] });
    expect(b.modifies).toBe(0);
  });
});

describe("suivi des modifications", () => {
  it("interroge le BOAMP sur les n° suivis et rattache l'annulation", async () => {
    const { fetch, urls } = fetchDe([], [annulation]);
    const d = deps([ligne({ id: 7, sourceId: "26-95135", dateLimite: null })], fetch);
    const b = await passageVeilleAO("u1", d, { maintenant: MAINTENANT, sources: ["boamp"] });
    const suivi = urls.map((u) => new URL(u).searchParams.get("where") ?? "").find((w) => w.includes("annonce_lie in"));
    expect(suivi).toContain(`"26-95135"`);
    expect(suivi).toContain("dateparution>=date'2026-12-02'");
    expect((d.modifier as any).mock.calls[0][1]).toBe(7);
    expect((d.modifier as any).mock.calls[0][2].type).toBe("annulation");
    expect(b.modifies).toBe(1);
  });

  it("une modification déjà appliquée (modifier → null) n'est pas comptée ni signalée", async () => {
    const { fetch } = fetchDe([], [annulation]);
    const d = deps([ligne({ id: 7, sourceId: "26-95135", dateLimite: null })], fetch, { modifier: vi.fn(async () => null) });
    const b = await passageVeilleAO("u1", d, { maintenant: MAINTENANT, sources: ["boamp"] });
    expect(b.modifies).toBe(0);
    expect(d.prevenir).not.toHaveBeenCalled();
  });

  it("le suivi qui échoue n'interrompt pas le passage (erreur de source, pas de passage)", async () => {
    const f: Fetch = async (url) => {
      if ((new URL(url).searchParams.get("where") ?? "").includes("annonce_lie in")) throw new Error("boom");
      return { ok: true, status: 200, json: async () => ({ total_count: 0, results: [] }) };
    };
    const b = await passageVeilleAO("u1", deps([ligne()], f), { maintenant: MAINTENANT, sources: ["boamp"] });
    expect(b.erreursSources.some((e) => e.startsWith("suivi:"))).toBe(true);
    expect(b.erreursSources.some((e) => e.startsWith("passage:"))).toBe(false);
  });

  it("rien à suivre : aucune requête de suivi", async () => {
    const { fetch, urls } = fetchDe([], []);
    await passageVeilleAO("u1", deps([ligne({ statut: "ecarte" })], fetch), { maintenant: MAINTENANT, sources: ["boamp"] });
    expect(urls.some((u) => (new URL(u).searchParams.get("where") ?? "").includes("annonce_lie in"))).toBe(false);
  });

  it("paquets de 40 n° au plus", async () => {
    const lignes = Array.from({ length: 45 }, (_, i) => ligne({ id: i + 1, sourceId: `26-${100000 + i}` }));
    const { fetch, urls } = fetchDe([], []);
    await passageVeilleAO("u1", deps(lignes, fetch), { maintenant: MAINTENANT, sources: ["boamp"] });
    expect(urls.filter((u) => (new URL(u).searchParams.get("where") ?? "").includes("annonce_lie in"))).toHaveLength(2);
  });
});

describe("prevenirSi", () => {
  const modif = { avisId: "26-1", type: "rectificatif" as const, publieLe: "2026-12-08", ancienneDateLimite: null, nouvelleDateLimite: null, resume: null, lien: null };
  it("seulement si Jeanne travaille dessus", () => {
    expect(prevenirSi("repere")).toBe(false);
    expect(prevenirSi("ecarte")).toBe(false);
    expect(prevenirSi("premier_jet_pret")).toBe(true);
    expect(prevenirSi("en_redaction")).toBe(true);
    expect(prevenirSi("depose")).toBe(true);
    expect(modif.type).toBe("rectificatif");
  });

  it("une modification sur un avis en rédaction déclenche prevenir", async () => {
    const { fetch } = fetchDe([rectif], []);
    const d = deps([ligne({ statut: "en_redaction" })], fetch, {
      modifier: vi.fn(async (_u, id, m) => ({ id, statut: "en_redaction", objet: original.objet, projectId: 15, modif: { ...modif, avisId: m.avisId } })),
    });
    await passageVeilleAO("u1", d, { maintenant: MAINTENANT, sources: ["boamp"] });
    expect(d.prevenir).toHaveBeenCalledTimes(1);
    expect((d.prevenir as any).mock.calls[0][1]).toMatchObject({ id: 1, objet: original.objet, projectId: 15 });
  });
});

describe("corrections de la relecture (passage)", () => {
  it("passage suivant : un rectificatif déjà rattaché n'est ni requalifié ni réinséré", async () => {
    const { fetch } = fetchDe([rectif], []);
    const d = deps([ligne({ avisLies: ["26-115148"] })], fetch);
    const b = await passageVeilleAO("u1", d, { maintenant: MAINTENANT, sources: ["boamp"] });
    expect(d.qualifier).not.toHaveBeenCalled();
    expect(d.inserer).not.toHaveBeenCalled();
    expect(b.nouveaux).toBe(0);
    expect(d.modifier).not.toHaveBeenCalled();
  });

  it("original et rectificatif dans le même passage : seul l'original est inséré, puis modifié", async () => {
    // Original jouable (date limite à plus de 6 jours) ; ordre BOAMP : le plus récent d'abord.
    const { fetch } = fetchDe([rectif, { ...original, datelimitereponse: "2026-12-20T11:00:00+00:00" }], []);
    let insere = false;
    const d = deps([], fetch, {
      existants: vi.fn(async () => (insere ? [ligne({ id: 40 })] : [])),
      inserer: vi.fn(async () => { insere = true; }),
      qualifier: vi.fn(async () => ({ valeur: { dansPerimetre: true, motifHorsPerimetre: null, capacites: "a_verifier_rc", motifCapacites: null, score: "moyen", raisonScore: "R.", offresJmd: [], bloquants: [], piecesExigees: null, criteresPonderation: null, montantEstimeHt: null, resume: "R." }, coutEur: 0.01 })),
    });
    const b = await passageVeilleAO("u1", d, { maintenant: MAINTENANT, sources: ["boamp"] });
    expect(d.qualifier).toHaveBeenCalledTimes(1);
    expect((d.inserer as any).mock.calls[0][1][0].sourceId).toBe("26-108811");
    expect((d.modifier as any).mock.calls.map((c: any[]) => [c[1], c[2].avisId])).toEqual([[40, "26-115148"]]);
    expect(b.modifies).toBe(1);
  });

  it("plusieurs modifications : appliquées du plus ancien au plus récent, chacune une fois", async () => {
    const r2 = { ...rectif, idweb: "26-120000", dateparution: "2026-12-08", datelimitereponse: "2027-01-08T11:00:00+00:00", annonce_lie: ["26-108811", "26-115148"] };
    const r1 = { ...rectif, dateparution: "2026-12-07" };
    const { fetch } = fetchDe([r2, r1], [r1, r2]);
    const d = deps([ligne()], fetch);
    await passageVeilleAO("u1", d, { maintenant: MAINTENANT, sources: ["boamp"] });
    expect((d.modifier as any).mock.calls.map((c: any[]) => c[2].avisId)).toEqual(["26-115148", "26-120000"]);
  });

  it("sans `modifier` : le rectificatif suit l'ancien chemin (qualifié comme un avis)", async () => {
    const { fetch } = fetchDe([rectif], []);
    const qualifier = vi.fn(async () => { throw new Error("x"); });
    await passageVeilleAO("u1", deps([ligne()], fetch, { modifier: undefined, prevenir: undefined, qualifier }), { maintenant: MAINTENANT, sources: ["boamp"] });
    expect(qualifier).toHaveBeenCalledTimes(1);
  });
});
