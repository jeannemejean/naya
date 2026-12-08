/** Chantier C : règles pures du relevé d'engagement (spec 2026-12-08-engagement-prospection). */

export const FENETRE_JOURS = 14;
export const AUDITS_MAX_SEMAINE = 20;
export const EXPIRATION_JOURS = 21;
export const LECTURES_MAX_JOUR = 60;
export const PAUSE_LECTURE_MS = 1500;

const JOUR = 86400000;

export const normaliserNom = (s: string | null | undefined): string =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function cleDePersonne(p: { linkedinProviderId?: string | null; instagramHandle?: string | null }): string | null {
  if (p.linkedinProviderId) return `li:${p.linkedinProviderId}`;
  const h = (p.instagramHandle ?? "").trim().replace(/^@/, "").toLowerCase();
  return h ? `ig:${h}` : null;
}

/** Clé d'un profil par son URL (sans schéma, sans www, sans paramètres ni barre finale, minuscules). */
export function cleUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const s = url.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
  return s ? `url:${s}` : null;
}

export type Campagne = { id: number; audience: string | null };

/** Une relation directe ne va que dans une campagne « relations » ; les autres jamais. */
export function campagnesPermises<C extends Campagne>(relationDirecte: boolean, campagnes: C[]): C[] {
  return campagnes.filter((c) => (c.audience === "relations") === relationDirecte);
}

export type Exclusion = "entreprise" | "moi" | "deja_prospect" | "bloque" | "cliente" | "ecartee" | "deja_vue";

export interface PersonneJugee { cle: string; linkedinProviderId?: string | null; nom?: string | null; profilUrl?: string | null; entreprise?: boolean }
export interface Contexte {
  monProviderId: string | null;
  /** Clés des prospects existants : li:<providerId>, ig:<handle>, url:<profil>. */
  clesLeads: Set<string>;
  bloque: (p: PersonneJugee) => boolean;
  /** Noms normalisés des clientes (nom et contact). */
  clientes: Set<string>;
  /** Clé → statut des personnes déjà vues par ce flux. */
  dejaVues: Map<string, string>;
}

// « vu » : retenue au tri mais au-delà du plafond de la semaine, retentée ; « ancien » : premier passage.
// « introuvable » ne revient pas : chaque recherche Instagram est payante.
const REVIENNENT = new Set(["vu", "expire"]);

export function exclusion(p: PersonneJugee, ctx: Contexte): Exclusion | null {
  if (p.entreprise) return "entreprise";
  if (ctx.monProviderId && p.linkedinProviderId === ctx.monProviderId) return "moi";
  const vu = ctx.dejaVues.get(p.cle);
  if (vu === "ecarte") return "ecartee";
  if (vu && !REVIENNENT.has(vu)) return "deja_vue";
  const url = cleUrl(p.profilUrl);
  const nom = normaliserNom(p.nom);
  if (ctx.clesLeads.has(p.cle) || (url && ctx.clesLeads.has(url)) || (nom && ctx.clesLeads.has(`nom:${nom}`))) return "deja_prospect";
  if (ctx.bloque(p)) return "bloque";
  if (nom && ctx.clientes.has(nom)) return "cliente";
  return null;
}

export const parleDuPost = (forme: string | null | undefined): boolean => forme === "regard" || forme === "coulisses";

export function aEnrichirCetteSemaine<T>(dejaEnrichis: number, candidats: T[]): T[] {
  return candidats.slice(0, Math.max(0, AUDITS_MAX_SEMAINE - dejaEnrichis));
}

/**
 * La revue tombe le premier jour ouvré de la semaine où quelqu'un attend : un jour ouvré,
 * personne déjà posée cette semaine, au moins une personne en attente.
 */
export function revueDue(aujourdhui: string, ouvre: (iso: string) => boolean, dejaCetteSemaine: boolean, enAttente: number): boolean {
  return enAttente > 0 && !dejaCetteSemaine && ouvre(aujourdhui);
}

export function aExpirer(createdAt: string, aujourdhui: string): boolean {
  const debut = new Date(createdAt).getTime();
  const fin = new Date(`${aujourdhui}T23:59:59Z`).getTime();
  return (fin - debut) / JOUR > EXPIRATION_JOURS;
}

const handleDe = (url: string | null | undefined) => /instagram\.com\/([^/?#]+)/i.exec(url ?? "")?.[1]?.toLowerCase() ?? null;

export type LeadConnu = {
  linkedinProviderId: string | null; linkedinUrl: string | null; instagramUrl: string | null; profileUrl: string | null;
  name: string | null; archivedAt: Date | string | null; tags: string[] | null;
};

/**
 * Les clés des prospects existants. Un prospect archivé PAR CE FLUX (expiré, écarté par l'analyse,
 * enrichissement en panne) ne compte pas : la personne peut revenir. Le nom normalisé rattrape un
 * profil dont l'URL n'a pas la même forme (identifiant public ou interne).
 */
export function clesDesLeads(ls: LeadConnu[]): Set<string> {
  const out = new Set<string>();
  for (const l of ls) {
    if (l.archivedAt && (l.tags ?? []).includes("engagement")) continue;
    if (l.linkedinProviderId) out.add(`li:${l.linkedinProviderId}`);
    const h = handleDe(l.instagramUrl) ?? handleDe(l.profileUrl);
    if (h) out.add(`ig:${h}`);
    for (const u of [l.linkedinUrl, l.profileUrl]) { const k = cleUrl(u); if (k) out.add(k); }
    const n = normaliserNom(l.name);
    if (n && !n.startsWith("@") && n.includes(" ")) out.add(`nom:${n}`);
  }
  return out;
}
