import { describe, it, expect, vi, beforeEach } from "vitest";

const store = vi.hoisted(() => ({ lead: null as any, updates: [] as any[] }));
vi.mock("../storage", () => ({
  storage: {
    getLead: vi.fn(async () => store.lead),
    updateLead: vi.fn(async (_id: number, _u: string, patch: any) => { store.updates.push(patch); return { ...store.lead, ...patch }; }),
  },
}));

import {
  emailFinderActif, decouperNom, normaliserDomaine, domainePourRecherche, lireResultat,
  chercherIcypeas, chercherEmailPourLead, noterAdresseRefusee, marquePourRecherche, nomPourRecherche, noterAdresseIntrouvable,
} from "./email-finder";

const ENV = { ICYPEAS_API_KEY: "k", EMAIL_FINDER_USERS: "jeanne, autre" } as any;

function fauxFetch(item: any, lancement: any = { success: true, item: { _id: "abc" } }) {
  const appels: any[] = [];
  const f = vi.fn(async (url: string, init: any) => {
    appels.push({ url, body: JSON.parse(init.body), headers: init.headers });
    const json = url.endsWith("/email-search") ? lancement : { items: [item] };
    return { ok: true, status: 200, json: async () => json } as any;
  });
  return { f, appels };
}
const sansAttente = async () => {};

describe("emailFinderActif", () => {
  it("seulement pour les comptes listés et avec une clé", () => {
    expect(emailFinderActif("jeanne", ENV)).toBe(true);
    expect(emailFinderActif("payant", ENV)).toBe(false);
    expect(emailFinderActif("jeanne", { EMAIL_FINDER_USERS: "jeanne" } as any)).toBe(false);
  });
});

describe("helpers", () => {
  it("découpe prénom / nom composé", () => {
    expect(decouperNom("Jade Holland Cooper")).toEqual({ prenom: "Jade", nom: "Holland Cooper" });
    expect(decouperNom("Cher")).toBeNull();
  });
  it("normalise un site saisi", () => {
    expect(normaliserDomaine("https://www.aspiga.com/blogs/x")).toBe("aspiga.com");
    expect(normaliserDomaine("rixo.co.uk")).toBe("rixo.co.uk");
  });
  it("prend le site de la marque cité dans les notes, sinon le nom de la marque", () => {
    expect(domainePourRecherche({ company: "Universal Works", notes: "Sources : https://www.linkedin.com/x ; https://universalworks.com/pages/aw26-lookbook" })).toBe("universalworks.com");
    expect(domainePourRecherche({ company: "Joma Jewellery / Katie Loxton", notes: "https://jomajewellery.com/blog/new" })).toBe("jomajewellery.com");
    expect(domainePourRecherche({ company: "Wyse London", notes: "https://www.womanandhome.com/fashion" })).toBe("Wyse London");
    expect(domainePourRecherche({ company: null, notes: null })).toBeNull();
  });
  it("préfère une adresse vérifiée, accepte une probable", () => {
    expect(lireResultat({ results: { emails: [{ email: "A@x.com", certainty: "ultra_sure" }] } })).toEqual({ email: "a@x.com", fiabilite: "verifie" });
    expect(lireResultat({ results: { emails: [{ email: "b@x.com", certainty: "probable" }] } })).toEqual({ email: "b@x.com", fiabilite: "probable" });
    expect(lireResultat({ results: { emails: [] } })).toBeNull();
  });
});

// Vraies fiches du 2 janv. 2027 : la colonne « entreprise » porte souvent un poste, un titre coupé ou rien.
describe("marquePourRecherche", () => {
  const li = (company: string | null, name?: string) => ({ enrichedProfile: { linkedin: { company, raw: name ? { current_company: { name } } : {} } } });
  it("garde la marque de la fiche quand c'en est une", () => {
    expect(marquePourRecherche({ company: "Kemi Telford", ...li("Autre maison") })).toBe("Kemi Telford");
    expect(marquePourRecherche({ company: "Joma Jewellery / Katie Loxton" })).toBe("Joma Jewellery");
  });
  it("prend l'entreprise du profil LinkedIn quand la fiche n'en dit rien ou porte un poste", () => {
    expect(marquePourRecherche({ company: "...", ...li("Hearth & Scent") })).toBe("Hearth & Scent");
    expect(marquePourRecherche({ company: null, ...li(null, "SANDRO") })).toBe("SANDRO");
    expect(marquePourRecherche({ company: "Brand Director", ...li("Burberry") })).toBe("Burberry");
    expect(marquePourRecherche({ company: "Fondatrice | CEO Collection ...", ...li("Alivate") })).toBe("Alivate");
  });
  it("lit la marque dans le poste", () => {
    expect(marquePourRecherche({ company: "Global Brand Director at DELSEY PARIS" })).toBe("DELSEY PARIS");
    expect(marquePourRecherche({ company: null, role: "Founder at Style Me Celeb" })).toBe("Style Me Celeb");
  });
  it("une activité indépendante ou un titre coupé n'est pas une marque", () => {
    for (const company of ["Indépendant", "Freelance", "Self Employed", "Freelance | Self-Employed", "Confidential", "...", " ", "Maison qui n'en finit ..."]) {
      expect(marquePourRecherche({ company })).toBeNull();
    }
  });
});

