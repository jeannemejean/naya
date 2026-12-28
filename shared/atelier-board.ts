// Atelier v2 (spec 2026-12-06-atelier-board, objectif 3) : le board « Ta production par étape ».
// PUR. L'étape d'un post vient de ses vraies tâches « Tourner — … » / « Monter — … » : la tâche
// gagne sur l'état du texte (un reel validé mais pas tourné reste « à tourner »).
import type { EtatPost } from "./atelier";

export type ColonneBoard = "a_ecrire" | "a_tourner" | "au_montage" | "pret";
export const COLONNES_BOARD: ColonneBoard[] = ["a_ecrire", "a_tourner", "au_montage", "pret"];
export type TacheVideo = { id: number; completed: boolean } | null;

export interface PostBoard {
  id: number; titre: string; platform: string; postFormat: string | null; scheduledFor: string;
  projectId: number | null; etat: EtatPost; manques: string[]; sourceId: number | null; essaiId: number | null;
  /** Post d'un salon qui attend les notes prises sur place. */
  attendNotes?: { id: number; nom: string } | null;
  tourner: TacheVideo; monter: TacheVideo; regle: string | null; enRedaction?: boolean; projet?: string | null; raison?: string | null;
  /** Écrit hors de Naya (Metricool) : lecture seule, jamais publié ni ouvert dans l'éditeur. */
  externe?: boolean;
  /** Post externe dont Naya doute : les posts Naya qu'il remplace peut-être (« Remplace un de mes posts ? »). */
  aConfirmer?: Array<{ id: number; titre: string; jour: string }>;
  /** Publié par le réseau, et non à la main : rien à cocher. */
  publieParReseau?: boolean;
  /** « Déjà publié » refusé (Metricool n'a pas pu le retirer) : la raison, affichée sur la carte. */
  refusPubliee?: string | null;
}
export type PastilleBoard = "attend_notes" | "naya_redige" | "a_relire" | "pret_a_valider" | "texte_a_relire" | "texte_valide";
export interface CarteBoard { post: PostBoard; declinaisons: PostBoard[]; pastille: PastilleBoard | null }
export interface Board { colonnes: Record<ColonneBoard, CarteBoard[]>; publies: CarteBoard[] }
export interface ChiffresBoard { aTourner: number; aValider: number; aValiderAvant: string | null }

const ouverte = (t: TacheVideo) => t != null && !t.completed;

export function colonneDuPost(p: PostBoard): ColonneBoard | "publie" {
  if (p.etat === "publie") return "publie";
  if (ouverte(p.tourner)) return "a_tourner";
  if (ouverte(p.monter)) return "au_montage";
  if (p.etat === "valide") return "pret";
  return "a_ecrire";
}

const pretAValider = (p: PostBoard) => p.etat === "brouillon" && p.manques.length === 0;

function pastille(p: PostBoard, col: ColonneBoard | "publie"): PastilleBoard | null {
  if (col === "a_tourner" || col === "au_montage") return p.etat === "valide" ? "texte_valide" : "texte_a_relire";
  if (col !== "a_ecrire") return null;
  if (p.enRedaction) return "naya_redige";
  if (p.attendNotes && p.etat === "a_rediger") return "attend_notes";
  return pretAValider(p) ? "pret_a_valider" : "a_relire";
}

const jourParis = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));
const parDate = (a: PostBoard, b: PostBoard) => a.scheduledFor.localeCompare(b.scheduledFor);
const filtrer = (posts: PostBoard[], projet: number | "tout") => (projet === "tout" ? posts : posts.filter((p) => p.projectId === projet));

export function boardDeLaSemaine(posts: PostBoard[], projet: number | "tout"): Board {
  const vus = filtrer(posts, projet);
  // Une déclinaison suit sa source quand celle-ci est dans la semaine et pas encore publiée (une source
  // publiée est repliée avec les publiés : sa déclinaison à faire y serait introuvable) ; sinon carte à part.
  const ids = new Set(vus.filter((p) => p.etat !== "publie").map((p) => p.id));
  const estImbriquee = (p: PostBoard) => p.sourceId != null && p.sourceId !== p.id && ids.has(p.sourceId);
  const board: Board = { colonnes: { a_ecrire: [], a_tourner: [], au_montage: [], pret: [] }, publies: [] };
  for (const p of [...vus].sort(parDate)) {
    if (estImbriquee(p)) continue;
    const col = colonneDuPost(p);
    const carte: CarteBoard = {
      post: p, pastille: pastille(p, col),
      declinaisons: ids.has(p.id) ? vus.filter((d) => d.sourceId === p.id && d.id !== p.id).sort(parDate) : [],
    };
    if (col === "publie") board.publies.push(carte); else board.colonnes[col].push(carte);
  }
  return board;
}

