import { describe, expect, it, vi } from "vitest";
import { engagementDuJour, type DepsEngagement, type LecteurLi } from "./jour";
import { cleReaction, clesDesLeads, indexerLeads, type PersonneVue } from "./regles";
import { BudgetEpuise, ErreurUnipile, type PersonneLi } from "./unipile";

const MAINTENANT = new Date("2026-12-08T07:00:00Z"); // mardi
const pers = (id: string, x: Partial<PersonneLi> = {}): PersonneLi => ({ providerId: id, nom: `Nom ${id}`, titre: "Fondatrice", profilUrl: `https://linkedin.com/in/${id}`, entreprise: false, relationDirecte: false, ...x });

function monde(o: {
  reactions?: PersonneLi[]; commentaires?: PersonneLi[]; abonnes?: PersonneLi[]; abonnesConnus?: string[];
  forme?: string; tri?: (cles: string[]) => any[]; dejaVues?: [string, string][]; enrichis?: number;
  lecteurErreur?: Error; commentairesIg?: { handle: string; postCle: string; texteDuPost: string }[];
  identite?: any; enAttente?: { cle: string; leadId: number; createdAt: string; valide?: boolean; vivant?: boolean }[]; revueDeja?: boolean; actif?: boolean;
  jour?: "deja" | "premier" | "suite"; erreurPost?: Error; erreurAbonnes?: Error; erreurMoi?: Error;
} = {}) {
  const notes = new Map<string, any>();
  const leads: any[] = [];
  const enrichir = vi.fn(async (_u: string, _c: number, _l: number, _i: string | null) => true);
  const creerRevue = vi.fn(async () => {});
  const restriction = vi.fn(async () => {});
  const archiverLead = vi.fn(async () => {});
  const ajouterAbonnes = vi.fn(async (_u: string, _ids: string[]) => {});
  const trier = vi.fn(async (_u: string, _e: number, prompt: string) => {
    const cles = [...prompt.matchAll(/\[((?:li|ig):[^\]]+)\]/g)].map((m) => m[1]);
    return JSON.stringify({ personnes: (o.tri ?? ((cs) => cs.map((cle, i) => ({ cle, dedans: true, campagneId: 6, rang: i + 1, raison: "dans la cible" }))))(cles) });
  });
  let appelsReactions = 0;
  const lecteur: LecteurLi = {
    lectures: 0,
    moi: async () => { if (o.erreurMoi) throw o.erreurMoi; return "MOI"; },
    posts: async () => [{ socialId: "urn:li:activity:1", texte: "Notre regard sur la saison", publieLe: "2026-12-05T09:00:00Z" }],
    socialIdDe: async (urn) => urn,
    reactions: async () => {
      appelsReactions++;
      if (o.erreurPost && appelsReactions === 1) throw o.erreurPost;
      if (o.lecteurErreur && appelsReactions > 1) throw o.lecteurErreur;
      return o.reactions ?? [];
    },
    commentaires: async () => o.commentaires ?? [],
    abonnes: async () => { if (o.erreurAbonnes) throw o.erreurAbonnes; return o.abonnes ?? []; },
  };
  const deps: DepsEngagement = {
    actif: () => o.actif ?? true,
    aujourdhui: () => "2026-12-08",
    ouvre: async () => (iso: string) => ![0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay()),
    paires: async () => [{ personnel: 16, entreprise: 15 }],
    lecteur: async () => lecteur,
    postsEntreprise: async () => [{ cle: "mc:9", texte: "Coulisses d'un shooting", media: null, publieLe: "2026-12-04T09:00:00Z", linkedinUrn: "urn:li:ugcPost:9", instagramUrl: null }],
    commentairesIg: async () => o.commentairesIg ?? [],
    postsConnus: async () => new Map(),
    classer: async (_u, _p, prompt) => JSON.stringify({ posts: [...prompt.matchAll(/\[([^\]]+)\]/g)].map((m) => ({ cle: m[1], forme: o.forme ?? "regard", idee: `idée de ${m[1]}` })) }),
    enregistrerPosts: async () => {},
    abonnesConnus: async () => new Set(o.abonnesConnus ?? ["X"]),
    ajouterAbonnes,
    contexte: async () => ({ clesLeads: new Set(), bloque: () => false, clientes: new Set(), dejaVues: new Map(o.dejaVues ?? []) }),
    campagnes: async () => [{ id: 6, nom: "Saisons", cible: "marques de mode", audience: "froid" }],
    trier,
    identifierIg: async () => o.identite ?? null,
    noter: async (_u, _p, ligne) => { notes.set(ligne.cle, { ...notes.get(ligne.cle), ...ligne }); },
    enrichisDepuis: async () => o.enrichis ?? 0,
    creerLead: async (_u, data) => { leads.push(data); return { id: 100 + leads.length }; },
    enrichir,
    reserverJour: async () => o.jour ?? (o.abonnesConnus && o.abonnesConnus.length === 0 ? "premier" : "suite"),
    enAttente: async () => (o.enAttente ?? [...notes.values()].filter((n) => n.statut === "en_attente").map((n) => ({ cle: n.cle, leadId: n.leadId, createdAt: "2026-12-08T07:00:00Z" })))
      .map((e) => ({ valide: false, vivant: true, ...e })),
    marquer: async (_u, cle, statut) => { notes.set(cle, { ...notes.get(cle), cle, statut }); },
    archiverLead,
    revueCetteSemaine: async () => o.revueDeja ?? false,
    creerRevue,
    restriction,
  };
  return { deps, notes, leads, enrichir, creerRevue, restriction, archiverLead, trier, ajouterAbonnes };
}