describe("nomPourRecherche", () => {
  it("nettoie ce qui n'est pas le nom", () => {
    expect(nomPourRecherche("📍Blandine JACQUINET")).toBe("Blandine JACQUINET");
    expect(nomPourRecherche("Jade Sammour (she/her)")).toBe("Jade Sammour");
    expect(nomPourRecherche("Anne-Sophie d'Arcy, MBA")).toBe("Anne-Sophie d'Arcy");
  });
  it("refuse un nom abrégé, un poste ou une marque", () => {
    for (const nom of ["About", "Grant A.", "Nati M.", "Rach L J.", "Founder & Creative Director of Bianca Saunders", "alison lush jewellery design"]) {
      expect(nomPourRecherche(nom)).toBeNull();
    }
  });
});

describe("chercherIcypeas", () => {
  it("lance la recherche puis lit le résultat avec la clé brute", async () => {
    const { f, appels } = fauxFetch({ status: "DEBITED", results: { emails: [{ email: "ben@universalworks.com", certainty: "ultra_sure" }] } });
    const r = await chercherIcypeas({ prenom: "Ben", nom: "Horvath-Smith", domaine: "universalworks.com" }, { fetch: f as any, cle: "k", attendre: sansAttente });
    expect(r).toEqual({ statut: "trouve", email: "ben@universalworks.com", fiabilite: "verifie", domaine: "universalworks.com" });
    expect(appels[0].body).toEqual({ firstname: "Ben", lastname: "Horvath-Smith", domainOrCompany: "universalworks.com" });
    expect(appels[0].headers.Authorization).toBe("k");
    expect(appels[1].body).toEqual({ mode: "single", id: "abc" });
  });
  it("introuvable", async () => {
    const { f } = fauxFetch({ status: "DEBITED_NOT_FOUND", results: { emails: [] } });
    expect(await chercherIcypeas({ prenom: "C", nom: "N", domaine: "w.com" }, { fetch: f as any, cle: "k", attendre: sansAttente }))
      .toEqual({ statut: "introuvable", domaine: "w.com" });
  });
  it("erreur si le lancement échoue", async () => {
    const { f } = fauxFetch(null, { success: false });
    expect((await chercherIcypeas({ prenom: "C", nom: "N", domaine: "w.com" }, { fetch: f as any, cle: "k", attendre: sansAttente })).statut).toBe("erreur");
  });
});

