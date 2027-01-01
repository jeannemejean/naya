// L'édito : ce que l'écran montre et ce que ses boutons changent (PUR).
import type { Edition, EditionReglages, SujetEdition } from "@shared/schema";
import type { EditionVue, EtatSujet, Magazine, ReelsVue, ReelVue, Stade, StatutEdition, SujetVue } from "@shared/edition";
import { SUJETS_MAX } from "./choisir";
import { ReponseSansPage } from "./adresse-sure";
import { attribut, balisesSeules } from "./balises";
import { adresse, lireFlux, lireUne } from "./flux";
import { dansLaFenetre, ESSAIS_MAX, type Collecte } from "./passage";
import { cleAdresse } from "./regrouper";
import { parisTodayString } from "../../utils/timezone";

export const vueSujet = (s: SujetEdition, reel: ReelVue | null = null): SujetVue => ({
  id: s.id, jour: s.jour, reel, rang: s.rang, etat: s.etat as EtatSujet, marque: s.marque, campagne: s.campagne, mecanisme: s.mecanisme, these: s.these, hypothese: s.hypothese,
  decision: s.decision, stade: s.stade as Stade | null, dates: s.dates, sources: s.sources, raisonEcart: s.raisonEcart,
});

export function vueEdition(a: { jour: string; reglages: EditionReglages | null; edition: Edition | null; sujets: SujetEdition[]; precedents: string[]; maintenant: Date; reels?: { par: Map<number, ReelVue>; reels: ReelsVue } | null }): EditionVue {
  const { edition: e, reglages: r } = a;
  const avance = !!e && !!r && e.etape !== "prete" && e.essais < ESSAIS_MAX && a.jour === parisTodayString(a.maintenant) && dansLaFenetre(a.maintenant, r.jours);
  const statut: StatutEdition = !e ? "absente" : e.etape === "prete" ? "prete" : avance ? "en_preparation" : "arretee";
  const c = (e?.collecte ?? null) as Collecte | null;
  const muets = new Set(c?.muets ?? []);
  const vues = a.sujets.filter((s) => s.etat !== "sans_sources").map((s) => vueSujet(s, a.reels?.par.get(s.id) ?? null));
  return {
    jour: a.jour, reglee: !!r, statut,
    raison: e?.raison ?? (statut === "arretee" ? "Naya n'a pas eu le temps de finir cette édition." : null),
    sujets: vues.filter((s) => s.etat !== "remplacant" && s.etat !== "ecarte"), remplacants: vues.filter((s) => s.etat === "remplacant"), ecartes: vues.filter((s) => s.etat === "ecarte"),
    magazines: (r?.sources ?? []).map((m) => ({ ...m, muet: m.actif && muets.has(m.nom) })), lus: c?.lus ?? 0,
    precedents: a.precedents.filter((j) => j !== a.jour), reels: a.reels?.reels ?? null,
  };
}

type Changement = { id: number; etat: EtatSujet; raisonEcart?: string | null };

const premierRemplacant = (sujets: SujetEdition[]): Changement[] =>
  sujets.filter((s) => s.etat === "remplacant").sort((x, y) => x.rang - y.rang).slice(0, 1).map((s) => ({ id: s.id, etat: "a_relire" }));

/** Naya ou Claude n'a pas pu en faire un Reel : il sort, et le premier remplaçant monte s'il est encore temps. */
export function ceder(sujets: SujetEdition[], id: number, remplacer: boolean): Changement[] | null {
  if (sujets.find((s) => s.id === id)?.etat !== "a_relire") return null;
  return [{ id, etat: "sans_sources" }, ...(remplacer ? premierRemplacant(sujets) : [])];
}