describe("engagementDuJour", () => {
  it("inactif : rien ne tourne", async () => {
    const m = monde({ actif: false, reactions: [pers("A")] });
    const r = await engagementDuJour("u", MAINTENANT, m.deps);
    expect(r.vues).toBe(0);
    expect(m.notes.size).toBe(0);
  });

  it("premier passage : tout est noté vu, rien n'est proposé", async () => {
    const m = monde({ abonnesConnus: [], reactions: [pers("A")], abonnes: [pers("B")] });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect([...m.notes.values()].map((n) => n.statut)).toEqual(["ancien", "ancien"]);
    expect(m.leads).toHaveLength(0);
    expect(m.trier).not.toHaveBeenCalled();
  });

  it("deux réactions de la même personne : une seule fiche", async () => {
    const m = monde({ reactions: [pers("A")], commentaires: [pers("A")] });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.leads).toHaveLength(1);
    expect([...m.notes.keys()]).toEqual(["li:A"]);
  });

  it("une entreprise et moi-même ne sont jamais proposés", async () => {
    const m = monde({ reactions: [pers("C", { entreprise: true }), pers("MOI")] });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.leads).toHaveLength(0);
    expect(m.notes.get("li:C")?.statut).toBe("hors_cible");
    expect(m.notes.get("li:MOI")?.statut).toBe("hors_cible");
  });

  it("hors cible : noté, pas de prospect créé", async () => {
    const m = monde({ reactions: [pers("A")], tri: (cs) => cs.map((cle) => ({ cle, dedans: false, campagneId: null, rang: 1, raison: "agence" })) });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.notes.get("li:A")).toMatchObject({ statut: "hors_cible", raison: "agence" });
    expect(m.leads).toHaveLength(0);
  });

  it("retenue : prospect créé non validé dans la campagne choisie, puis enrichi", async () => {
    const m = monde({ reactions: [pers("A")] });
    const r = await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.leads[0]).toMatchObject({ prospectionCampaignId: 6, name: "Nom A", role: "Fondatrice", linkedinUrl: "https://linkedin.com/in/A", linkedinProviderId: "A", tags: ["engagement"], stage: "identified" });
    expect(m.leads[0].validatedAt ?? null).toBeNull();
    expect(m.enrichir).toHaveBeenCalledWith("u", 6, 101, expect.any(String));
    expect(m.notes.get("li:A")).toMatchObject({ statut: "en_attente", leadId: 101, campagneId: 6 });
    expect(r.enrichies).toBe(1);
  });

  it("post regard : l'idée part comme angle ; post lifestyle : aucun angle", async () => {
    const a = monde({ reactions: [pers("A")], forme: "regard" });
    await engagementDuJour("u", MAINTENANT, a.deps);
    expect(a.enrichir.mock.calls[0][3]).toMatch(/^idée de /);
    const b = monde({ reactions: [pers("A")], forme: "lifestyle" });
    await engagementDuJour("u", MAINTENANT, b.deps);
    expect(b.enrichir.mock.calls[0][3]).toBeNull();
  });

  it("un abonné n'emporte aucune idée de post", async () => {
    const m = monde({ abonnes: [pers("N")] });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.notes.get("li:N")).toMatchObject({ reaction: "abonne", compte: "perso" });
    expect(m.enrichir.mock.calls[0][3]).toBeNull();
  });

  it("au-delà de 20 enrichissements dans la semaine : la personne attend en vu", async () => {
    const m = monde({ reactions: [pers("A"), pers("B")], enrichis: 19 });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.enrichir).toHaveBeenCalledTimes(1);
    expect(m.notes.get("li:B")?.statut).toBe("vu");
  });

  it("un prospect écarté par l'analyse complète devient hors cible", async () => {
    const m = monde({ reactions: [pers("A")] });
    m.enrichir.mockResolvedValueOnce(false);
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.notes.get("li:A")?.statut).toBe("hors_cible");
    expect(m.archiverLead).toHaveBeenCalledWith("u", 101);
  });

  it("une restriction arrête le relevé et le tri tourne sur ce qui a été lu", async () => {
    const m = monde({ reactions: [pers("A")], lecteurErreur: new ErreurUnipile(403, { type: "errors/account_restricted" }) });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.restriction).toHaveBeenCalled();
    expect(m.leads).toHaveLength(1);
  });

  it("budget épuisé : le relevé s'arrête sans signaler de restriction", async () => {
    const m = monde({ reactions: [pers("A")], lecteurErreur: new BudgetEpuise() });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.restriction).not.toHaveBeenCalled();
    expect(m.leads).toHaveLength(1);
  });

  it("une relation directe ne part pas dans une campagne froid", async () => {
    const m = monde({ reactions: [pers("A", { relationDirecte: true })] });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.trier).not.toHaveBeenCalled();
    // Pas notée : elle sera reconsidérée si une campagne pour relations directes apparaît.
    expect(m.notes.has("li:A")).toBe(false);
  });

  it("Instagram : qui est derrière est retrouvé, puis trié", async () => {
    const m = monde({
      commentairesIg: [{ handle: "maisonlu", postCle: "ig:m1", texteDuPost: "Notre regard" }],
      identite: { nom: "Lucie Durand", titre: "fondatrice", marque: "Maison Lu", linkedinUrl: "https://linkedin.com/in/lucie", providerId: null },
    });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.leads[0]).toMatchObject({ name: "Lucie Durand", company: "Maison Lu", linkedinUrl: "https://linkedin.com/in/lucie", instagramUrl: "https://instagram.com/maisonlu" });
    expect(m.notes.get("ig:maisonlu")).toMatchObject({ reseau: "instagram", compte: "instagram", reaction: "commentaire" });
  });

  it("Instagram introuvable : noté introuvable, pas de tri", async () => {
    const m = monde({ commentairesIg: [{ handle: "maisonlu", postCle: "ig:m1", texteDuPost: "x" }], identite: null });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.notes.get("ig:maisonlu")?.statut).toBe("introuvable");
    expect(m.trier).not.toHaveBeenCalled();
  });

  it("tâche de revue : une seule par semaine, seulement s'il y a quelqu'un", async () => {
    const a = monde({ reactions: [pers("A")] });
    await engagementDuJour("u", MAINTENANT, a.deps);
    expect(a.creerRevue).toHaveBeenCalledTimes(1);
    const b = monde({ reactions: [pers("A")], revueDeja: true });
    await engagementDuJour("u", MAINTENANT, b.deps);
    expect(b.creerRevue).not.toHaveBeenCalled();
    const c = monde({});
    await engagementDuJour("u", MAINTENANT, c.deps);
    expect(c.creerRevue).not.toHaveBeenCalled();
  });

  it("expiration à 21 jours : statut expire, prospect archivé", async () => {
    const m = monde({ enAttente: [{ cle: "li:V", leadId: 55, createdAt: "2026-11-10T09:00:00Z" }, { cle: "li:W", leadId: 56, createdAt: "2026-12-01T09:00:00Z" }] });
    const r = await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.notes.get("li:V")?.statut).toBe("expire");
    expect(m.notes.get("li:W")).toBeUndefined();
    expect(m.archiverLead).toHaveBeenCalledWith("u", 55);
    expect(r.expirees).toBe(1);
  });

  it("expiration : une personne validée ailleurs passe retenue, jamais archivée", async () => {
    const m = monde({ enAttente: [{ cle: "li:V", leadId: 55, createdAt: "2026-11-10T09:00:00Z", valide: true }] });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.notes.get("li:V")?.statut).toBe("retenu");
    expect(m.archiverLead).not.toHaveBeenCalled();
  });

  it("expiration : un prospect déjà supprimé n'est pas archivé de nouveau", async () => {
    const m = monde({ enAttente: [{ cle: "li:V", leadId: 55, createdAt: "2026-11-10T09:00:00Z", vivant: false }] });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.notes.get("li:V")?.statut).toBe("expire");
    expect(m.archiverLead).not.toHaveBeenCalled();
  });

  it("la tâche de revue ne compte que les personnes encore à revoir", async () => {
    const m = monde({ enAttente: [{ cle: "li:V", leadId: 55, createdAt: "2026-12-07T09:00:00Z", vivant: false }, { cle: "li:W", leadId: 56, createdAt: "2026-12-07T09:00:00Z", valide: true }] });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.creerRevue).not.toHaveBeenCalled();
  });

  it("déjà passé aujourd'hui : rien ne tourne", async () => {
    const m = monde({ jour: "deja", reactions: [pers("A")] });
    const r = await engagementDuJour("u", MAINTENANT, m.deps);
    expect(r.vues).toBe(0);
    expect(m.leads).toHaveLength(0);
  });

  it("sans abonné connu, ce n'est pas pour autant un premier passage", async () => {
    const m = monde({ jour: "suite", abonnesConnus: [], commentairesIg: [{ handle: "maisonlu", postCle: "ig:m1", texteDuPost: "x" }],
      identite: { nom: "Lucie Durand", titre: "fondatrice", marque: "Maison Lu", linkedinUrl: "https://linkedin.com/in/lucie", providerId: null } });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.leads).toHaveLength(1);
  });

  it("un 403 sur un post : on saute ce post, le compte n'est pas mis en pause", async () => {
    const m = monde({ reactions: [pers("A")], erreurPost: new ErreurUnipile(403, { type: "errors/forbidden" }) });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.restriction).not.toHaveBeenCalled();
    expect(m.leads).toHaveLength(1); // le post suivant a été lu
  });

  // 10 au 16 déc. 2026 : la liste d'abonnés refusée (400) coupait tout, les réactions et les
  // commentaires n'ont jamais été lus.
  it("un 400 sur les abonnés : les réactions sont lues quand même, le compte n'est pas mis en pause", async () => {
    const m = monde({ reactions: [pers("A")], erreurAbonnes: new ErreurUnipile(400, { type: "errors/invalid_parameters" }) });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.restriction).not.toHaveBeenCalled();
    expect(m.leads).toHaveLength(1);
  });

  it("identité illisible (400) : aucune autre lecture, Naya pourrait proposer l'utilisatrice elle-même", async () => {
    const m = monde({ reactions: [pers("A")], erreurMoi: new ErreurUnipile(400, { type: "errors/invalid_parameters" }) });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.leads).toHaveLength(0);
  });

  it("première lecture réussie des abonnés : la photo est prise, les abonnés de toujours ne sont pas des nouveaux", async () => {
    const m = monde({ jour: "suite", abonnesConnus: [], abonnes: [pers("ANCIEN")], reactions: [pers("A")] });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.ajouterAbonnes).toHaveBeenCalledWith("u", ["ANCIEN"]);
    expect(m.notes.has("li:ANCIEN")).toBe(false);
    expect(m.leads).toHaveLength(1); // la réaction, elle, est récente
  });

  it("un vrai signal de restriction met le compte en pause", async () => {
    const m = monde({ reactions: [pers("A")], erreurPost: new ErreurUnipile(403, { type: "errors/account_restricted" }) });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.restriction).toHaveBeenCalled();
  });

  it("chaque identification Instagram compte dans le plafond de la semaine", async () => {
    const m = monde({ enrichis: 19, commentairesIg: [{ handle: "a", postCle: "ig:1", texteDuPost: "x" }, { handle: "b", postCle: "ig:1", texteDuPost: "x" }] });
    const ident = vi.fn(async () => null);
    m.deps.identifierIg = ident;
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(ident).toHaveBeenCalledTimes(1);
    expect(m.notes.get("ig:a")).toMatchObject({ statut: "introuvable" });
    expect(m.notes.get("ig:a")?.enrichiLe).toBeInstanceOf(Date);
  });

  it("deux personnes, la même au nom près (Instagram puis LinkedIn) : un seul prospect", async () => {
    const m = monde({
      reactions: [pers("L", { nom: "Lucie Durand", profilUrl: "https://linkedin.com/in/lucie" })],
      commentairesIg: [{ handle: "maisonlu", postCle: "ig:m1", texteDuPost: "x" }],
      identite: { nom: "Lucie Durand", titre: "fondatrice", marque: "Maison Lu", linkedinUrl: "https://linkedin.com/in/lucie", providerId: null },
    });
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.leads).toHaveLength(1);
  });
});

