// Mettre un projet en pause, et le reprendre (spec 2026-12-27). Avant, « en pause » n'était qu'un mot :
// Naya y créait encore des tâches et ses campagnes envoyaient toujours. La liste de ce que la pause a
// rangé et arrêté est gardée sur le projet : reprendre rend exactement cela. Aucune campagne ne repart
// sans que la personne le demande : de vrais messages partiraient.
import { ecart, jourPlus } from "@shared/strategie/jours";
import type { JourISO } from "@shared/strategie/types";
import { aujourdhuiParis } from "../repack-from";
import { depsPause } from "./pause-deps";

export type Refus = { ok: false; status: number; message: string };
export interface PauseProjet { depuis: string; taches: number[]; campagnes: number[] }
export interface TacheDePause { id: number; source: string | null; scheduledDate: string | null }

export interface DepsPause {
  projet: (userId: string, projectId: number) => Promise<{ id: number; projectStatus: string | null; pause: PauseProjet | null } | undefined>;
  /** Tâches du projet ni cochées ni archivées. */
  tachesOuvertes: (userId: string, projectId: number) => Promise<TacheDePause[]>;
  /** Parmi ces ids, celles encore archivées et jamais cochées. */
  archivees: (userId: string, ids: number[]) => Promise<TacheDePause[]>;
  ecrireTache: (id: number, patch: Record<string, unknown>) => Promise<unknown>;
  campagnes: (userId: string, projectId: number) => Promise<{ id: number; name: string; status: string }[]>;
  changerCampagne: (userId: string, id: number, statut: "paused" | "active") => Promise<unknown>;
  /** Posts qui partiront seuls malgré la pause. */
  postsProgrammes: (userId: string, projectId: number, maintenant: Date) => Promise<number>;
  ecrire: (userId: string, projectId: number, patch: { projectStatus: string; pause: PauseProjet | null }) => Promise<unknown>;
  joursTravailles: (userId: string, depuis: JourISO) => Promise<(iso: JourISO) => boolean>;
  replacer: (userId: string, depuis: JourISO) => Promise<unknown>;
}

const INTROUVABLE: Refus = { ok: false, status: 404, message: "Projet introuvable." };

/**
 * Ce que la personne a écrit ou demandé reste, comme ce qu'un fait attend d'elle (quelqu'un lui a
 * répondu, un envoi a échoué) : la pause range le travail que Naya avait prévu, pas les gens.
 */
const RESTENT = new Set([
  "manual", "manuel", "note", "capture", "companion", "claude", "conversation", "notion_import", "import", "vie_perso",
  "reponse_prospect", "proposition_prospect", "fil_mail", "accueil_client", "accueil_urgence", "publication_echec", "reconnexion_compte", "premier_commentaire",
]);
export const rangeeParLaPause = (t: { source: string | null }) => !RESTENT.has(t.source ?? "manual");

const union = (a: number[], b: number[]) => [...new Set([...a, ...b])];

export async function apercuPause(
  userId: string, projectId: number, deps: DepsPause = depsPause, maintenant = new Date(),
): Promise<{ ok: true; taches: number; campagnes: { id: number; nom: string }[]; posts: number } | Refus> {
  if (!(await deps.projet(userId, projectId))) return INTROUVABLE;
  const [taches, campagnes, posts] = await Promise.all([
    deps.tachesOuvertes(userId, projectId), deps.campagnes(userId, projectId), deps.postsProgrammes(userId, projectId, maintenant),
  ]);
  return {
    ok: true, taches: taches.filter(rangeeParLaPause).length, posts,
    campagnes: campagnes.filter((c) => c.status === "active").map((c) => ({ id: c.id, nom: c.name })),
  };
}

