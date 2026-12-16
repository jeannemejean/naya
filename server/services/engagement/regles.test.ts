import { describe, expect, it } from "vitest";
import {
  clesDesLeads, aEnrichirCetteSemaine, aExpirer, campagnesPermises, cleDePersonne, cleReaction, cleUrl, exclusion, indexerLeads, leadConnu, lienAPoser,
  parleDuPost, reactionNeuve, revueDue, type Contexte, type PersonneVue,
} from "./regles";

const ctx = (x: Partial<Contexte> = {}): Contexte => ({
  monProviderId: "MOI", clesLeads: new Set(), bloque: () => false, clientes: new Set(), dejaVues: new Map(), ...x,
});
const p = (x: any = {}) => ({ cle: "li:P1", linkedinProviderId: "P1", nom: "Ana Lima", profilUrl: "https://www.linkedin.com/in/ana/", entreprise: false, ...x });

describe("clés", () => {
  it("une même personne LinkedIn a une seule clé", () => {
    expect(cleDePersonne({ linkedinProviderId: "P1" })).toBe("li:P1");
    expect(cleDePersonne({ linkedinProviderId: "P1", instagramHandle: "x" })).toBe("li:P1");
  });
  it("handle Instagram : @ retiré, minuscules", () => {
    expect(cleDePersonne({ instagramHandle: "@Maison.Lu" })).toBe("ig:maison.lu");
    expect(cleDePersonne({})).toBeNull();
  });
  it("URL de profil normalisée", () => {
    expect(cleUrl("https://www.linkedin.com/in/Ana/?x=1")).toBe(cleUrl("http://linkedin.com/in/ana"));
    expect(cleUrl(null)).toBeNull();
  });
});

describe("campagnes", () => {
  it("une relation directe ne va que dans une campagne relations", () => {
    expect(campagnesPermises(true, [{ id: 1, audience: "froid" }])).toEqual([]);
    expect(campagnesPermises(true, [{ id: 2, audience: "relations" }]).map((c) => c.id)).toEqual([2]);
    expect(campagnesPermises(false, [{ id: 1, audience: "froid" }, { id: 2, audience: "relations" }, { id: 3, audience: null }]).map((c) => c.id)).toEqual([1, 3]);
  });
});

describe("exclusions", () => {
  it("chaque motif", () => {
    expect(exclusion(p({ entreprise: true }), ctx())).toBe("entreprise");
    expect(exclusion(p({ linkedinProviderId: "MOI", cle: "li:MOI" }), ctx())).toBe("moi");
    expect(exclusion(p(), ctx({ clesLeads: new Set(["li:P1"]) }))).toBe("deja_prospect");
    expect(exclusion(p(), ctx({ clesLeads: new Set([cleUrl("https://linkedin.com/in/ana")!]) }))).toBe("deja_prospect");
    expect(exclusion(p(), ctx({ bloque: () => true }))).toBe("bloque");
    expect(exclusion(p(), ctx({ clientes: new Set(["ana lima"]) }))).toBe("cliente");
    expect(exclusion(p({ nom: "Ána  LIMA" }), ctx({ clientes: new Set(["ana lima"]) }))).toBe("cliente");
    expect(exclusion(p(), ctx({ dejaVues: new Map([["li:P1", "ecarte"]]) }))).toBe("ecartee");
    expect(exclusion(p(), ctx({ dejaVues: new Map([["li:P1", "en_attente"]]) }))).toBe("deja_vue");
    expect(exclusion(p(), ctx())).toBeNull();
  });
  it("une personne expirée peut revenir", () => {
    expect(exclusion(p(), ctx({ dejaVues: new Map([["li:P1", "expire"]]) }))).toBeNull();
    expect(exclusion(p(), ctx({ dejaVues: new Map([["li:P1", "vu"]]) }))).toBeNull(); // au-delà du plafond, retentée
    expect(exclusion(p(), ctx({ dejaVues: new Map([["li:P1", "ancien"]]) }))).toBe("deja_vue"); // premier passage
  });
  it("un écart de Jeanne est définitif", () => {
    expect(exclusion(p(), ctx({ dejaVues: new Map([["li:P1", "ecarte"]]) }))).toBe("ecartee");
  });
});