describe("engagementDuJour (petits défauts)", () => {
  it("aucune campagne pour son audience : la personne n'est pas notée, elle sera reconsidérée quand une campagne existera", async () => {
    const m = monde({ reactions: [pers("A")] });
    m.deps.campagnes = async () => [];
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(m.notes.has("li:A")).toBe(false);
    expect(m.trier).not.toHaveBeenCalled();
  });

  it("efface chaque jour les noms des personnes non retenues vues il y a plus de 90 jours", async () => {
    const m = monde();
    const purgerNoms = vi.fn(async () => 0);
    m.deps.purgerNoms = purgerNoms;
    await engagementDuJour("u", MAINTENANT, m.deps);
    expect(purgerNoms).toHaveBeenCalledWith("u", new Date(MAINTENANT.getTime() - 90 * 86400000));
  });
});

describe("engagementDuJour : Instagram sans campagne", () => {
  it("aucune campagne pour les relations non directes : aucune identification payante, deux jours de suite", async () => {
    const m = monde({ commentairesIg: [{ handle: "marque_x", postCle: "mc:9", texteDuPost: "Coulisses d'un shooting" }], identite: { nom: "X", titre: "Dir com", linkedinUrl: null, marque: "X" } });
    m.deps.campagnes = async () => [];
    const identifierIg = vi.fn(m.deps.identifierIg);
    m.deps.identifierIg = identifierIg;
    await engagementDuJour("u", MAINTENANT, m.deps);
    await engagementDuJour("u", new Date(MAINTENANT.getTime() + 86400000), m.deps);
    expect(identifierIg).not.toHaveBeenCalled();
  });
});

