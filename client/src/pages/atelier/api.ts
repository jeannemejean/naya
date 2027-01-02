// Atelier de contenu — types et appels au serveur (server/routes-atelier.ts).
import type { EtatPost, GenreAtelier, Manque } from "@shared/atelier";
import type { GenreMedia } from "@shared/programmation";
import type { OptionsPost } from "@shared/options-post";
import type { PropositionVue } from "@shared/agent";
import type { CarteMetricool, ComptesMarque, ChoixMc, MorceauMc, OptionCompte } from "@shared/envoi-metricool";
import type { OptionsReseau } from "@shared/options-reseau";

/** Options de publication modifiables depuis l'éditeur. */
export type OptionsPostPatch = Partial<OptionsPost>;

export interface MediaAtelier { id: number; url: string; mimeType: string | null; genre: GenreMedia }

export interface PostAtelier {
  id: number;
  title: string;
  body: string;
  consigne: string | null;
  platform: string;
  postFormat: string | null;
  genre: GenreAtelier;
  scheduledFor: string;
  projectId: number | null;
  projet: string | null;
  /** Cerveau : en quoi le post sert l'objectif (petit point de la carte). */
  raison?: string | null;
  /** Chantier D : le script tourné, collé par l'utilisatrice (vidéos). */
  script?: string | null;
  campaignId: number | null;
  tendanceProjetId: number | null;
  etat: EtatPost;
  /** Publié par le réseau, et non à la main : « Déjà publié » n'a pas d'objet. */
  publieParReseau?: boolean;
  programme: boolean;
  erreurPublication: string | null;
  premierCommentaire: string | null;
  couvertureOffsetMs: number | null;
  /** L'image de couverture importée (elle passe avant l'instant). */
  couvertureUrl: string | null;
  texteAlternatif: string | null;
  collaborateurs: string[] | null;
  reelDansLeFil: boolean | null;
  nomAudio: string | null;
  linkedinDocument: boolean | null;
  /** Les options du réseau (spec Metricool § 8) : titre, sondage, tableau Pinterest… */
  optionsReseau: OptionsReseau | null;
  /** « À finir sur le téléphone » (lot 10) : jamais publié par Naya, une tâche « Publier » le porte. */
  finirSurTelephone: boolean;
  medias: MediaAtelier[];
  manques: Manque[];
  compteConnecte: boolean;
  /** Naya t'écoute : les règles (encore actives) que la rédaction a appliquées, au plus 2. */
  reglesAppliquees?: { id: number; texte: string }[];
  /** Atelier v2 : la source d'une déclinaison, l'essai, les tâches vidéo (null hors interrupteur). */
  sourceId?: number | null;
  essaiId?: number | null;
  /** Suivi des salons : le salon dont parle le post, et celui dont il attend encore les notes. */
  salonId?: number | null;
  attendNotes?: { id: number; nom: string } | null;
  tourner?: { id: number; completed: boolean } | null;
  monter?: { id: number; completed: boolean } | null;
  /** Écrit hors de Naya (Metricool) : lecture seule, jamais publié par Naya. */
  externe?: boolean;
  /** Post externe dont Naya doute : les posts Naya qu'il remplace peut-être. */
  aConfirmer?: Array<{ id: number; titre: string; jour: string }>;
  /** Envoi à Metricool : null hors d'un projet relié à une marque (le chemin habituel). */
  metricool?: CarteMetricool | null;
}

/** Atelier v2 : le contexte de la semaine (budget par projet, publiés du mois, projets du filtre). */
export interface ContexteV2 {
  budgets: { projectId: number; sources: number; plafond: number }[];
  publiesParProjet: { projectId: number | null; n: number }[];
  projets: { id: number; nom: string; budget: { habituel: number; max: number } | null }[];
}