/** Les ids dans l'ordre d'affichage (j/k) : colonnes de gauche à droite, déclinaisons après leur source. Sans les posts externes (ils ne s'ouvrent pas). */
export function ordreDuBoard(b: Board): number[] {
  return COLONNES_BOARD.flatMap((c) => b.colonnes[c].flatMap((carte) => [carte.post, ...carte.declinaisons]))
    .filter((p) => !p.externe).map((p) => p.id);
}

export function chiffresDuBoard(posts: PostBoard[], projet: number | "tout"): ChiffresBoard {
  const vus = filtrer(posts, projet);
  const aValider = vus.filter(pretAValider).sort(parDate);
  return {
    aTourner: vus.filter((p) => colonneDuPost(p) === "a_tourner").length,
    aValider: aValider.length,
    aValiderAvant: aValider[0] ? jourParis(aValider[0].scheduledFor) : null,
  };
}

// ── Glisser-déposer (demande de Jeanne, 14 déc. 2026) ───────────────────────────────────────
// La colonne découle de l'état réel du post : déposer une carte fait la VRAIE action qui l'y met.
export type ActionDepot = { type: "valider" } | { type: "devalider" } | { type: "cocher"; tacheId: number } | { type: "decocher"; tacheId: number };
export type RefusDepot = "meme_colonne" | "lecture_seule" | "pas_de_video" | "video_en_cours" | "pas_redige" | "manques";
export type Depot = { ok: true; actions: ActionDepot[] } | { ok: false; raison: RefusDepot };

export function depotVers(p: PostBoard, vers: ColonneBoard): Depot {
  if (p.externe || p.etat === "publie") return { ok: false, raison: "lecture_seule" };
  if (colonneDuPost(p) === vers) return { ok: false, raison: "meme_colonne" };
  const actions: ActionDepot[] = [];
  const fermer = (t: TacheVideo) => { if (ouverte(t)) actions.push({ type: "cocher", tacheId: t!.id }); };
  const rouvrir = (t: TacheVideo) => { if (t && t.completed) actions.push({ type: "decocher", tacheId: t.id }); };
  switch (vers) {
    case "a_tourner":
      if (!p.tourner) return { ok: false, raison: "pas_de_video" };
      rouvrir(p.tourner);
      break;
    case "au_montage":
      if (!p.monter) return { ok: false, raison: "pas_de_video" };
      fermer(p.tourner); rouvrir(p.monter);
      break;
    case "pret":
      if (p.etat !== "valide") {
        if (p.etat !== "brouillon" || p.enRedaction) return { ok: false, raison: "pas_redige" };
        if (p.manques.length > 0) return { ok: false, raison: "manques" };
        actions.push({ type: "valider" }); // d'abord : s'il échoue, aucune tâche n'a bougé
      }
      fermer(p.tourner); fermer(p.monter);
      break;
    case "a_ecrire":
      if (ouverte(p.tourner) || ouverte(p.monter)) return { ok: false, raison: "video_en_cours" };
      if (p.etat === "valide") actions.push({ type: "devalider" });
      break;
  }
  return { ok: true, actions };
}

/** Affichage optimiste : la carte (et ses déclinaisons) passe tout de suite dans la colonne visée. */
export function deplacerCarte(b: Board, postId: number, vers: ColonneBoard): Board {
  let carte: CarteBoard | undefined;
  const colonnes = { ...b.colonnes };
  for (const c of COLONNES_BOARD) {
    const i = colonnes[c].findIndex((x) => x.post.id === postId);
    if (i >= 0) { carte = colonnes[c][i]; colonnes[c] = colonnes[c].filter((_, j) => j !== i); }
  }
  if (!carte) return b;
  colonnes[vers] = [...colonnes[vers], { ...carte, pastille: null }].sort((x, y) => parDate(x.post, y.post));
  return { ...b, colonnes };
}