describe("engagementDuJour : un prospect connu réagit", () => {
  const fiche = (x: any = {}) => ({
    id: 42, linkedinProviderId: "A", linkedinUrl: null, instagramUrl: null, profileUrl: null, name: "Nom A", archivedAt: null, tags: null, ...x,
  });
  /** Un monde qui se souvient d'un jour à l'autre, comme la base : lignes, réactions déjà vues, dates. */
  function suite(o: { fiches?: any[]; lignes?: [string, PersonneVue][]; reactions?: Record<string, { like?: PersonneLi[]; com?: PersonneLi[] }>; abonnes?: PersonneLi[]; commentairesIg?: any[]; identite?: any } = {}) {
    const m = monde({ abonnes: o.abonnes, commentairesIg: o.commentairesIg, identite: o.identite });
    const lignes = new Map<string, any>((o.lignes ?? []).map(([k, v]) => [k, { cle: k, vuLe: "avant", ...v }]));
    const vuesReactions = new Set<string>();
    const fiches = o.fiches ?? [fiche()];
    const posts = { reactions: o.reactions ?? {} };
    let jour = "";
    m.deps.postsEntreprise = async () => [];
    const lecteur: LecteurLi = {
      lectures: 0, moi: async () => "MOI", socialIdDe: async (u) => u, abonnes: async () => o.abonnes ?? [],
      posts: async () => Object.keys(posts.reactions).map((socialId) => ({ socialId, texte: `Post ${socialId}`, publieLe: "2026-12-05T09:00:00Z" })),
      reactions: async (s) => posts.reactions[s]?.like ?? [],
      commentaires: async (s) => posts.reactions[s]?.com ?? [],
    };
    m.deps.lecteur = async () => lecteur;
    m.deps.contexte = async () => ({
      clesLeads: clesDesLeads(fiches), leads: indexerLeads(fiches), bloque: () => false, clientes: new Set<string>(),
      dejaVues: new Map([...lignes].map(([k, v]) => [k, v.statut])),
      vues: new Map([...lignes].map(([k, v]) => [k, { nom: null, profilUrl: null, leadId: null, raison: null, ...v }])),
      reactionsVues: new Set(vuesReactions),
    });
    m.deps.noter = async (_u, _p, n) => {
      const { memeReaction, ...champs } = n;
      lignes.set(n.cle, { ...lignes.get(n.cle), ...champs, ...(memeReaction ? {} : { vuLe: jour }) });
    };
    m.deps.lier = async (_u, cle, patch) => { lignes.set(cle, { ...lignes.get(cle), ...patch }); };
    m.deps.retenirReactions = async (_u, cles) => { for (const c of cles) vuesReactions.add(c); };
    const identifierIg = vi.fn(async () => o.identite ?? null);
    m.deps.identifierIg = identifierIg;
    const passer = async (j: string) => { jour = j; return engagementDuJour("u", MAINTENANT, m.deps); };
    return { ...m, lignes, posts, passer, identifierIg, vuesReactions };
  }
  const rienDePlus = (m: any) => {
    expect(m.leads).toHaveLength(0);
    expect(m.trier).not.toHaveBeenCalled();
    expect(m.enrichir).not.toHaveBeenCalled();
    expect(m.identifierIg).not.toHaveBeenCalled();
    expect(m.creerRevue).not.toHaveBeenCalled();
  };

  it("sa réaction est gardée avec l'id de sa fiche, sans tri, sans analyse, sans nouveau prospect", async () => {
    const m = suite({ reactions: { p1: { like: [pers("A")] } } });
    await m.passer("j1");
    expect(m.lignes.get("li:A")).toMatchObject({ statut: "prospect", raison: "deja_prospect", leadId: 42, reaction: "like", postCle: "li:p1", postIdee: "idée de li:p1", vuLe: "j1" });
    rienDePlus(m);
  });

  it("la même réaction relue le lendemain ne bouge pas la date ; un autre post, si", async () => {
    const m = suite({ reactions: { p1: { like: [pers("A")] } } });
    await m.passer("j1");
    await m.passer("j2");
    expect(m.lignes.get("li:A").vuLe).toBe("j1");
    m.posts.reactions = { p2: { like: [pers("A")] }, p1: { like: [pers("A")] } };
    await m.passer("j3");
    expect(m.lignes.get("li:A")).toMatchObject({ postCle: "li:p2", postIdee: "idée de li:p2", vuLe: "j3" });
    // Deux posts relus chaque matin : pas d'aller-retour entre les deux, même quand l'un sort de la fenêtre.
    await m.passer("j4");
    m.posts.reactions = { p1: { like: [pers("A")] } };
    await m.passer("j5");
    expect(m.lignes.get("li:A")).toMatchObject({ postCle: "li:p2", vuLe: "j3" });
    rienDePlus(m);
  });

  it("du like au commentaire, même sur un post plus ancien : la ligne suit", async () => {
    const m = suite({ reactions: { p2: { like: [pers("A")] }, p1: { like: [pers("A")] } } });
    await m.passer("j1");
    m.posts.reactions = { p2: { like: [pers("A")] }, p1: { like: [pers("A")], com: [pers("A")] } };
    await m.passer("j2");
    expect(m.lignes.get("li:A")).toMatchObject({ reaction: "commentaire", postCle: "li:p1", vuLe: "j2" });
    await m.passer("j3");
    expect(m.lignes.get("li:A").vuLe).toBe("j2");
    rienDePlus(m);
  });

  it("une ligne notée avant ce changement reçoit l'id de la fiche sans rajeunir", async () => {
    const m = suite({
      reactions: { p1: { like: [pers("A")] } },
      lignes: [["li:A", { statut: "hors_cible", raison: "deja_prospect", leadId: null, reaction: "like", postCle: "li:p1", nom: "Nom A", profilUrl: null }]],
    });
    await m.passer("j1");
    expect(m.lignes.get("li:A")).toMatchObject({ statut: "prospect", leadId: 42, vuLe: "avant" });
    rienDePlus(m);
  });

  it("en attente de revue : sa ligne ne bouge pas, son message parle de ce post-là", async () => {
    const m = suite({
      reactions: { p2: { com: [pers("A")] } },
      lignes: [["li:A", { statut: "en_attente", raison: "dans la cible", leadId: 42, reaction: "like", postCle: "li:p1", nom: "Nom A", profilUrl: null }]],
    });
    await m.passer("j1");
    expect(m.lignes.get("li:A")).toMatchObject({ statut: "en_attente", reaction: "like", postCle: "li:p1", vuLe: "avant" });
    // Validée entre-temps : la réaction qui attendait remonte.
    m.lignes.get("li:A").statut = "retenu";
    await m.passer("j2");
    expect(m.lignes.get("li:A")).toMatchObject({ statut: "prospect", reaction: "commentaire", postCle: "li:p2", leadId: 42, vuLe: "j2" });
  });

  it("préparée par ce flux puis retenue : les réactions déjà lues ce jour-là ne remontent pas comme neuves", async () => {
    const m = suite({ fiches: [], reactions: { p1: { like: [pers("A")] }, p2: { like: [pers("A")] } } });
    await m.passer("j1");
    expect(m.lignes.get("li:A")).toMatchObject({ statut: "en_attente", leadId: 101 });
    expect(m.vuesReactions.has(cleReaction("li:A", { reaction: "like", postCle: "li:p2" }))).toBe(true);
  });

  it("un compte Instagram rattaché à une fiche : un nouveau commentaire remonte sans recherche payante", async () => {
    const m = suite({
      fiches: [fiche({ linkedinProviderId: null, linkedinUrl: "https://linkedin.com/in/lucie" })],
      commentairesIg: [{ handle: "maisonlu", postCle: "ig:m2", texteDuPost: "x" }],
      lignes: [["ig:maisonlu", { statut: "prospect", raison: "deja_prospect", leadId: 42, reaction: "commentaire", postCle: "ig:m1", nom: "Lucie Durand", profilUrl: "https://linkedin.com/in/lucie" }]],
    });
    await m.passer("j1");
    // Son nom retrouvé n'est pas remplacé par son pseudo.
    expect(m.lignes.get("ig:maisonlu")).toMatchObject({ postCle: "ig:m2", vuLe: "j1", leadId: 42, nom: "Lucie Durand" });
    rienDePlus(m);
  });

  it("Instagram identifiée pour la première fois et déjà prospect : la fiche est liée, la recherche comptée", async () => {
    const m = suite({
      fiches: [fiche({ linkedinProviderId: null, linkedinUrl: "https://linkedin.com/in/lucie" })],
      commentairesIg: [{ handle: "maisonlu", postCle: "ig:m1", texteDuPost: "x" }],
      identite: { nom: "Lucie Durand", titre: "fondatrice", marque: "Maison Lu", linkedinUrl: "https://linkedin.com/in/lucie", providerId: null },
    });
    await m.passer("j1");
    expect(m.lignes.get("ig:maisonlu")).toMatchObject({ statut: "prospect", leadId: 42, nom: "Lucie Durand", enrichiLe: MAINTENANT });
    expect(m.leads).toHaveLength(0);
    await m.passer("j2");
    expect(m.identifierIg).toHaveBeenCalledTimes(1);
    expect(m.lignes.get("ig:maisonlu").vuLe).toBe("j1");
  });

  it("un prospect qui s'abonne seulement : noté avec sa fiche, sans être une réaction à un post", async () => {
    const m = suite({ abonnes: [pers("A")] });
    await m.passer("j1");
    expect(m.lignes.get("li:A")).toMatchObject({ statut: "hors_cible", raison: "deja_prospect", reaction: "abonne", leadId: 42 });
    rienDePlus(m);
  });

  it("prospect archivé : comme avant, hors cible et sans fiche", async () => {
    const m = suite({ fiches: [fiche({ archivedAt: new Date() })], reactions: { p1: { like: [pers("A")] } } });
    await m.passer("j1");
    expect(m.lignes.get("li:A")).toMatchObject({ statut: "hors_cible", raison: "deja_prospect" });
    expect(m.lignes.get("li:A").leadId ?? null).toBeNull();
    rienDePlus(m);
  });
});
