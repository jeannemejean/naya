// Posts programmés hors de Naya, vus depuis l'atelier : les candidats d'un post externe « à
// confirmer » (même règle que le tour, recalculée sur les posts Naya vivants), le choix de Jeanne
// (« Remplace un de mes posts ? ») et les Reels d'essai de la semaine, jour par jour.
// Toutes les E/S passent par DepsAtelierExterne (câblage réel : deps.ts).
import { estExterne } from "@shared/posts-externes";
import { appliquer, candidats, jourSemaine, titreDuPost, type DepsRemplacement, type PostNaya } from "./rapprochement";

const ECART_MS = 48 * 3600 * 1000;

/** Ligne `content` d'un post externe, telle que l'atelier la lit. */
export interface LigneExterneAtelier {
  id: number; projectId: number | null; origine: string | null; metricoolRef: string | null;
  scheduledFor: string | null; texte: string; rapprochement: string | null;
}
export type CandidatAConfirmer = { id: number; titre: string; jour: string };

export interface DepsAtelierExterne {
  postsNaya(userId: string, projectId: number, debut: Date, fin: Date): Promise<PostNaya[]>;
  /** La ligne Metricool de l'utilisatrice, ou null (autre compte, post de Naya, inconnue). */
  ligne(userId: string, id: number): Promise<LigneExterneAtelier | null>;
  /** Réservation atomique « a_confirmer » → « en_choix » : la ligne réservée, ou null (déjà traitée). */
  reclamerChoix(userId: string, id: number): Promise<LigneExterneAtelier | null>;
  /** « a_confirmer » → « aucun », atomique : faux si la ligne n'était plus à confirmer. */
  aucun(userId: string, id: number): Promise<boolean>;
  remplacement(userId: string): DepsRemplacement;
  apprendre(userId: string, projetId: number, naya: { texte: string }, jeanne: { texte: string; ref: string }): Promise<unknown>;
  essais(userId: string, premier: string, dernier: string, projectId?: number): Promise<Array<{ jour: string; nombre: number; projectId?: number }>>;
}

const reseauDe = (ref: string) => ref.slice(ref.lastIndexOf(":") + 1);
const iso = (d: Date | string) => (d instanceof Date ? d.toISOString() : d);

type Externe = { id: number; projectId: number; metricoolRef: string; scheduledFor: string };

/** La ligne peut-elle encore recevoir le choix de Jeanne ? (externe, à confirmer, datée, reliée à un projet) */
function aConfirmer(l: { origine?: string | null; rapprochement?: string | null; projectId?: number | null; metricoolRef?: string | null; scheduledFor?: Date | string | null; id: number }): Externe | null {
  if (!estExterne(l) || l.rapprochement !== "a_confirmer") return null;
  if (l.projectId == null || !l.metricoolRef || !l.scheduledFor) return null;
  return { id: l.id, projectId: l.projectId, metricoolRef: l.metricoolRef, scheduledFor: iso(l.scheduledFor) };
}

const candidatsDe = (e: Externe, posts: PostNaya[]) =>
  candidats({ projectId: e.projectId, reseau: reseauDe(e.metricoolRef), prevuLe: e.scheduledFor, typeLinkedin: null }, posts);

/** Pour chaque post externe « à confirmer » de la liste : ses candidats, recalculés (un post Naya supprimé depuis n'y est plus). */
export async function aConfirmerDeLaSemaine(
  deps: DepsAtelierExterne, userId: string,
  posts: Array<{ id: number; origine?: string | null; rapprochement?: string | null; projectId?: number | null; metricoolRef?: string | null; scheduledFor?: Date | string | null }>,
): Promise<Map<number, CandidatAConfirmer[]>> {
  const externes = posts.map(aConfirmer).filter((e): e is Externe => e != null);
  const sortie = new Map<number, CandidatAConfirmer[]>();
  const parProjet = new Map<number, Externe[]>();
  for (const e of externes) parProjet.set(e.projectId, [...(parProjet.get(e.projectId) ?? []), e]);
  await Promise.all(Array.from(parProjet, async ([projectId, liste]) => {
    const instants = liste.map((e) => new Date(e.scheduledFor).getTime());
    const nayas = await deps.postsNaya(userId, projectId, new Date(Math.min(...instants) - ECART_MS), new Date(Math.max(...instants) + ECART_MS));
    for (const e of liste) {
      sortie.set(e.id, candidatsDe(e, nayas).map((c) => ({ id: c.id, titre: titreDuPost(c.texte), jour: jourSemaine(c.scheduledFor) })));
    }
  }));
  return sortie;
}

