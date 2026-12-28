// Les chiffres LinkedIn d'un compte (spec 2026-12-28-chiffres-linkedin). PUR, sans IA : la moyenne,
// la lecture de chaque post et son rapprochement avec les posts de Naya.
import {
  METRIQUES_LINKEDIN, VUES_MIN_LINKEDIN, type ChiffresPostLinkedin, type CompteLinkedin, type LectureLinkedin,
} from "@shared/chiffres-linkedin";
import type { StatLinkedinMc } from "../metricool/client";
import { MIN_POSTS, retrouveur, SEUIL_BAS, SEUIL_HAUT, type PostNaya } from "./ce-qui-marche";

const JOUR_MS = 86_400_000;
const PERIODE_MS = 30 * JOUR_MS;
/** En dessous, 30 jours ne suffisent pas à une moyenne : on prend toute la période lue. */
const MIN_SUR_30_JOURS = 5;
/** Avant 48 h, les vues d'un post montent encore. */
const FRAIS_MS = 2 * JOUR_MS;

const age = (s: { publieLe: string }, maintenant: Date) => maintenant.getTime() - Date.parse(s.publieLe);

/** Vues moyennes par post : les 30 derniers jours s'ils suffisent, sinon toute la période lue. null si trop peu. */
export function moyenneDuCompte(stats: StatLinkedinMc[], maintenant: Date): number | null {
  const mesures = stats.filter((s) => s.vues != null && age(s, maintenant) >= FRAIS_MS);
  const recents = mesures.filter((s) => age(s, maintenant) <= PERIODE_MS);
  const base = recents.length >= MIN_SUR_30_JOURS ? recents : mesures;
  return base.length >= MIN_POSTS ? base.reduce((a, s) => a + s.vues!, 0) / base.length : null;
}

export function lecture(s: StatLinkedinMc, moyenne: number | null, maintenant: Date): LectureLinkedin {
  if (s.vues == null || moyenne == null) return null;
  if (age(s, maintenant) < FRAIS_MS) return "trop_tot";
  if (s.vues < VUES_MIN_LINKEDIN) return "trop_peu_vu";
  const ratio = s.vues / moyenne;
  return ratio >= SEUIL_HAUT ? "au_dessus" : ratio <= SEUIL_BAS ? "en_dessous" : "proche";
}

const premiereLigne = (texte: string) => texte.split("\n").map((l) => l.trim()).find(Boolean)?.slice(0, 160) ?? "";

/** Le compte tel qu'affiché, et les chiffres de chaque post de Naya retrouvé (toute la période lue). */
export function compteLinkedin(
  c: { cle: string; projectId: number; nom: string }, stats: StatLinkedinMc[], posts: PostNaya[], maintenant: Date,
): { compte: CompteLinkedin; parPost: Record<number, ChiffresPostLinkedin> } {
  const brute = moyenneDuCompte(stats, maintenant);
  const moyenne = brute == null ? null : Math.round(brute);
  const retrouver = retrouveur(posts);
  const parPost: Record<number, ChiffresPostLinkedin> = {};
  const lignes = [...stats].sort((a, b) => b.publieLe.localeCompare(a.publieLe)).map((s, i) => {
    const contentId = retrouver({ reseau: "linkedin", publieLe: s.publieLe, texte: s.texte })?.id ?? null;
    if (contentId != null) parPost[contentId] = { vues: s.vues, personnes: s.personnes, moyenne };
    return {
      s, post: {
        cle: s.id ?? `${s.publieLe}-${i}`, publieLe: s.publieLe, titre: premiereLigne(s.texte), url: s.url, contentId,
        vues: s.vues, personnes: s.personnes, reactions: s.reactions, commentaires: s.commentaires, partages: s.partages,
        lecture: lecture(s, brute, maintenant),
      },
    };
  });
  return {
    compte: {
      ...c, statut: "ok", moyenne,
      nonDonnes: stats.length ? METRIQUES_LINKEDIN.filter((m) => stats.every((s) => s[m] == null)) : [],
      posts: lignes.filter((l) => age(l.s, maintenant) <= PERIODE_MS).map((l) => l.post),
    },
    parPost,
  };
}
