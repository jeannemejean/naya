import { describe, expect, it } from "vitest";
import {
  alertes, pointDePost, pointsDeMessages, postsEnsuite, raisonDuVide, regrouperSortis, videsDeLaSemaine,
  type CampagneVue, type EntreeAlertes, type PointParcours, type PostSource, type ProjetVue, type SujetPrevu,
} from "./parcours";

// Mercredi 16 décembre 2026, midi à Paris.
const MAINTENANT = new Date("2026-12-16T11:00:00Z");
const AUJ = "2026-12-16", LUNDI = "2026-12-14";
const post = (x: Partial<PostSource>): PostSource => ({ id: 1, title: "Titre", platform: "linkedin", scheduledFor: "2026-12-17T10:00:00Z", projectId: 7, campaignId: 3, contentStatus: "draft", ...x });
const point = (x: Partial<PointParcours>): PointParcours => ({
  cle: "post|1", jour: "2026-12-17", heure: "11:00", genre: "post", etat: "prevu", titre: "T", reseau: "linkedin", format: null, nombre: 1,
  projectId: 7, projet: "JMD", campagneId: 3, reste: null, externe: false, decline: false, lien: "/atelier", ...x,
});
const camp = (x: Partial<CampagneVue> = {}): CampagneVue => ({ id: 3, nom: "Lancement", projectId: 7, statut: "active", debut: "2026-11-30", fin: "2027-02-28", ...x });
const projet: ProjetVue = { id: 7, nom: "JMD", budget: { habituel: 2, max: 3 } };
const sujet = (x: Partial<SujetPrevu> = {}): SujetPrevu => ({ cle: "3|0", lundi: LUNDI, titre: "Sujet", reseau: "linkedin", format: "Post", campagneId: 3, campagne: "Lancement", projectId: 7, ...x });

describe("pointDePost", () => {
  it("sorti, va sortir, à toi, pas sorti", () => {
    expect(pointDePost(post({ publishedAt: "2026-12-14T10:00:00Z" }), MAINTENANT)).toMatchObject({ etat: "fait", jour: "2026-12-14", heure: "11:00", reste: null });
    expect(pointDePost(post({ contentStatus: "ready" }), MAINTENANT)).toMatchObject({ etat: "prevu", reste: null });
    expect(pointDePost(post({}), MAINTENANT)).toMatchObject({ etat: "a_toi", reste: "relire", lien: "/atelier?semaine=2026-12-14&post=1" });
    expect(pointDePost(post({ scheduledFor: "2026-12-15T10:00:00Z" }), MAINTENANT)).toMatchObject({ etat: "passe", reste: "relire" });
  });
  it("un texte validé dont la vidéo n'est pas tournée reste à toi", () => {
    expect(pointDePost(post({ contentStatus: "ready", tourner: { completed: false } }), MAINTENANT)).toMatchObject({ etat: "a_toi", reste: "tourner" });
    expect(pointDePost(post({ contentStatus: "ready", tourner: { completed: true }, monter: { completed: false } }), MAINTENANT)).toMatchObject({ etat: "a_toi", reste: "monter" });
  });
  it("un post Metricool passé de quelques heures attend la prochaine lecture, il n'est pas « pas sorti »", () => {
    const p = post({ origine: "metricool", contentStatus: "ready", scheduledFor: "2026-12-16T09:00:00Z" });
    expect(pointDePost(p, MAINTENANT)).toMatchObject({ etat: "prevu", externe: true, lien: "/atelier?semaine=2026-12-14" });
    expect(pointDePost({ ...p, scheduledFor: "2026-12-14T09:00:00Z" }, MAINTENANT)?.etat).toBe("passe");
  });
  it("une story pas sortie garde sa journée : ni « pas sortie » ni alerte avant minuit", () => {
    // Story de 9 h à Paris, vue à midi : à sortir aujourd'hui, quand elle veut.
    const story = post({ platform: "instagram", postFormat: "story", contentStatus: "ready", scheduledFor: "2026-12-16T08:00:00Z" });
    expect(pointDePost(story, MAINTENANT)).toMatchObject({ etat: "prevu", duJour: true, jour: AUJ });
    expect(pointDePost({ ...story, contentStatus: "draft" }, MAINTENANT)).toMatchObject({ etat: "a_toi", duJour: true });
    const tard = new Date("2026-12-16T22:59:00Z");
    expect(pointDePost(story, tard)).toMatchObject({ etat: "prevu", duJour: true });
    expect(alertes({ aujourdhui: AUJ, points: [pointDePost(story, tard)!], campagnes: [], sujets: [], prospection: [], reactions: [], reponses: [], risques: [], projetsAvecBudget: new Set([7]), signes: [], aDecider: new Map() }).map((a) => a.code)).not.toContain("post_passe");
    // Après minuit à Paris : la règle d'avant.
    expect(pointDePost(story, new Date("2026-12-16T23:00:00Z"))).toMatchObject({ etat: "passe", duJour: false });
    // Un autre format de 9 h, vu à midi : pas sorti, comme avant.
    expect(pointDePost({ ...story, postFormat: "reel" }, MAINTENANT)).toMatchObject({ etat: "passe", duJour: false });
    // Avant son heure, une story n'est pas « du jour » : elle va sortir.
    expect(pointDePost({ ...story, scheduledFor: "2026-12-16T16:00:00Z" }, MAINTENANT)).toMatchObject({ etat: "prevu", duJour: false });
  });
  it("sans date : aucun point ; le jour est celui de Paris", () => {
    expect(pointDePost(post({ scheduledFor: null }), MAINTENANT)).toBeNull();
    expect(pointDePost(post({ scheduledFor: "2026-12-17T23:30:00Z" }), MAINTENANT)).toMatchObject({ jour: "2026-12-18", heure: "00:30" });
  });
});