describe("post, plafond, revue, expiration", () => {
  it("seuls regard et coulisses font parler du post", () => {
    expect(parleDuPost("regard")).toBe(true);
    expect(parleDuPost("coulisses")).toBe(true);
    for (const f of ["news", "lifestyle", "autre", null]) expect(parleDuPost(f)).toBe(false);
  });
  it("plafond de 20 par semaine", () => {
    expect(aEnrichirCetteSemaine(18, [1, 2, 3, 4, 5])).toEqual([1, 2]);
    expect(aEnrichirCetteSemaine(25, [1])).toEqual([]);
  });
  it("revue le premier jour ouvré de la semaine où quelqu'un attend", () => {
    const ouvre = (iso: string) => ![0, 6].includes(new Date(`${iso}T12:00:00Z`).getUTCDay());
    expect(revueDue("2026-12-07", ouvre, false, 3)).toBe(true);   // lundi
    expect(revueDue("2026-12-07", ouvre, true, 3)).toBe(false);   // déjà posée cette semaine
    expect(revueDue("2026-12-07", ouvre, false, 0)).toBe(false);  // personne
    expect(revueDue("2026-12-12", ouvre, false, 3)).toBe(false);  // samedi
    expect(revueDue("2026-12-09", ouvre, false, 3)).toBe(true);   // arrivées en milieu de semaine
  });
  it("expire au-delà de 21 jours", () => {
    expect(aExpirer("2026-11-16T09:00:00Z", "2026-12-08")).toBe(true);
    expect(aExpirer("2026-11-18T09:00:00Z", "2026-12-08")).toBe(false);
  });
});

describe("corrections de la relecture", () => {
  it("un compte Instagram introuvable n'est pas recherché chaque jour", () => {
    expect(exclusion(p(), ctx({ dejaVues: new Map([["li:P1", "introuvable"]]) }))).toBe("deja_vue");
  });
  it("les prospects archivés par ce flux ne bloquent pas un retour", () => {
    const cles = clesDesLeads([
      { linkedinProviderId: "P1", linkedinUrl: null, instagramUrl: null, profileUrl: null, name: "Ana Lima", archivedAt: new Date(), tags: ["engagement"] },
      { linkedinProviderId: "P2", linkedinUrl: null, instagramUrl: null, profileUrl: null, name: null, archivedAt: new Date(), tags: null },
    ]);
    expect(cles.has("li:P1")).toBe(false);
    expect(cles.has("nom:ana lima")).toBe(false);
    expect(cles.has("li:P2")).toBe(true); // archivé à la main ailleurs : il compte toujours
  });
  it("un prospect existant reconnu par son nom quand l'URL diffère", () => {
    const cles = clesDesLeads([{ linkedinProviderId: null, linkedinUrl: "https://linkedin.com/in/ana-lima", instagramUrl: null, profileUrl: null, name: "Ána Lima", archivedAt: null, tags: null }]);
    expect(exclusion(p({ profilUrl: "https://www.linkedin.com/in/ACoAAB123" }), ctx({ clesLeads: cles }))).toBe("deja_prospect");
  });
});

describe("retrouver le prospect d'une personne", () => {
  const lead = (x: any = {}) => ({
    id: 1, linkedinProviderId: null, linkedinUrl: null, instagramUrl: null, profileUrl: null, name: null, archivedAt: null, tags: null, ...x,
  });
  const avec = (ls: any[], x: Partial<Contexte> = {}) => ctx({ leads: indexerLeads(ls), ...x });
  const vue = (x: Partial<PersonneVue> = {}): PersonneVue => ({ statut: "hors_cible", raison: "deja_prospect", leadId: null, reaction: "like", postCle: "li:1", nom: null, profilUrl: null, ...x });

  it("par identifiant LinkedIn, par handle Instagram, par adresse de profil", () => {
    expect(leadConnu(p(), avec([lead({ id: 7, linkedinProviderId: "P1" })]))).toBe(7);
    expect(leadConnu(p(), avec([lead({ id: 8, linkedinUrl: "https://linkedin.com/in/Ana?x=1" })]))).toBe(8);
    expect(leadConnu({ cle: "ig:maison.lu", nom: "@maison.lu" }, avec([lead({ id: 9, instagramUrl: "https://www.instagram.com/Maison.Lu/" })]))).toBe(9);
    expect(leadConnu(p(), avec([]))).toBeNull();
    expect(leadConnu(p(), ctx())).toBeNull(); // contexte sans index : personne n'est reconnu
  });
  it("par le nom, quand rien ne le contredit", () => {
    expect(leadConnu(p({ profilUrl: null }), avec([lead({ id: 3, name: "Ána LIMA" })]))).toBe(3);
    // Identifiant interne dans l'adresse : elle ne contredit rien.
    expect(leadConnu(p(), avec([lead({ id: 3, name: "Ana Lima", linkedinUrl: "https://linkedin.com/in/ACoAAB12" })]))).toBe(3);
  });
  it("un homonyme n'est jamais confondu", () => {
    expect(leadConnu(p(), avec([lead({ id: 3, name: "Ana Lima", linkedinProviderId: "AUTRE" })]))).toBeNull();
    expect(leadConnu(p(), avec([lead({ id: 3, name: "Ana Lima", linkedinUrl: "https://linkedin.com/in/ana-lima-42" })]))).toBeNull();
    expect(leadConnu(p({ profilUrl: null }), avec([lead({ id: 3, name: "Ana Lima" }), lead({ id: 4, name: "Ana Lima" })]))).toBeNull();
  });
  it("un prospect archivé n'est pas un prospect connu", () => {
    expect(leadConnu(p(), avec([lead({ id: 3, linkedinProviderId: "P1", archivedAt: new Date() })]))).toBeNull();
  });
  it("une page d'entreprise ou l'utilisatrice elle-même : jamais", () => {
    const c = avec([lead({ id: 3, name: "Ana Lima", linkedinProviderId: "P1" }), lead({ id: 4, linkedinProviderId: "MOI" })]);
    expect(leadConnu(p({ entreprise: true }), c)).toBeNull();
    expect(leadConnu(p({ cle: "li:MOI", linkedinProviderId: "MOI" }), c)).toBeNull();
  });
  it("un compte Instagram déjà rattaché est reconnu sans nouvelle recherche, tant que la fiche vit", () => {
    const ig = { cle: "ig:maisonlu", nom: "@maisonlu" };
    expect(leadConnu(ig, avec([lead({ id: 5 })], { vues: new Map([["ig:maisonlu", vue({ leadId: 5 })]]) }))).toBe(5);
    expect(leadConnu(ig, avec([lead({ id: 5, archivedAt: new Date() })], { vues: new Map([["ig:maisonlu", vue({ leadId: 5 })]]) }))).toBeNull();
    // Ligne d'avant ce changement : identifiée, sans leadId.
    expect(leadConnu(ig, avec([lead({ id: 6, linkedinUrl: "https://linkedin.com/in/lucie" })], { vues: new Map([["ig:maisonlu", vue({ profilUrl: "https://www.linkedin.com/in/lucie/" })]]) }))).toBe(6);
  });
});

