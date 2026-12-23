import { describe, it, expect } from "vitest";
import { anticipationDe, anticipationsDues, campagneBloquee, cleCampagne, ideesRecentes, recents, type SujetMemoire } from "./memoire";

const m = (o: Partial<SujetMemoire>): SujetMemoire => ({ jour: "2026-12-20", etat: "importe", marque: "", campagne: "", mecanisme: "", ...o });
const JOUR = "2026-12-23";

describe("campagneBloquee", () => {
  it("un sujet importé bloque la campagne, même ancien, accents et casse ignorés", () => {
    const h = [m({ jour: "2026-06-01", campagne: "Sézane × Lucia Zolea — collaboration de fêtes" })];
    expect(campagneBloquee({ marque: "SEZANE", campagne: "Lucia Zolea, collaboration de Fêtes" }, h, JOUR)).toBe(h[0]);
  });
  it("reconnaît la marque dans le titre publié quand la campagne ne la nomme pas", () => {
    const h = [m({ campagne: "Spring Festival 2027 avec Cai Xukun et Chen Yang", titre: "Chez COS, le meilleur profil de Cai Xukun est de dos" })];
    expect(campagneBloquee({ marque: "COS", campagne: "Cai Xukun Lunar New Year" }, h, JOUR)).toBe(h[0]);
  });
  it.each([
    ["Lacoste", "The Crocodile Affairs", "The Crocodile Affairs"],
    ["Maybelline New York", "Lash Princess in Seoul", "Lash Princess au 4CUT Studio"],
  ])("%s : même campagne sans marque dans l'historique", (marque, campagne, avant) => {
    expect(campagneBloquee({ marque, campagne }, [m({ campagne: avant })], JOUR)).not.toBeNull();
  });
  it.each([
    ["Burberry", "Holiday 2026", m({ campagne: "Gucci Holiday 2026" })],
    ["Nike", "LISA Air Max", m({ campagne: "Nike — Moon Shoe" })],
    ["Dior", "Nomination de Jonathan Anderson", m({ campagne: "Christian Dior’s Night in Color" })],
    ["Sephora", "We All Sephora", m({ campagne: "MAC - We All Wear MAC" })],
    ["Chanel", "Spring Summer 2027 campaign", m({ campagne: "Prada Spring Summer 2027 campaign" })],
  ])("%s, %s : une autre campagne n'est pas bloquée", (marque, campagne, avant) => {
    expect(campagneBloquee({ marque, campagne }, [avant], JOUR)).toBeNull();
  });
  it("un sujet écarté se repose 30 jours, pas plus", () => {
    const s = { marque: "Mixa", campagne: "Crème Niacinamide avec Anna RVR" };
    const h = (jour: string) => [m({ jour, etat: "ecarte", marque: "Mixa", campagne: "Crème Niacinamide × Anna RVR" })];
    expect(campagneBloquee(s, h("2026-11-23"), JOUR)).not.toBeNull();
    expect(campagneBloquee(s, h("2026-11-22"), JOUR)).toBeNull();
  });
  it.each(["a_relire", "remplacant", "en_cours", "a_suivre"] as const)("un sujet %s ne bloque rien", (etat) => {
    expect(campagneBloquee({ marque: "Mixa", campagne: "Anna RVR podcast" }, [m({ etat, marque: "Mixa", campagne: "Anna RVR podcast" })], JOUR)).toBeNull();
  });
  it("une campagne vide ne bloque pas une campagne vide", () => {
    expect(campagneBloquee({ marque: "", campagne: "" }, [m({})], JOUR)).toBeNull();
  });
});

describe("mémoire récente", () => {
  it("les idées se reposent 7 jours ; les écartées restent libres", () => {
    const h = [m({ jour: "2026-12-16", campagne: "a" }), m({ jour: "2026-12-15", campagne: "b" }), m({ jour: "2026-12-22", etat: "ecarte", campagne: "c" }), m({ jour: "2026-12-22", etat: "valide", campagne: "d" })];
    expect(ideesRecentes(h, JOUR).map((x) => x.campagne)).toEqual(["a", "d"]);
  });
  it("recents exclut les anticipations et le futur", () => {
    const h = [m({ campagne: "a" }), m({ campagne: "b", etat: "a_suivre" }), m({ campagne: "c", jour: "2026-12-24" })];
    expect(recents(h, JOUR, 30).map((x) => x.campagne)).toEqual(["a"]);
  });
  it("anticipations dues : date arrivée seulement, la plus récente d'abord", () => {
    const a = (campagne: string, relance: string | null) => m({ campagne, etat: "a_suivre", relance });
    expect(anticipationsDues([a("x", "2026-11-12"), a("y", "2026-12-23"), a("z", "2027-01-15"), a("n", null)], JOUR).map((x) => x.campagne)).toEqual(["y", "x"]);
  });
  it("retrouve l'anticipation d'un sujet", () => {
    const h = [m({ etat: "a_suivre", campagne: "Le Smoking, 60 Years of an Icon — Hiver 2026" })];
    expect(anticipationDe({ marque: "Saint Laurent", campagne: "Le Smoking 60 years" }, h)).toBe(h[0]);
    expect(anticipationDe({ marque: "Saint Laurent", campagne: "Eyewear" }, h)).toBeNull();
  });
  it("cleCampagne normalise", () => expect(cleCampagne("L’Oréal", "Été  à Paris !")).toBe("l oreal ete a paris"));
});
