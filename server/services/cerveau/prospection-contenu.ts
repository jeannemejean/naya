/**
 * Cerveau, lot 1 (spec 2026-12-08) : ce que le plan de contenu sait de la prospection en cours.
 * PUR : la section du prompt, les langues qu'elle ouvre. Aucune règle propre à une marque : les
 * formes viennent de la méthode du plan, les langues des campagnes de prospection du projet.
 */
import type { Methode } from "../methodes/types";

/** Les formes du premier levier de contenu (module « campagnes ») de la méthode qui en porte. */
export function formesDuPlan(methode: Methode | null): string[] {
  const levier = methode?.leviers.find((l) => l.module === "campagnes" && l.formes?.length);
  return levier?.formes ? [...levier.formes] : [];
}

export type CampagneProspectionContenu = {
  nom: string; cible: string | null; offre: string | null; brief: string | null; angle: string | null;
  marche: string | null; langue: "fr" | "en" | null;
  /** Dates ISO des vagues envoyées, la plus récente d'abord (3 au plus). */
  dernieresVagues: string[];
  /** Lot 2 : dates ISO des vagues prévues par la couche de l'objectif, à venir (3 au plus). */
  prochainesVagues: string[];
};

const LIBELLES_FORMES: Record<string, string> = {
  regard: "regard (the brand's point of view)",
  coulisses: "coulisses (the work shown: specs, how a campaign is built)",
};

/** Les langues autres que le français qu'une campagne du projet ouvre aux posts. */
export function languesPermises(campagnes: CampagneProspectionContenu[]): Set<string> {
  return new Set(campagnes.map((c) => c.langue).filter((l): l is "en" => l != null && l !== "fr"));
}

function ligneCampagne(c: CampagneProspectionContenu): string {
  const morceaux = [
    `- "${c.nom}"`,
    c.cible ? `target: ${c.cible}` : "",
    c.offre ? `offer: ${c.offre}` : "",
    c.angle ? `angle: ${c.angle}` : "",
    c.brief ? `brief: ${c.brief}` : "",
    c.marche ? `market: ${c.marche}` : "",
    c.langue ? `language: ${c.langue}` : "",
    c.prochainesVagues.length ? `next waves: ${c.prochainesVagues.join(", ")}` : "",
    c.dernieresVagues.length ? `last waves: ${c.dernieresVagues.join(", ")}` : "no wave sent yet",
  ].filter(Boolean);
  return morceaux.join(" — ");
}

/** null quand il n'y a ni campagne ni forme : le prompt reste celui d'aujourd'hui. */
export function sectionProspection(campagnes: CampagneProspectionContenu[], formes: string[], aujourdhui: string): string | null {
  if (campagnes.length === 0 && formes.length === 0) return null;
  const lignes: string[] = [];
  if (campagnes.length) {
    lignes.push(`PROSPECTION IN PROGRESS (what this content must support; today is ${aujourdhui}):`);
    lignes.push(...campagnes.map(ligneCampagne));
  }
  if (formes.length) {
    lignes.push(
      `Every week, the original pieces alternate these forms: ${formes.map((f) => LIBELLES_FORMES[f] ?? f).join(", ")}. Put the form in "forme".`,
    );
  }
  lignes.push(
    "RULES FOR THIS:",
    ...(campagnes.length ? ["- Carry the theme of the campaign whose next wave is closest (before and during the wave); if none is planned, the most recent one."] : []),
    "- Never a purely commercial post, never pitch publicly.",
    '- Never argue with "a French voice" or "a French point of view".',
    "- A targeted brand may be named only to compliment it, adding the brand's own touch (what we see in it, how we would extend it); never criticise it.",
    `- "langue": "en" only for pieces serving a campaign whose language is en (the whole post in English, on every network); otherwise omit "langue".`,
    `- "raison": one sentence (max 160 characters) saying how this piece serves the goal, naming the campaign or wave when there is one; never generic like "builds awareness".`,
  );
  return lignes.join("\n");
}

/** Le thème de la prospection d'une marque liée : matière de sujets seulement, jamais de langue. */
export function sectionThemeLie(campagnes: CampagneProspectionContenu[]): string | null {
  if (campagnes.length === 0) return null;
  return [
    "THEME OF THE LINKED BRAND'S PROSPECTION (subject matter only):",
    ...campagnes.map((c) => [`- "${c.nom}"`, c.cible ? `target: ${c.cible}` : "", c.angle ? `angle: ${c.angle}` : ""].filter(Boolean).join(" — ")),
    "Write in this brand's own language; never pitch.",
  ].join("\n");
}

/** Code pays ISO à 2 lettres, en majuscules ; sinon null. */
export function normaliserMarche(v: unknown): string | null {
  const t = typeof v === "string" ? v.trim() : "";
  return /^[A-Za-z]{2}$/.test(t) ? t.toUpperCase() : null;
}

/** « fr » ou « en » (seules langues prises en charge au lot 1) ; sinon null. */
export function normaliserLangue(v: unknown): "fr" | "en" | null {
  const t = typeof v === "string" ? v.trim().toLowerCase() : "";
  return t === "fr" || t === "en" ? t : null;
}

/**
 * Ce que l'ICP généré peut remplir sur la campagne : seulement le marché, s'il est vide ; null si rien.
 * Jamais la langue : `searchLanguage` est la langue des profils des prospects, pas celle des posts
 * (une cible parisienne aux profils en anglais ne doit pas faire passer la marque en anglais).
 */
export function marcheDepuisIcp(
  campagne: { marche: string | null },
  icp: { searchCountry?: string },
): { marche: string } | null {
  const m = normaliserMarche(icp.searchCountry);
  return !campagne.marche && m ? { marche: m } : null;
}
