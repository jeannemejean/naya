import { describe, expect, it } from "vitest";
import { clesDesLeads, aEnrichirCetteSemaine, aExpirer, campagnesPermises, cleDePersonne, cleUrl, exclusion, parleDuPost, revueDue, type Contexte } from "./regles";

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