/** Le sujet sort, le premier remplaçant prend sa place si `remplacer`. Déjà écarté : seule la raison s'ajoute. Null : ne s'écarte pas. */
export function ecarter(sujets: SujetEdition[], id: number, raison: string | null, remplacer = true): Changement[] | null {
  if (raison && sujets.find((s) => s.id === id)?.etat === "ecarte") return [{ id, etat: "ecarte", raisonEcart: raison }];
  if (sujets.find((s) => s.id === id)?.etat !== "a_relire") return null;
  return [{ id, etat: "ecarte", raisonEcart: raison }, ...(remplacer ? premierRemplacant(sujets) : [])];
}

/** Le sujet revient ; s'il y en a alors trop, le dernier arrivé redevient remplaçant, sauf si Claude a déjà pris sa vidéo (`gardes`). */
export function reprendre(sujets: SujetEdition[], id: number, gardes: ReadonlySet<number> = new Set()): Changement[] | null {
  if (sujets.find((s) => s.id === id)?.etat !== "ecarte") return null;
  const visibles = sujets.filter((s) => s.etat !== "remplacant" && s.etat !== "ecarte" && s.etat !== "sans_sources");
  const dernier = visibles.filter((s) => s.etat === "a_relire" && !gardes.has(s.id)).sort((x, y) => y.rang - x.rang)[0];
  return [{ id, etat: "a_relire", raisonEcart: null }, ...(visibles.length >= SUJETS_MAX && dernier ? [{ id: dernier.id, etat: "remplacant" as const }] : [])];
}

export const MAGAZINES_MAX = 80;

/** « vogue.fr » ou « http://vogue.fr » → https://vogue.fr/ ; null si ce n'est pas une adresse. */
export function adresseSaisie(brut: string): string | null {
  const t = brut.trim();
  if (!t || /\s/.test(t)) return null;
  const url = adresse(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t.replace(/^http:/i, "https:") : `https://${t}`);
  return url && new URL(url).hostname.includes(".") ? url : null;
}

/** Comment lire ce titre : son flux s'il en a un, sinon sa page d'accueil. Null : rien de lisible. */
export async function reconnaitre(url: string, telecharger: (u: string) => Promise<string>): Promise<Pick<Magazine, "url" | "type" | "langue"> | null> {
  if (/(^|\.)instagram\.com$/.test(new URL(url).hostname)) {
    const compte = new URL(url).pathname.split("/").filter(Boolean)[0];
    return compte ? { url: `https://www.instagram.com/${compte}/`, type: "instagram", langue: "" } : null;
  }
  let page: string;
  try {
    page = await telecharger(url);
  } catch (e) {
    // Il refuse les lectures automatiques : on n'insiste pas, ses titres viendront de la recherche.
    if (e instanceof ReponseSansPage && e.refus) return { url, type: "recherche", langue: "" };
    throw e;
  }
  const langue = (page.match(/<language>\s*([a-z]{2})/i)?.[1] ?? page.match(/<html[^<>]*\slang=["']?([a-z]{2})/i)?.[1] ?? "").toLowerCase();
  if (lireFlux(page, "").length) return { url, type: "flux", langue };
  const annonce = attribut(balisesSeules(page, "link").find((l) => /application\/(rss|atom)\+xml/i.test(l) && !/comment/i.test(l)) ?? "", "href");
  const flux = annonce ? adresse(annonce, url)?.replace(/^http:/, "https:") ?? null : null;
  if (flux) {
    const lu = await telecharger(flux).catch(() => "");
    if (lireFlux(lu, "").length) return { url: flux, type: "flux", langue };
  }
  return lireUne(page, url, "").length >= 3 ? { url, type: "une", langue } : null;
}

export const dejaPresent = (sources: Magazine[], url: string): boolean => sources.some((m) => cleAdresse(m.url) === cleAdresse(url));

export function ajouterMagazine(sources: Magazine[], m: Magazine): Magazine[] | null {
  return dejaPresent(sources, m.url) || sources.length >= MAGAZINES_MAX ? null : [...sources, m];
}

export function activerMagazine(sources: Magazine[], url: string, actif: boolean): Magazine[] | null {
  return sources.some((m) => m.url === url) ? sources.map((m) => (m.url === url ? { ...m, actif } : m)) : null;
}