it("pointsDeMessages regroupe par jour, campagne, canal et état", () => {
  const m = (le: string, envoye: boolean, canal = "linkedin") => ({ le, envoye, canal, campagneId: 9, projectId: 7 });
  const p = pointsDeMessages([m("2026-12-16T08:00:00Z", true), m("2026-12-16T09:00:00Z", true), m("2026-12-16T15:00:00Z", false), m("2026-12-16T15:00:00Z", false, "email")],
    { campagne: () => "Angleterre", projet: () => "JMD" });
  expect(p.map((x) => [x.etat, x.reseau, x.nombre])).toEqual([["fait", "linkedin", 2], ["prevu", "linkedin", 1], ["prevu", "email", 1]]);
  expect(p[0]).toMatchObject({ titre: "Angleterre", lien: "/outreach/campaigns/9" });
});

describe("raisonDuVide", () => {
  const o = { lundi: LUNDI, aujourdhui: AUJ, budgetActif: true };
  const code = (c: CampagneVue[], s: SujetPrevu[] = [], p = projet, x = o) => raisonDuVide(p, c, s, x);
  it("remonte la première cause, dans l'ordre où elle se règle", () => {
    expect(code([]).code).toBe("aucune_campagne");
    expect(code([camp({ statut: "draft" })])).toMatchObject({ code: "campagne_brouillon", params: { campagne: "Lancement" }, lien: "/campaigns?projet=7&campagne=3" });
    expect(code([camp({ statut: "paused" })]).code).toBe("campagne_en_pause");
    expect(code([camp({ fin: "2026-12-10" })])).toMatchObject({ code: "campagne_finie", params: { jour: "2026-12-10" } });
    expect(code([camp({ debut: "2027-01-04" })])).toMatchObject({ code: "campagne_a_venir", params: { jour: "2027-01-04" } });
    expect(code([camp()], [], { ...projet, budget: null }).code).toBe("sans_budget");
    expect(code([camp()], [], { ...projet, budget: { habituel: 0, max: 0 } }).code).toBe("budget_zero");
    expect(code([camp()]).code).toBe("sans_sujet");
  });
  it("sans budget actif pour l'utilisatrice, l'absence de budget n'est jamais la cause", () => {
    expect(code([camp()], [], { ...projet, budget: null }, { ...o, budgetActif: false }).code).toBe("sans_sujet");
  });
  it("dit quand Naya écrit : demain, plus tard dans la semaine suivante, ou le jeudi d'avant", () => {
    expect(code([camp()], [sujet()], projet, { ...o, aujourdhui: "2026-12-15" })).toMatchObject({ code: "ecrit_demain", params: { n: 1 } });
    expect(code([camp()], [sujet()]).code).toBe("sujets_reportes");
    expect(code([camp()], [sujet({ lundi: "2026-12-21" })], projet, { ...o, lundi: "2026-12-21" })).toMatchObject({ code: "ecrit_le", params: { jour: "2026-12-17" } });
    expect(code([camp()], [sujet({ lundi: "2026-12-21" })], projet, { ...o, lundi: "2026-12-21", aujourdhui: "2026-12-18" }).code).toBe("ecrit_demain");
  });
  it("le rythme choisi est atteint : une bonne nouvelle, pas un manque ; sinon rien ne se rattrape une semaine entamée", () => {
    expect(code([camp()], [], projet, { ...o, dejaSortis: 2 } as any)).toEqual({ code: "rythme_tenu", params: { rythme: 2, n: 0 }, lien: null });
    expect(code([camp()], [sujet()], projet, { ...o, aujourdhui: "2026-12-14", dejaSortis: 1 } as any).code).toBe("sujets_reportes");
  });
  it("une semaine passée ne cherche pas de cause", () => {
    expect(code([], [], projet, { ...o, lundi: "2026-12-07" })).toEqual({ code: "semaine_passee", params: {}, lien: null });
  });
});

