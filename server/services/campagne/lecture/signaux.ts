/**
 * Lot 2 des campagnes (spec 2026-12-09) : ce que chaque post publié a reçu. PUR.
 * Arbre de KPI : les conversations et la cible d'abord ; enregistrements et partages rapportés
 * aux vues pour comprendre ; jamais les vues seules.
 */
import type { StatPostMc } from "../../metricool/client";

export type PostPublie = {
  id: number; titre: string; format: string; pilier: string | null; forme: string | null; plateforme: string;
  campagneId: number | null; publieLe: string; texte: string; platformPostId: string | null;
  /** Jour prévu : un post publié à la main a pour `publieLe` le moment où la tâche a été cochée. */
  prevuLe?: string | null;
};
export type MessageRecu = { type: string; prospect: boolean; categorie: string | null; statut?: string | null; auteurId?: string | null; auteurHandle?: string | null };
export type PersonneVue = { statut: string; raison?: string | null };
export type Signaux = {
  commentaires: number; conversations: number; prospects: number; cible: number; reactionsLinkedin: number;
  vues: number | null; enregistrements: number | null; partages: number | null; taux: number | null;
};

const jourParis = (iso: string | null | undefined): string | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? null : new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(t));
};
/** En dessous, un début de texte (emoji, « Oui ») rapprocherait n'importe quel post du même jour. */
export const PREFIXE_MIN = 15;
const debutTexte = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 40);

/** Même jour à Paris et même début de texte (40 caractères normalisés). */
export function apparierParJourEtTexte<T extends { texte: string; publieLe: string | null }>(post: PostPublie, lignes: T[]): T | null {
  const debut = debutTexte(post.texte);
  if (debut.length < PREFIXE_MIN) return null;
  const jours = new Set([jourParis(post.publieLe), jourParis(post.prevuLe)].filter((j): j is string => j != null));
  return lignes.find((l) => { const j = jourParis(l.publieLe); return j != null && jours.has(j) && debutTexte(l.texte).startsWith(debut); }) ?? null;
}

/** La ligne de chiffres Metricool d'un post Instagram ou TikTok : par identifiant, sinon par jour et texte. */
export function apparierStat(post: PostPublie, stats: StatPostMc[]): StatPostMc | null {
  const reseau = post.plateforme.toLowerCase();
  if (reseau !== "instagram" && reseau !== "tiktok") return null;
  const memeReseau = stats.filter((s) => s.reseau === reseau);
  if (post.platformPostId) {
    const parId = memeReseau.find((s) => s.url && s.url.includes(post.platformPostId!));
    if (parId) return parId;
  }
  return apparierParJourEtTexte(post, memeReseau);
}

const CIBLE = new Set(["retenu", "en_attente", "expire", "prospect"]);
/** Écartées seulement parce qu'elles étaient déjà connues : ce sont de vraies personnes de la cible. */
const CIBLE_CONNUE = new Set(["deja_prospect", "analyse_complete"]);
const estCible = (p: PersonneVue) => CIBLE.has(p.statut) || (p.statut === "hors_cible" && CIBLE_CONNUE.has(p.raison ?? ""));

/** Sans les messages du compte lui-même (le premier commentaire posé par Naya, ses réponses). */
export function sansPropres<M extends MessageRecu>(messages: M[], propres: { ids: Set<string>; handles: Set<string> }): M[] {
  const h = (v: string | null | undefined) => (v ?? "").replace(/^@/, "").trim().toLowerCase();
  return messages.filter((m) => !(m.auteurId && propres.ids.has(m.auteurId)) && !propres.handles.has(h(m.auteurHandle)));
}

export function signauxDuPost(e: { stat: StatPostMc | null; messages: MessageRecu[]; personnes: PersonneVue[] }): Signaux {
  const utiles = e.messages.filter((m) => m.categorie !== "spam" && m.statut !== "masque");
  const commentaires = utiles.filter((m) => m.type === "commentaire").length;
  const conversations = utiles.filter((m) => m.type === "message_prive" || m.categorie === "a_toi").length;
  const vues = e.stat?.vues ?? null;
  const enr = e.stat?.enregistrements ?? null;
  const par = e.stat?.partages ?? null;
  const taux = vues && (enr != null || par != null) ? ((enr ?? 0) + (par ?? 0)) / vues : null;
  return {
    commentaires, conversations, prospects: utiles.filter((m) => m.prospect).length,
    cible: e.personnes.filter(estCible).length, reactionsLinkedin: e.personnes.length,
    vues, enregistrements: enr, partages: par, taux,
  };
}

/** Un post compte comme mesuré s'il a un chiffre, un message ou une réaction lue. */
export function mesure(s: Signaux): boolean {
  // Les vues seules ne mesurent rien (spec : jamais les vues seules).
  return s.enregistrements != null || s.partages != null || s.commentaires > 0 || s.conversations > 0 || s.reactionsLinkedin > 0;
}

export const RECUL_MIN = 2;
export function assezDeRecul(postsMesures: number): boolean {
  return postsMesures >= RECUL_MIN;
}

/** Conversations et cible d'abord, puis le taux d'enregistrement/partage, puis les commentaires. Les vues ne départagent pas. */
export function trierParValeur<T extends { s: Signaux }>(lignes: T[]): T[] {
  const cle = (s: Signaux) => [s.prospects + s.cible, s.conversations, s.taux ?? -1, s.commentaires];
  return [...lignes].sort((a, b) => {
    const x = cle(a.s), y = cle(b.s);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
    return 0;
  });
}

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;
const dateCourte = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" }).format(new Date(iso));

/** Une ligne lisible par l'IA : conversations d'abord, puis le taux (avec ses chiffres), jamais les vues seules. */
export function ligneReception(p: PostPublie, s: Signaux): string {
  const tete = `« ${p.titre} » (${[p.format, p.plateforme, p.forme, dateCourte(p.publieLe)].filter(Boolean).join(", ")})`;
  const faits: string[] = [];
  if (s.conversations) faits.push(pluriel(s.conversations, "conversation", "conversations"));
  if (s.prospects) faits.push(pluriel(s.prospects, "prospect", "prospects"));
  if (s.cible) faits.push(pluriel(s.cible, "personne de la cible", "personnes de la cible"));
  if (s.taux != null) {
    const pct = (s.taux * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
    faits.push(`${pct} % enregistrés ou partagés (${s.enregistrements ?? 0} enr., ${s.partages ?? 0} part., ${s.vues} vues)`);
  }
  if (s.commentaires) faits.push(pluriel(s.commentaires, "commentaire", "commentaires"));
  // L'engagement ne note chaque personne qu'une fois (sa première réaction) : ce sont de nouvelles personnes.
  if (s.reactionsLinkedin && !s.cible) faits.push(pluriel(s.reactionsLinkedin, "nouvelle personne sur LinkedIn", "nouvelles personnes sur LinkedIn"));
  return `${tete} : ${faits.length ? faits.join(" ; ") : "aucun signal"}`;
}
