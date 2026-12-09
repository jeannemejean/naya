// Rectificatifs BOAMP (spec 2026-12-09) : reconnaître qu'un avis publié modifie, annule ou
// attribue un marché déjà suivi, et le rattacher à SA ligne. Pur : aucune base, aucun réseau.
// Rattachement seulement par lien publié (annonce_lie) ou dossier eForms commun (contractfolderid) :
// deux marchés au même intitulé ne sont pas le même marché.
import { lienSur, modificationsDe, type ModificationAO, type TypeModifAO } from "@shared/appels-offres";
import { numerosBoamp } from "./dedupe";
import { feuilles } from "./mapping";

export interface ModificationBoamp {
  avisId: string;
  type: TypeModifAO;
  publieLe: string | null;
  dateLimite: Date | null;
  resume: string | null;
  /** N° des avis que celui-ci cite (avis initial, rectificatifs précédents). */
  liees: string[];
  /** Dossier eForms (contractfolderid), commun à tous les avis d'une même procédure. */
  dossier: string | null;
  lien: string;
  /** Publié comme modification (nature ou état rectificatif, annulation, attribution). */
  signal: boolean;
}

export const RESUME_MAX = 600;
const CLES_RESUME = new Set(["infosRectif", "infosAnnulation", "ChangeDescription", "ChangeReasonDescription"]);
const ID_SUR = /^[A-Za-z0-9-]{3,60}$/;

const texte = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s || null;
};

function typeDe(nature: string | null, etat: string | null): TypeModifAO {
  if (nature === "ANNULATION" || etat === "ANNULATION") return "annulation";
  if (nature === "ATTRIBUTION") return "attribution";
  return "rectificatif";
}

const signale = (nature: string | null, etat: string | null) =>
  ["RECTIFICATIF", "ANNULATION", "ATTRIBUTION"].includes(nature ?? "") || ["RECTIFICATIF", "ANNULATION"].includes(etat ?? "");

export function modificationDepuisBoamp(r: Record<string, unknown>): ModificationBoamp | null {
  const avisId = texte(r.idweb);
  if (!avisId || !ID_SUR.test(avisId)) return null;
  let donnees: unknown = null;
  try { donnees = typeof r.donnees === "string" ? JSON.parse(r.donnees) : r.donnees ?? null; } catch { donnees = null; }
  const resume = donnees
    ? Array.from(new Set(feuilles(donnees).filter((f) => CLES_RESUME.has(f.cle) && f.valeur).map((f) => f.valeur.replace(/\s+/g, " ").trim()))).join(" ")
    : "";
  const d = texte(r.datelimitereponse);
  const dateLimite = d ? new Date(d) : null;
  const liees = (Array.isArray(r.annonce_lie) ? r.annonce_lie : r.annonce_lie ? [r.annonce_lie] : [])
    .map((x) => String(x).trim()).filter((x) => ID_SUR.test(x));
  const dossier = texte(r.contractfolderid);
  return {
    avisId,
    type: typeDe(texte(r.nature), texte(r.etat)),
    publieLe: texte(r.dateparution),
    dateLimite: dateLimite && !Number.isNaN(dateLimite.getTime()) ? dateLimite : null,
    resume: resume ? resume.slice(0, RESUME_MAX) : null,
    liees: Array.from(new Set(liees)),
    dossier: dossier && ID_SUR.test(dossier) ? dossier : null,
    lien: lienSur(r.url_avis) ?? `https://www.boamp.fr/pages/avis/?q=idweb:${encodeURIComponent(avisId)}`,
    signal: signale(texte(r.nature), texte(r.etat)),
  };
}

/** Ce que le suivi doit savoir d'une ligne Naya. */
export interface LigneSuivie {
  id: number;
  source: string;
  sourceId: string | null;
  reference: string | null;
  lienAvis: string | null;
  avisLies: string[];
  dossier: string | null;
  dateLimite: Date | string | null;
  statut: string;
}

/** Les n° BOAMP qui désignent cette ligne (le sien, ceux cités par Notion, ceux déjà rattachés). */
function numerosDe(l: LigneSuivie): string[] {
  const propres = l.source === "boamp" && l.sourceId ? [l.sourceId] : l.source === "notion_import" ? numerosBoamp(l.reference, l.lienAvis) : [];
  return [...propres, ...(l.avisLies ?? [])];
}

/** L'avis est déjà une ligne, ou déjà rattaché à une ligne : rien à faire, ni à insérer. */
export const dejaConnu = (m: ModificationBoamp, lignes: LigneSuivie[]): boolean =>
  lignes.some((l) => numerosDe(l).includes(m.avisId));