export interface DonneesAtelier {
  semaine: string;
  posts: PostAtelier[];
  taches: Array<{ id: number; title: string; taskType: string; completed: boolean; scheduledDate: string | null; estimatedDuration: number | null }>;
  v2?: ContexteV2;
  /** Reels d'essai de news, par jour (YYYY-MM-DD) : jamais des posts, une ligne discrète. */
  essaisParJour?: Record<string, number>;
  essaisParProjet?: Record<number, Record<string, number>>;
}

export interface PostSansDate { id: number; titre: string; platform: string; postFormat: string | null; projectId: number | null; projet: string | null }
export const CLE_SANS_DATE = ["/api/atelier/sans-date"];
export const cleAtelier = (semaine: string) => [`/api/atelier/${semaine}`];
/** Toutes les semaines en cache : la semaine fait partie de l'adresse, « /api/atelier » seul n'en vise aucune. */
export const estCleAtelier = (cle: readonly unknown[]) => String(cle[0]).startsWith("/api/atelier/");

export type ResultatValider =
  | { statut: "programme" | "a_publier_soi_meme" }
  | { statut: "manques"; manques: Array<Manque | "trop_de_visuels"> }
  /** Projet relié à une marque Metricool : valider, c'est envoyer. */
  | { statut: "metricool"; envoi: "programme" | "brouillon" | "attente_client" | "incomplet" | "echec"; message?: string }
  | { statut: "refus_metricool"; message: string };

