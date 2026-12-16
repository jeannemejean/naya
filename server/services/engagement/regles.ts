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
  /** Les fiches vivantes, pour rattacher une réaction à son prospect. */
  leads?: IndexLeads;
  /** Clé → ce qui est déjà noté de la personne. */
  vues?: Map<string, PersonneVue>;
  /** Réactions de prospects connus déjà relevées (cleReaction) : relues chaque matin, elles ne sont neuves qu'une fois. */
  reactionsVues?: Set<string>;
}
export interface PersonneVue {
  statut: string; raison: string | null; leadId: number | null; reaction: string; postCle: string | null;
  nom: string | null; profilUrl: string | null;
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

function clesDuLead(l: LeadConnu): string[] {
  const out: string[] = [];
  if (l.linkedinProviderId) out.push(`li:${l.linkedinProviderId}`);
  const h = handleDe(l.instagramUrl) ?? handleDe(l.profileUrl);
  if (h) out.push(`ig:${h}`);
  for (const u of [l.linkedinUrl, l.profileUrl]) { const k = cleUrl(u); if (k) out.push(k); }
  const n = normaliserNom(l.name);
  if (n && !n.startsWith("@") && n.includes(" ")) out.push(`nom:${n}`);
  return out;
}

/**
 * Les clés des prospects existants. Un prospect archivé PAR CE FLUX (expiré, écarté par l'analyse,
 * enrichissement en panne) ne compte pas : la personne peut revenir. Le nom normalisé rattrape un
 * profil dont l'URL n'a pas la même forme (identifiant public ou interne).
 */
export function clesDesLeads(ls: LeadConnu[]): Set<string> {
  return new Set(ls.filter((l) => !(l.archivedAt && (l.tags ?? []).includes("engagement"))).flatMap(clesDuLead));
}

type LeadLie = { id: number; providerId: string | null; slug: string | null };
export interface IndexLeads { parCle: Map<string, LeadLie>; vivants: Set<number> }

/** Le nom public d'un profil LinkedIn ; null pour un identifiant interne (ACoAA…), qui ne dit rien. */
const slugPublic = (url: string | null | undefined): string | null => {
  const s = /linkedin\.com\/in\/([^/?#]+)/i.exec(url ?? "")?.[1] ?? null;
  return s && !/^AC[a-z]AA/i.test(s) ? s.toLowerCase() : null;
};

export function ajouterLead(index: IndexLeads, l: LeadConnu & { id: number }): void {
  if (l.archivedAt) return;
  index.vivants.add(l.id);
  const lie = { id: l.id, providerId: l.linkedinProviderId, slug: slugPublic(l.linkedinUrl) ?? slugPublic(l.profileUrl) };
  for (const k of clesDuLead(l)) {
    const deja = index.parCle.get(k);
    // Deux fiches du même nom : ce nom ne désigne plus personne.
    if (deja && deja.id !== l.id && k.startsWith("nom:")) index.parCle.set(k, { id: 0, providerId: null, slug: null });
    else if (!deja) index.parCle.set(k, lie);
  }
}

export function indexerLeads(ls: (LeadConnu & { id: number })[]): IndexLeads {
  const index: IndexLeads = { parCle: new Map(), vivants: new Set() };
  for (const l of ls) ajouterLead(index, l);
  return index;
}

/** La fiche d'une personne. Par le nom, seulement si rien ne dit que c'est une homonyme. */
export function leadDe(p: PersonneJugee, index: IndexLeads): number | null {
  const url = cleUrl(p.profilUrl);
  const sur = index.parCle.get(p.cle) ?? (url ? index.parCle.get(url) : undefined);
  if (sur) return sur.id;
  const l = index.parCle.get(`nom:${normaliserNom(p.nom)}`);
  if (!l || !l.id) return null;
  if (l.providerId && p.linkedinProviderId && l.providerId !== p.linkedinProviderId) return null;
  const slug = slugPublic(p.profilUrl);
  return l.slug && slug && l.slug !== slug ? null : l.id;
}

/** Le prospect vivant à qui appartient cette réaction ; null : aucun, la personne suit le parcours habituel. */
export function leadConnu(p: PersonneJugee, ctx: Contexte): number | null {
  if (!ctx.leads || p.entreprise || (ctx.monProviderId && p.linkedinProviderId === ctx.monProviderId)) return null;
  const direct = leadDe(p, ctx.leads);
  if (direct != null) return direct;
  // Un compte Instagram déjà identifié garde sa fiche : pas de nouvelle recherche payante.
  const vu = ctx.vues?.get(p.cle);
  if (!vu) return null;
  if (vu.leadId != null && ctx.leads.vivants.has(vu.leadId)) return vu.leadId;
  return leadDe({ cle: p.cle, nom: vu.nom, profilUrl: vu.profilUrl }, ctx.leads);
}

type Reaction = { reaction: string; postCle: string | null };
export const cleReaction = (cle: string, r: Reaction): string => `r:${cle}|${r.reaction}|${r.postCle ?? ""}`;

/** Les réactions à un post (un abonnement n'en est pas une). */
export const surUnPost = <R extends Reaction>(brutes: R[]): R[] => brutes.filter((r) => r.reaction !== "abonne" && !!r.postCle);

/**
 * La réaction qu'on n'avait jamais vue, le commentaire d'abord ; null si rien de neuf. Un like sur un
 * post déjà commenté n'apprend rien.
 */
export function reactionNeuve<R extends Reaction>(cle: string, brutes: R[], avant: PersonneVue | undefined, memoire: Set<string>): R | null {
  const connue = (r: Reaction) => memoire.has(cleReaction(cle, r)) || (avant?.reaction === r.reaction && avant.postCle === r.postCle);
  const neuves = surUnPost(brutes).filter((r) => !connue(r) && !connue({ ...r, reaction: "commentaire" }));
  return neuves.find((r) => r.reaction === "commentaire") ?? neuves[0] ?? null;
}

// Premier passage, retenue ou écartée en revue : ce statut raconte autre chose qu'une réaction à suivre.
const GARDENT_LEUR_STATUT = new Set(["prospect", "ancien", "retenu", "ecarte"]);

/** Réaction déjà connue : ce qu'il manque à sa ligne pour être rattachée à la fiche ; null si rien. */
export function lienAPoser(avant: PersonneVue, leadId: number): { leadId: number; statut?: string; raison?: string } | null {
  const suivie = GARDENT_LEUR_STATUT.has(avant.statut) || avant.reaction === "abonne";
  if (suivie) return avant.leadId === leadId ? null : { leadId };
  return { leadId, statut: "prospect", raison: "deja_prospect" };
}
