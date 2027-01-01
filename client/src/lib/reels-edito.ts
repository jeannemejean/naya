// Les Reels de L'édito à l'écran : l'ordre, les phrases, les gestes.
import type { TFunction } from "i18next";
import { rangReel, type EditionVue, type ReelVue, type SujetVue, type TexteReel } from "@shared/edition";
import type { MorceauMc } from "@shared/envoi-metricool";
import { jourPlus } from "@shared/strategie/jours";
import { apiRequest } from "@/lib/queryClient";
import { heureAffichee, jourProche } from "@/lib/strategies-textes";

const BASE = "/api/edition/reels";
const jourLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** « aujourd'hui à 17 h », « demain à 12 h », « lundi à 9 h 15 ». */
export function momentDit(iso: string, t: TFunction, langue: string | undefined, maintenant = new Date()): string {
  const jour = jourLocal(new Date(iso)), auj = jourLocal(maintenant);
  return t("edito.reel.moment", { jour: jour === jourPlus(auj, -1) ? t("edito.reel.hier") : jourProche(t, langue, auj, jour), heure: heureAffichee(langue, pourChamp(iso).slice(11)) });
}
/** La valeur d'un champ « date et heure », et son retour. */
export const pourChamp = (iso: string): string => { const d = new Date(iso); return `${jourLocal(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

const nu = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** Le titre tel que la légende l'écrit (« Pas envie. ») plutôt qu'en capitales. */
export function titreReel(s: Pick<SujetVue, "mecanisme">, r: Pick<ReelVue, "texte" | "legende">): string {
  const titre = r.texte?.titre;
  if (!titre) return s.mecanisme;
  const debut = r.legende.split("\n", 1)[0].trim();
  return nu(debut) === nu(titre) ? debut : titre;
}

/** À regarder, en cours, validés, en ligne ; dans chacun, les jours d'avant d'abord. Les sujets écartés ferment la marche. */
export function cartesEdito(e: EditionVue): SujetVue[] {
  const rang = (s: SujetVue) => (s.etat === "ecarte" ? 9 : s.reel ? rangReel(s.reel.affichage) : 1);
  return [...(e.reels?.avant ?? []), ...e.sujets, ...e.ecartes].sort((a, b) => rang(a) - rang(b) || a.jour.localeCompare(b.jour) || a.rang - b.rang);
}

const reelsDe = (e: EditionVue): ReelVue[] => cartesEdito(e).flatMap((s) => (s.etat !== "ecarte" && s.reel ? [s.reel] : []));
/** Quelque chose avance sans Jeanne : la page se relit souvent. */
export const reelsAvancent = (e: EditionVue | undefined): boolean => !!e?.reels && reelsDe(e).some((r) => rangReel(r.affichage) === 1 || r.affichage === "envoi" || r.affichage === "parti");

/** « 1 Reel à regarder, 1 en cours, 1 qui part à 17 h. » */
export function resumeReels(e: EditionVue, t: TFunction, langue: string | undefined, maintenant = new Date()): string | null {
  const l = reelsDe(e), n = (r: number) => l.filter((x) => rangReel(x.affichage) === r);
  if (!l.length) return null;
  const valides = n(2), seul = valides.length === 1 && valides[0].affichage === "programme" ? valides[0].depart : null;
  return `${[
    n(0).length ? t("edito.reel.resume.aRegarder", { count: n(0).length }) : t("edito.reel.resume.rien"),
    n(1).length ? t("edito.reel.resume.enCours", { count: n(1).length }) : null,
    seul ? t("edito.reel.resume.part", { quand: momentDit(seul.le, t, langue, maintenant) }) : valides.length ? t("edito.reel.resume.valides", { count: valides.length }) : null,
    n(3).length ? t("edito.reel.resume.enLigne", { count: n(3).length }) : null,
  ].filter(Boolean).join(", ")}.`;
}

/** Ce que dit la carte, en une phrase. */
export function phraseReel(r: ReelVue, prochainPassage: string, t: TFunction, langue: string | undefined, maintenant = new Date()): string {
  const dit = (iso: string | null | undefined) => (iso ? momentDit(iso, t, langue, maintenant) : "");
  const quand = r.affichage === "texte_pret" || r.affichage === "refaire" ? dit(prochainPassage) : r.affichage === "publie" ? dit(r.publieLe) : dit(r.depart?.le);
  if (r.affichage === "arrete") return r.raison ?? t("edito.reel.etat.arrete");
  return t(`edito.reel.etat.${r.affichage}`, { quand, raison: r.raison ?? "" }).trim();
}

/** Ce qui peut encore changer : le texte (la vidéo est refaite) ; la légende, l'heure, la musique et les comptes. */
export const texteModifiable = (r: ReelVue) => ["texte_pret", "montage", "refaire", "a_regarder"].includes(r.affichage);
export const reglagesModifiables = (r: ReelVue) => texteModifiable(r) || ["programme", "en_brouillon", "rate"].includes(r.affichage);

/**
 * La légende en cours de frappe : enregistrée en quittant le champ, et avant de valider. Un envoi à la fois ; un refus
 * ne bloque que le texte refusé.
 */
export function gardeLegende(initiale: string) {
  let sue = initiale;
  let vol: { texte: string; suite: Promise<boolean> } | null = null;
  return {
    enregistrer(voulu: string, envoyer: (texte: string) => Promise<boolean>): Promise<boolean> {
      if (vol?.texte === voulu) return vol.suite;
      if (!vol && voulu === sue) return Promise.resolve(true);
      const avant = vol?.suite ?? Promise.resolve(true);
      const ceci = { texte: voulu, suite: avant.then(() => envoyer(voulu)).then((ok) => { if (ok) sue = voulu; if (vol === ceci) vol = null; return ok; }) };
      vol = ceci;
      return ceci.suite;
    },
    attendre: (): Promise<boolean> => vol?.suite ?? Promise.resolve(true),
    /** La page s'est relue : rend ce que le champ doit montrer. */
    relue(texte: string): (champ: string) => string {
      const connus = [sue, vol?.texte];
      sue = texte;
      return (champ) => (connus.includes(champ) ? texte : champ);
    },
  };
}

export interface ResultatGeste { ok: true; etat?: "programme" | "brouillon" | "retire" | "en_ligne" | "enregistre"; le?: string | null }
export interface Musiques { jour: string | null; morceaux: (MorceauMc & { explicite: boolean })[]; proposition: MorceauMc | null; choisi?: MorceauMc | null }
export type Correction = { texte?: TexteReel; legende?: string; depart?: string | null; musique?: MorceauMc | null; identifications?: string[] };

const envoyer = async (methode: string, chemin: string, corps?: unknown, timeoutMs?: number): Promise<ResultatGeste> =>
  (await apiRequest(methode, `${BASE}/${chemin}`, corps, timeoutMs ? { timeoutMs } : undefined)).json();
export const reelsApi = {
  corriger: (id: number, c: Correction) => envoyer("PATCH", String(id), c, 60_000),
  demander: (id: number, texte: string) => envoyer("POST", `${id}/demander`, { texte }),
  valider: (r: ReelVue) => envoyer("POST", `${r.id}/valider`, { depart: r.depart?.le, audioId: r.musique?.audioId }, 90_000),
  annuler: (id: number) => envoyer("POST", `${id}/annuler`, {}, 60_000),
  musiques: async (id: number): Promise<Musiques> => (await apiRequest("GET", `${BASE}/${id}/musiques`)).json(),
};

const ERREURS = ["texte", "legende", "depart", "choix", "demande", "valide", "en_cours", "parti", "imminent", "brouillon_passe", "change", "ecarte"];
/** Le message rendu par Metricool, sinon la phrase de ce refus, sinon « Ça n'a pas marché ». */
export function erreurReel(e: unknown, t: TFunction): string {
  const corps = String(e instanceof Error ? e.message : e).match(/\{.*\}/s)?.[0];
  try {
    const lu = corps ? JSON.parse(corps) as { erreur?: string; message?: string } : {};
    if (lu.message) return lu.message;
    if (lu.erreur && ERREURS.includes(lu.erreur)) return t(`edito.reel.erreurs.${lu.erreur}`);
  } catch { /* réponse illisible : la phrase générale */ }
  return t("edito.erreur");
}