describe("videsDeLaSemaine", () => {
  const o = { lundi: LUNDI, aujourdhui: AUJ, budgetActif: true };
  it("tout est déjà sorti : le projet le dit, avec la suite", () => {
    const v = videsDeLaSemaine([projet], [camp()], [], [point({ etat: "fait", jour: "2026-12-14" }), point({ cle: "post|2", jour: "2026-12-21" })], o);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ dejaSortis: 1, code: "sans_sujet", prochain: { cle: "post|2" } });
  });
  it("le rythme compte les contenus, pas leurs déclinaisons", () => {
    const sorti = (cle: string, decline = false) => point({ cle, etat: "fait", jour: "2026-12-14", decline });
    expect(videsDeLaSemaine([projet], [camp()], [], [sorti("a"), sorti("b", true)], o)[0]).toMatchObject({ dejaSortis: 2, code: "sans_sujet" });
    expect(videsDeLaSemaine([projet], [camp()], [], [sorti("a"), sorti("b", true), sorti("c")], o)[0]).toMatchObject({ dejaSortis: 3, code: "rythme_tenu" });
  });
  it("un post encore à sortir ou à faire : rien à expliquer", () => {
    expect(videsDeLaSemaine([projet], [camp()], [], [point({})], o)).toEqual([]);
    expect(videsDeLaSemaine([projet], [camp()], [], [point({ etat: "a_toi" })], o)).toEqual([]);
  });
  it("une semaine passée avec des posts n'a rien à expliquer", () => {
    expect(videsDeLaSemaine([projet], [camp()], [], [point({ etat: "fait", jour: "2026-12-08" })], { ...o, lundi: "2026-12-07" })).toEqual([]);
  });
});