async function envoyer(method: string, url: string, body?: unknown): Promise<{ status: number; data: any }> {
  const res = await fetch(url, {
    method, credentials: "include",
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

const echec = (status: number, data: any) => new Error(data?.message || `http_${status}`);

export async function rediger(id: number): Promise<void> {
  const { status, data } = await envoyer("POST", `/api/atelier/posts/${id}/rediger`);
  if (status >= 400) throw echec(status, data);
}

export async function refaire(id: number, consigne: string): Promise<string> {
  const { status, data } = await envoyer("POST", `/api/atelier/posts/${id}/refaire`, { consigne });
  if (status >= 400) throw echec(status, data);
  return data.body as string;
}

export async function enregistrer(id: number, patch: { body?: string; scheduledFor?: string; postFormat?: string; premierCommentaire?: string | null; couvertureOffsetMs?: number | null; couvertureUrl?: string | null; finirSurTelephone?: boolean; optionsReseau?: OptionsReseau | null } & OptionsPostPatch): Promise<void> {
  const { status, data } = await envoyer("PATCH", `/api/atelier/posts/${id}`, patch);
  if (status >= 400) throw echec(status, data);
}

export async function valider(id: number, patch: { body?: string; title?: string; scheduledFor?: string } = {}): Promise<ResultatValider> {
  const { status, data } = await envoyer("POST", `/api/atelier/posts/${id}/valider`, patch);
  if (status === 422) return data as ResultatValider;
  if (status >= 400) throw echec(status, data);
  return data as ResultatValider;
}

/** Le message, quand le retrait de Metricool n'a pas pu se faire (le post est quand même dévalidé). */
export async function devalider(id: number): Promise<string | null> {
  const { status, data } = await envoyer("DELETE", `/api/atelier/posts/${id}/valider`);
  if (status >= 400) throw echec(status, data);
  return typeof data?.message === "string" ? data.message : null;
}

// ─── Envoi à Metricool ───────────────────────────────────────────────────────────

export interface MorceauTop { rang: number; audioId: string; titre: string; artiste: string; explicite: boolean }
export interface MusiqueDuJour { jour: string | null; morceaux: MorceauTop[]; proposition: MorceauMc | null; choisi?: MorceauMc | null }

export async function lireMusique(id: number): Promise<MusiqueDuJour> {
  const { status, data } = await envoyer("GET", `/api/atelier/posts/${id}/musique`);
  if (status >= 400) throw echec(status, data);
  return data as MusiqueDuJour;
}

export async function choisirMetricool(id: number, choix: ChoixMc): Promise<CarteMetricool | null> {
  const { status, data } = await envoyer("PUT", `/api/atelier/posts/${id}/metricool`, choix);
  if (status >= 400) throw echec(status, data);
  return data.metricool ?? null;
}

/** Le type du compte de la marque (spec § 8) et les options qu'il n'a pas. */
export async function lireCompte(id: number): Promise<{ compte: ComptesMarque | null; retirees: OptionCompte[] }> {
  const { status, data } = await envoyer("GET", `/api/atelier/posts/${id}/metricool/compte`);
  if (status >= 400) throw echec(status, data);
  return data;
}

/** `raison` : rien n'est parti, et pourquoi. `ancienneVersion` : déjà publié, mais sans la dernière correction. */
export interface ResultatRenvoi { envoi: string; message?: string; raison?: string; le?: string; ancienneVersion?: boolean }

export async function renvoyerMetricool(id: number): Promise<ResultatRenvoi> {
  const { status, data } = await envoyer("POST", `/api/atelier/posts/${id}/metricool/renvoyer`);
  if (status >= 400) throw echec(status, data);
  return data;
}

/**
 * « Déjà publié » (« Faite et publiée » pour une story). Décoché : à publier de nouveau.
 * Refusé, l'erreur porte `detail` : la phrase à montrer (Metricool n'a pas pu le retirer).
 */
export async function marquerPublie(id: number, publiee: boolean): Promise<"publiee" | "a_publier" | "publiee_par_metricool"> {
  const { status, data } = await envoyer("POST", `/api/atelier/posts/${id}/publiee`, { publiee });
  if (status >= 400) throw Object.assign(echec(status, data), { detail: typeof data?.detail === "string" ? data.detail : null });
  return data?.statut;
}

/** Rend le numéro du visuel dans la médiathèque. */
export async function joindreVisuel(id: number, fichier: { url: string; name: string; type: string; size: number }): Promise<number> {
  const { status, data } = await envoyer("POST", `/api/atelier/posts/${id}/visuels`, {
    url: fichier.url, fileName: fichier.name, mimeType: fichier.type, size: fichier.size,
  });
  if (status >= 400) throw echec(status, data);
  return data.mediaId;
}

export async function retirerVisuel(id: number, mediaId: number): Promise<void> {
  const { status, data } = await envoyer("DELETE", `/api/atelier/posts/${id}/visuels/${mediaId}`);
  if (status >= 400) throw echec(status, data);
}

export type MotifNote = "deja_programme" | "plus_actuel";

/** Naya t'écoute : la règle que Naya propose de retenir après la note (« Je retiens ça pour la suite ? »). */
type AvecRegle = { propositionRegle?: PropositionVue };
export type ResultatNote =
  | ({ statut: "reecrit"; body: string } & AvecRegle)
  | ({ statut: "remplace"; remplacement: { id: number; title: string } } & AvecRegle)
  | ({ statut: "supprime"; remplacementEchoue: boolean } & AvecRegle);

/** Une note à Naya : elle réécrit le post, le remplace par un autre ou le supprime. */
export async function noterPost(id: number, note: { motif: MotifNote | null; note: string }): Promise<ResultatNote> {
  const { status, data } = await envoyer("POST", `/api/atelier/posts/${id}/note`, note);
  if (status >= 400) throw echec(status, data);
  return data as ResultatNote;
}

export async function supprimerPost(id: number): Promise<void> {
  const { status, data } = await envoyer("DELETE", `/api/atelier/posts/${id}`);
  if (status >= 400) throw echec(status, data);
}

/** « Remplace un de mes posts ? » : le post Naya remplacé par ce post externe, ou null (aucun). */
export async function choisirRemplacement(idExterne: number, contentId: number | null): Promise<void> {
  const { status, data } = await envoyer("POST", `/api/atelier/externe/${idExterne}/remplace`, { contentId });
  if (status >= 400) throw echec(status, data);
}