/**
 * La ligne que cet avis modifie, ou null (aussi si déjà connu : idempotent). Par lien publié
 * seulement si l'avis est publié comme modification (un avis initial peut citer une procédure
 * précédente) ; par dossier eForms commun quel que soit son état (même procédure). Entre plusieurs
 * lignes possibles, celle d'origine (qu'aucune autre ligne n'a rattachée) d'abord.
 */
export function rattacher(m: ModificationBoamp, lignes: LigneSuivie[]): LigneSuivie | null {
  if (dejaConnu(m, lignes)) return null;
  const candidates = lignes.filter((l) => l.source !== "ted" && (
    (m.signal && numerosDe(l).some((n) => m.liees.includes(n))) || (!!m.dossier && l.dossier === m.dossier)
  ));
  const rattachee = (l: LigneSuivie) => !!l.sourceId && lignes.some((o) => o !== l && (o.avisLies ?? []).includes(l.sourceId!));
  return candidates.find((l) => !rattachee(l)) ?? candidates[0] ?? null;
}

const STATUTS_MORTS = new Set(["ecarte", "perdu", "gagne"]);
export const MARGE_SUIVI_MS = 86_400_000;

/** N° et dossiers à interroger : lignes encore utiles (date à venir ou inconnue, statut vivant). */
export function suivisDe(lignes: LigneSuivie[], maintenant: Date): { numeros: string[]; dossiers: string[] } {
  const numeros = new Set<string>();
  const dossiers = new Set<string>();
  for (const l of lignes) {
    if (l.source === "ted" || STATUTS_MORTS.has(l.statut)) continue;
    const lim = l.dateLimite ? new Date(l.dateLimite).getTime() : null;
    if (lim !== null && !Number.isNaN(lim) && lim < maintenant.getTime() - MARGE_SUIVI_MS) continue;
    for (const n of numerosDe(l)) numeros.add(n);
    if (l.dossier) dossiers.add(l.dossier);
  }
  return { numeros: Array.from(numeros), dossiers: Array.from(dossiers) };
}

export const PAQUET_SUIVI = 40;

/** Clause ODSQL ; null si un identifiant n'est pas sûr (rien d'autre ne part dans une requête). */
export function clauseSuivi(numeros: string[], dossiers: string[], depuis: string): string | null {
  if ([...numeros, ...dossiers].some((x) => !ID_SUR.test(x)) || !/^\d{4}-\d{2}-\d{2}$/.test(depuis)) return null;
  const liste = (l: string[]) => l.map((x) => `"${x}"`).join(",");
  const ou = [
    numeros.length ? `annonce_lie in (${liste(numeros)})` : null,
    dossiers.length ? `contractfolderid in (${liste(dossiers)})` : null,
  ].filter(Boolean);
  if (ou.length === 0) return null;
  return `dateparution>=date'${depuis}' AND (${ou.join(" OR ")})`;
}

/** L'entrée gardée sur la ligne. La nouvelle date n'est notée que si elle change. */
export function versModificationAO(m: ModificationBoamp, ancienne: Date | string | null): ModificationAO {
  const avant = ancienne ? new Date(ancienne) : null;
  const avantIso = avant && !Number.isNaN(avant.getTime()) ? avant.toISOString() : null;
  const apres = m.dateLimite ? m.dateLimite.toISOString() : null;
  return {
    avisId: m.avisId, type: m.type, publieLe: m.publieLe,
    ancienneDateLimite: avantIso, nouvelleDateLimite: apres && apres !== avantIso ? apres : null,
    resume: m.resume, lien: m.lien,
  };
}

/** Ce qu'une modification change sur une ligne ; null si déjà appliquée (idempotent). */
export function miseAJourModification(
  l: { sourceId: string | null; avisLies: string[] | null; dateLimite: Date | string | null; modifications: unknown; dossier: string | null },
  m: ModificationBoamp,
): { avisLies: string[]; modifications: ModificationAO[]; dateLimite: Date | null; dossier: string | null; modif: ModificationAO } | null {
  const lies = l.avisLies ?? [];
  if (l.sourceId === m.avisId || lies.includes(m.avisId)) return null;
  const connues = modificationsDe(l.modifications);
  // Un avis plus ancien que la dernière modification connue ne ramène pas une date dépassée.
  const plusRecent = connues.reduce((max, x) => (x.publieLe && x.publieLe > max ? x.publieLe : max), "");
  const tardif = !!plusRecent && (m.publieLe ?? "") < plusRecent;
  const modif = versModificationAO(tardif ? { ...m, dateLimite: null } : m, l.dateLimite);
  const avant = l.dateLimite ? new Date(l.dateLimite) : null;
  return {
    avisLies: [...lies, m.avisId],
    modifications: [...connues, modif],
    dateLimite: (tardif ? null : m.dateLimite) ?? (avant && !Number.isNaN(avant.getTime()) ? avant : null),
    dossier: l.dossier ?? m.dossier,
    modif,
  };
}