describe("alertes", () => {
  const base: EntreeAlertes = { aujourdhui: AUJ, points: [], campagnes: [], sujets: [], prospection: [], reactions: [], reponses: [], risques: [], projetsAvecBudget: new Set([7]), signes: [], aDecider: new Map() };
  const codes = (x: Partial<EntreeAlertes>) => alertes({ ...base, ...x }).map((a) => a.code);
  const pros = { campagneId: 9, nom: "Angleterre", projectId: 7, active: true, aValider: 0, prets: 0, enCours: 0, ontRepondu: 0, envoiOuvert: false };
  it("la personne avant la production : réponse, réaction, post à finir, messages à valider", () => {
    expect(codes({
      prospection: [{ ...pros, aValider: 29 }],
      points: [point({ etat: "a_toi", reste: "relire" })],
      reactions: [{ leadId: 4, nom: "Ana", reaction: "commentaire", idee: "les logos", le: "2026-12-15T09:00:00Z", projectId: 7, campagneId: 9, aRepondu: false }],
      reponses: [{ conversationId: 2, nom: "Léo", projectId: 7, campagneId: 9 }],
    })).toEqual(["reponse", "reaction", "post_a_finir", "messages_a_valider"]);
  });
  it("une réaction de plus d'une semaine, ou de quelqu'un qui a déjà répondu, ne dit plus rien", () => {
    const r = { leadId: 4, nom: "Ana", reaction: "like", idee: null, projectId: 7, campagneId: 9 };
    const double = alertes({ ...base, reactions: [{ ...r, le: "2026-12-15T09:00:00Z", aRepondu: false }, { ...r, reaction: "commentaire", le: "2026-12-15T11:00:00Z", aRepondu: false }] });
    expect(double.map((a) => a.params.reaction)).toEqual(["commentaire"]); // deux réseaux le même jour : un signal
    expect(codes({ reactions: [{ ...r, le: "2026-12-01T09:00:00Z", aRepondu: false }, { ...r, le: "2026-12-15T09:00:00Z", aRepondu: true }] })).toEqual([]);
  });
  it("validés : une alerte seulement si aucun envoi n'est ouvert", () => {
    expect(codes({ prospection: [{ ...pros, prets: 8 }] })).toEqual(["valides_sans_envoi"]);
    expect(codes({ prospection: [{ ...pros, prets: 8, envoiOuvert: true }] })).toEqual([]);
    expect(codes({ prospection: [{ ...pros, active: false, prets: 8, aValider: 3 }] })).toEqual([]);
  });
  it("des messages partent sans post en face ; un post la même semaine suffit", () => {
    const m = point({ cle: "m", genre: "message", jour: "2026-12-22", etat: "prevu" });
    expect(alertes({ ...base, points: [m] })[0]).toMatchObject({ code: "messages_sans_post", params: { semaine: "2026-12-21" }, lien: "/atelier?semaine=2026-12-21&projet=7" });
    expect(codes({ points: [m, point({ jour: "2026-12-24" })] })).toEqual([]);
  });
  it("campagne qui finit : seulement sans suite déjà prévue", () => {
    const c = camp({ fin: "2026-12-20", debut: "2026-11-30" });
    expect(codes({ campagnes: [c], projetsAvecBudget: new Set() })).toEqual(["campagne_finit"]);
    expect(codes({ campagnes: [{ ...c, fin: "2026-12-10" }], projetsAvecBudget: new Set() })).toEqual(["campagne_finie"]);
    expect(codes({ campagnes: [c, camp({ id: 4, statut: "draft", fin: "2027-03-01" })], projetsAvecBudget: new Set() })).toEqual([]);
  });
  it("semaine à venir sans sujet : la première seulement, et jamais après la fin", () => {
    const a = alertes({ ...base, campagnes: [camp()], sujets: [sujet({ lundi: "2026-12-21" })] });
    expect(a.map((x) => [x.code, x.params.semaine])).toEqual([["semaine_sans_sujet", "2026-12-28"]]);
    expect(codes({ campagnes: [camp({ fin: "2026-12-20" }), camp({ id: 5, statut: "draft", fin: "2027-04-01" })] })).toEqual([]);
  });
  it("sans réponse : dès un prospect à décider, même en pause ou si d'autres sont en cours ; plus rien quand tout est décidé", () => {
    const sans = (n: number, x = {}) => alertes({ ...base, prospection: [{ ...pros, ...x }], aDecider: new Map([[9, n]]) });
    expect(sans(1, { enCours: 3 })).toEqual([expect.objectContaining({ cle: "sans_reponse|9|2026-12-14", code: "sans_reponse", params: { n: 1, campagne: "Angleterre" }, lien: "/outreach/campaigns/9?onglet=prospects&filtre=termines" })]);
    expect(sans(12, { active: false }).map((a) => [a.code, a.params.n])).toEqual([["sans_reponse", 12]]);
    expect(sans(0)).toEqual([]);
  });
  it("un prospect signé à accueillir : juste après les réponses, vers sa fiche", () => {
    const a = alertes({
      ...base, signes: [{ leadId: 12, nom: "Claire Martin", projectId: 7, campagneId: 9 }],
      reactions: [{ leadId: 4, nom: "Ana", reaction: "like", idee: null, le: "2026-12-15T09:00:00Z", projectId: 7, campagneId: 9, aRepondu: false }],
      reponses: [{ conversationId: 2, nom: "Léo", projectId: 7, campagneId: 9 }],
    });
    expect(a.map((x) => x.code)).toEqual(["reponse", "signe_a_accueillir", "reaction"]);
    expect(a[1]).toEqual({ cle: "signe|12", code: "signe_a_accueillir", params: { nom: "Claire Martin" }, lien: "/outreach?lead=12", projectId: 7, campagneId: 9 });
  });
});

it("regrouperSortis : un sujet sorti sur deux réseaux tient en une ligne, un post à venir garde la sienne", () => {
  const a = point({ cle: "a", etat: "fait" }), b = point({ cle: "b", etat: "fait", reseau: "instagram" });
  expect(regrouperSortis([a, b]).map((x) => x.reseaux)).toEqual([["linkedin", "instagram"]]);
  expect(regrouperSortis([point({ cle: "a" }), point({ cle: "b", reseau: "instagram" })])).toHaveLength(2);
});

it("postsEnsuite : après la semaine, jamais un post déjà sorti, trois au plus", () => {
  const p = ["2026-12-18", "2026-12-21", "2026-12-28", "2027-01-04", "2027-01-11"].map((jour, i) => point({ cle: `post|${i}`, jour }));
  expect(postsEnsuite(p, "2026-12-20", AUJ).map((x) => x.jour)).toEqual(["2026-12-21", "2026-12-28", "2027-01-04"]);
  expect(postsEnsuite(p, "2026-12-06", AUJ).map((x) => x.jour)[0]).toBe("2026-12-18");
});