export interface EssaisSemaine { parJour: Record<string, number>; parProjet: Record<number, Record<string, number>> }

/** Reels d'essai de la semaine (lundi donné), par jour, en tout et par projet : seuls les jours qui en ont. */
export async function essaisDeLaSemaine(deps: DepsAtelierExterne, userId: string, lundi: string, dimanche: string): Promise<EssaisSemaine> {
  const sortie: EssaisSemaine = { parJour: {}, parProjet: {} };
  const ajouter = (jours: Record<string, number>, jour: string, n: number) => { jours[jour] = (jours[jour] ?? 0) + n; };
  for (const { jour, nombre, projectId } of await deps.essais(userId, lundi, dimanche)) {
    if (nombre <= 0) continue;
    ajouter(sortie.parJour, jour, nombre);
    if (projectId != null) ajouter((sortie.parProjet[projectId] ??= {}), jour, nombre);
  }
  return sortie;
}

export type ResultatChoix = { statut: "introuvable" } | { statut: "deja" } | { statut: "invalide" } | { statut: "refuse" } | { statut: "aucun" } | { statut: "fait" };

/**
 * Le choix de Jeanne sur une carte « Remplace un de mes posts ? ». `null` : aucun (« a_confirmer »
 * → « aucun », atomique). Un id : la ligne est d'abord réservée atomiquement (« en_choix ») —
 * deux choix simultanés ou un tour en cours ne mettent jamais deux posts Naya à la corbeille —,
 * puis les candidats sont recalculés ; hors candidats, la ligne redevient « à confirmer ». Puis le
 * même geste que le remplacement clair du tour, et une règle proposée, au mieux.
 */
export async function choisirRemplacement(deps: DepsAtelierExterne, userId: string, id: number, contentId: number | null): Promise<ResultatChoix> {
  const ligne = await deps.ligne(userId, id);
  if (!ligne || !estExterne(ligne)) return { statut: "introuvable" };
  if (contentId === null) return (await deps.aucun(userId, id)) ? { statut: "aucun" } : { statut: "deja" };

  const reservee = await deps.reclamerChoix(userId, id);
  if (!reservee) return { statut: "deja" };
  const remplacement = deps.remplacement(userId);
  const rendre = () => remplacement.poser(id, { rapprochement: "a_confirmer" })
    .catch((e) => console.warn("[metricool/atelier] ligne non remise à confirmer :", (e as Error)?.message));
  const externe = aConfirmer({ ...reservee, rapprochement: "a_confirmer" });
  if (!externe) { await rendre(); return { statut: "invalide" }; }
  let naya: PostNaya | undefined;
  try {
    const instant = new Date(externe.scheduledFor).getTime();
    const nayas = await deps.postsNaya(userId, externe.projectId, new Date(instant - ECART_MS), new Date(instant + ECART_MS));
    naya = candidatsDe(externe, nayas).find((c) => c.id === contentId);
  } catch (e) {
    await rendre();
    throw e;
  }
  if (!naya) { await rendre(); return { statut: "invalide" }; }
  const choisi = naya;
  const fait = await appliquer(userId, { id, jourLibelle: jourSemaine(externe.scheduledFor) }, choisi, remplacement, { dejaReclame: true });
  if (!fait) return { statut: "refuse" };
  // L'apprentissage (un appel IA) ne retient pas la réponse et ne la fait jamais échouer.
  void Promise.resolve()
    .then(() => deps.apprendre(userId, externe.projectId, { texte: choisi.texte }, { texte: reservee.texte, ref: externe.metricoolRef }))
    .catch((e) => console.warn("[metricool/atelier] règle non proposée :", (e as Error)?.message));
  return { statut: "fait" };
}