describe("une réaction est-elle nouvelle ?", () => {
  const like = (postCle: string) => ({ reaction: "like", postCle });
  const com = (postCle: string) => ({ reaction: "commentaire", postCle });
  const avant = (r: { reaction: string; postCle: string }): PersonneVue => ({ statut: "prospect", raison: "deja_prospect", leadId: 1, nom: null, profilUrl: null, ...r });
  const memoire = (...rs: { reaction: string; postCle: string }[]) => new Set(rs.map((r) => cleReaction("li:P1", r)));

  it("la même réaction relue : non", () => {
    expect(reactionNeuve("li:P1", [like("a")], avant(like("a")), new Set())).toBeNull();
    expect(reactionNeuve("li:P1", [like("a"), like("b")], avant(like("b")), memoire(like("a"), like("b")))).toBeNull();
  });
  it("un autre post, même plus ancien : oui", () => {
    expect(reactionNeuve("li:P1", [like("a"), like("b")], avant(like("b")), memoire(like("b")))).toEqual(like("a"));
  });
  it("d'un like à un commentaire sur le même post : oui ; l'inverse : non", () => {
    expect(reactionNeuve("li:P1", [like("a"), com("a")], avant(like("a")), memoire(like("a")))).toEqual(com("a"));
    expect(reactionNeuve("li:P1", [like("a"), com("a")], avant(com("a")), new Set())).toBeNull();
    expect(reactionNeuve("li:P1", [like("a"), com("a"), like("b")], avant(like("b")), memoire(com("a"), like("b")))).toBeNull();
  });
  it("plusieurs nouvelles : le commentaire d'abord ; un abonnement n'est pas une réaction à un post", () => {
    expect(reactionNeuve("li:P1", [like("a"), com("b"), like("c")], undefined, new Set())).toEqual(com("b"));
    expect(reactionNeuve("li:P1", [{ reaction: "abonne", postCle: null }], undefined, new Set())).toBeNull();
  });
});

describe("rattacher une ligne déjà notée", () => {
  const v = (x: Partial<PersonneVue> = {}): PersonneVue => ({ statut: "hors_cible", raison: "deja_prospect", leadId: null, reaction: "like", postCle: "a", nom: null, profilUrl: null, ...x });
  it("pose l'id du prospect et le statut", () => {
    expect(lienAPoser(v(), 7)).toEqual({ leadId: 7, statut: "prospect", raison: "deja_prospect" });
    expect(lienAPoser(v({ statut: "prospect", leadId: 7 }), 7)).toBeNull();
  });
  it("ne réveille ni le premier passage, ni une personne retenue ou écartée, ni un simple abonnement", () => {
    expect(lienAPoser(v({ statut: "ancien" }), 7)).toEqual({ leadId: 7 });
    expect(lienAPoser(v({ statut: "retenu", leadId: 7 }), 7)).toBeNull();
    expect(lienAPoser(v({ statut: "ecarte", leadId: 7 }), 7)).toBeNull();
    expect(lienAPoser(v({ reaction: "abonne", postCle: null }), 7)).toEqual({ leadId: 7 });
  });
});