describe("chercherEmailPourLead", () => {
  const env = process.env;
  beforeEach(() => {
    process.env = { ...env, ICYPEAS_API_KEY: "k", EMAIL_FINDER_USERS: "jeanne" };
    store.updates = [];
    store.lead = { id: 1, name: "Lucy Macnamara", company: "Aspiga", notes: "Source : https://www.aspiga.com/blogs", email: null, enrichedProfile: { linkedin: { a: 1 } } };
  });

  it("range l'adresse, la note et garde le profil enrichi", async () => {
    const { f } = fauxFetch({ status: "DEBITED", results: { emails: [{ email: "lucy@aspiga.com", certainty: "probable" }] } });
    const r = await chercherEmailPourLead("jeanne", 1, { auto: true }, { fetch: f as any, attendre: sansAttente });
    expect(r.statut).toBe("trouve");
    const p = store.updates[0];
    expect(p.email).toBe("lucy@aspiga.com");
    expect(p.enrichedProfile.linkedin).toEqual({ a: 1 });
    expect(p.enrichedProfile.rechercheEmail).toMatchObject({ statut: "trouve", domaine: "aspiga.com", fiabilite: "probable" });
    expect(p.notes).toMatch(/^Source : https:\/\/www\.aspiga\.com\/blogs\nE-mail trouvé par Icypeas le .*probable/);
  });

  it("une note écrite pendant la recherche (une minute) n'est pas effacée", async () => {
    const { f } = fauxFetch({ status: "DEBITED", results: { emails: [{ email: "lucy@aspiga.com", certainty: "sure" }] } });
    const pendant = async () => { store.lead = { ...store.lead, notes: "Vue au salon", enrichedProfile: { nayaSequence: { attention: "x" } } }; };
    await chercherEmailPourLead("jeanne", 1, {}, { fetch: f as any, attendre: pendant });
    expect(store.updates[0].notes).toMatch(/^Vue au salon\nE-mail trouvé/);
    expect(store.updates[0].enrichedProfile).toMatchObject({ nayaSequence: { attention: "x" }, rechercheEmail: { statut: "trouve" } });
  });

  it("une adresse écrite à la main pendant la recherche l'emporte", async () => {
    const { f } = fauxFetch({ status: "DEBITED", results: { emails: [{ email: "lucy@aspiga.com", certainty: "sure" }] } });
    const pendant = async () => { store.lead = { ...store.lead, email: "lucy.m@aspiga.com" }; };
    await chercherEmailPourLead("jeanne", 1, { auto: true }, { fetch: f as any, attendre: pendant });
    expect(store.updates[0]).not.toHaveProperty("email");
  });

  it("une adresse qui refuse un message est notée, sans toucher au reste de la fiche", async () => {
    await noterAdresseRefusee("jeanne", 1, " Lucy@Aspiga.com ");
    expect(store.updates).toEqual([{ enrichedProfile: { linkedin: { a: 1 }, adresseRefusee: "lucy@aspiga.com" } }]);
  });

  it("ne fait rien pour un compte non listé (crédits de Jeanne)", async () => {
    const { f } = fauxFetch({});
    expect(await chercherEmailPourLead("payant", 1, {}, { fetch: f as any })).toEqual({ statut: "ignore", raison: "inactif" });
    expect(f).not.toHaveBeenCalled();
  });

  it("en automatique, ne recherche pas deux fois ni par-dessus une adresse", async () => {
    const { f } = fauxFetch({});
    store.lead.enrichedProfile = { rechercheEmail: { statut: "introuvable" } };
    expect((await chercherEmailPourLead("jeanne", 1, { auto: true }, { fetch: f as any })).statut).toBe("ignore");
    store.lead.enrichedProfile = null; store.lead.email = "x@y.com";
    expect((await chercherEmailPourLead("jeanne", 1, { auto: true }, { fetch: f as any })).statut).toBe("ignore");
    expect(f).not.toHaveBeenCalled();
  });

  it("à la main, le site saisi l'emporte et un échec est noté sans toucher l'adresse", async () => {
    const { f, appels } = fauxFetch({ status: "DEBITED_NOT_FOUND", results: { emails: [] } });
    store.lead.email = "ancienne@aspiga.com";
    const r = await chercherEmailPourLead("jeanne", 1, { domaine: "https://www.aspiga.co.uk" }, { fetch: f as any, attendre: sansAttente });
    expect(r.statut).toBe("introuvable");
    expect(appels[0].body.domainOrCompany).toBe("aspiga.co.uk");
    expect(store.updates[0].email).toBeUndefined();
    expect(store.updates[0].notes).toMatch(/Aucun e-mail trouvé par Icypeas .*aspiga\.co\.uk/);
  });

  it("en automatique, sans nom complet ni marque, note « introuvable » sans rien dépenser : la personne n'attend pas", async () => {
    const { f } = fauxFetch({});
    store.lead = { id: 1, name: "Grant A.", company: "Freelance", notes: "Vu au salon", email: null, enrichedProfile: { linkedin: { a: 1 } } };
    const r = await chercherEmailPourLead("jeanne", 1, { auto: true }, { fetch: f as any });
    expect(r).toEqual({ statut: "ignore", raison: "nom_ou_marque_manquant" });
    expect(f).not.toHaveBeenCalled();
    expect(store.updates).toHaveLength(1);
    expect(store.updates[0].enrichedProfile).toMatchObject({ linkedin: { a: 1 }, rechercheEmail: { statut: "introuvable", raison: "nom_ou_marque_manquant" } });
    expect(store.updates[0].notes).toBeUndefined();
  });

  it("à la main, la même fiche incomplète n'est pas marquée", async () => {
    store.lead = { id: 1, name: "Grant A.", company: null, notes: null, email: null, enrichedProfile: null };
    await chercherEmailPourLead("jeanne", 1, {}, { fetch: fauxFetch({}).f as any });
    expect(store.updates).toEqual([]);
  });

  it("noter « introuvable » n'écrase ni une adresse ni une recherche arrivées entre-temps", async () => {
    store.lead = { id: 1, email: "x@y.com", enrichedProfile: {} };
    await noterAdresseIntrouvable("jeanne", 1, "panne");
    store.lead = { id: 1, email: null, enrichedProfile: { rechercheEmail: { statut: "introuvable" } } };
    await noterAdresseIntrouvable("jeanne", 1, "panne");
    expect(store.updates).toEqual([]);
  });
});