/** Rejouable : un second appel arrête ce qui avait refusé, sans oublier ce que le premier a rangé. */
export async function mettreEnPause(
  userId: string, projectId: number, maintenant: Date, deps: DepsPause = depsPause,
): Promise<{ ok: true; taches: number; campagnes: number; echecs: string[] } | Refus> {
  const projet = await deps.projet(userId, projectId);
  if (!projet) return INTROUVABLE;
  const taches = (await deps.tachesOuvertes(userId, projectId)).filter(rangeeParLaPause);
  const campagnes = (await deps.campagnes(userId, projectId)).filter((c) => c.status === "active");
  const deja = projet.projectStatus === "paused" ? projet.pause : null;
  const depuis = deja?.depuis ?? aujourdhuiParis(maintenant);
  const idsTaches = union(deja?.taches ?? [], taches.map((t) => t.id));
  // Écrit avant d'agir : un arrêt au milieu laisse une liste trop longue (sans effet), jamais une tâche rangée oubliée.
  await deps.ecrire(userId, projectId, { projectStatus: "paused", pause: { depuis, taches: idsTaches, campagnes: union(deja?.campagnes ?? [], campagnes.map((c) => c.id)) } });
  for (const t of taches) await deps.ecrireTache(t.id, { archivedAt: maintenant });
  const arretees: number[] = [], echecs: string[] = [];
  for (const c of campagnes) {
    try { await deps.changerCampagne(userId, c.id, "paused"); arretees.push(c.id); }
    catch (e: any) { console.error(`[pause] campagne ${c.id} :`, e?.message ?? e); echecs.push(c.name); }
  }
  if (echecs.length) await deps.ecrire(userId, projectId, { projectStatus: "paused", pause: { depuis, taches: idsTaches, campagnes: union(deja?.campagnes ?? [], arretees) } });
  return { ok: true, taches: taches.length, campagnes: arretees.length, echecs };
}

/** Rend les tâches (un jour passé avance de la durée de la pause) et, si c'est demandé, relance les campagnes. */
export async function reprendreProjet(
  userId: string, projectId: number, o: { campagnes: boolean }, maintenant: Date, deps: DepsPause = depsPause,
): Promise<{ ok: true; taches: number; campagnes: number; echecs: string[] } | Refus> {
  const projet = await deps.projet(userId, projectId);
  if (!projet) return INTROUVABLE;
  const pause = projet.pause;
  if (!pause) {
    if (projet.projectStatus !== "active") await deps.ecrire(userId, projectId, { projectStatus: "active", pause: null });
    return { ok: true, taches: 0, campagnes: 0, echecs: [] };
  }
  const aujourdhui = aujourdhuiParis(maintenant);
  const duree = Math.max(0, ecart(pause.depuis, aujourdhui));
  const ouvre = await deps.joursTravailles(userId, aujourdhui);
  const jourDeRetour = (j: JourISO) => {
    let r = jourPlus(j, duree);
    if (r < aujourdhui) r = aujourdhui; // déjà en retard avant la pause
    for (let i = 0; i < 14 && !ouvre(r); i++) r = jourPlus(r, 1);
    return r;
  };
  const taches = await deps.archivees(userId, pause.taches);
  for (const t of taches) {
    const passee = t.scheduledDate != null && t.scheduledDate < aujourdhui;
    await deps.ecrireTache(t.id, { archivedAt: null, ...(passee ? { scheduledDate: jourDeRetour(t.scheduledDate!), scheduledTime: null, scheduledEndTime: null } : {}) });
  }
  const echecs: string[] = [];
  let relancees = 0;
  if (o.campagnes) {
    for (const c of (await deps.campagnes(userId, projectId)).filter((x) => pause.campagnes.includes(x.id) && x.status === "paused")) {
      try { await deps.changerCampagne(userId, c.id, "active"); relancees++; }
      catch (e: any) { console.error(`[pause] campagne ${c.id} :`, e?.message ?? e); echecs.push(c.name); }
    }
  }
  await deps.ecrire(userId, projectId, { projectStatus: "active", pause: null });
  if (taches.length) await Promise.resolve(deps.replacer(userId, aujourdhui)).catch((e: any) => console.error("[pause] rangement au retour :", e?.message ?? e));
  return { ok: true, taches: taches.length, campagnes: relancees, echecs };
}

/** Le statut changé par l'ancien écran, le bilan guidé ou Claude : même pause, même reprise (campagnes jamais relancées). */
export async function changerStatut(
  userId: string, projectId: number, statut: string, maintenant: Date, deps: DepsPause = depsPause,
): Promise<{ ok: true; taches: number; campagnes: number; echecs: string[] } | Refus> {
  const projet = await deps.projet(userId, projectId);
  if (!projet) return INTROUVABLE;
  if (statut === "paused") return mettreEnPause(userId, projectId, maintenant, deps);
  const r = projet.pause ? await reprendreProjet(userId, projectId, { campagnes: false }, maintenant, deps) : { ok: true as const, taches: 0, campagnes: 0, echecs: [] };
  if (!projet.pause || statut !== "active") await deps.ecrire(userId, projectId, { projectStatus: statut, pause: null });
  return r;
}
