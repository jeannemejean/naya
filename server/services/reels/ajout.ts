// Ajouter des Reels à l'atelier d'un projet, depuis le connecteur (Claude, ChatGPT) ou l'agent de
// Naya. Pur : vérifier la demande, trouver le projet, écrire la ligne `content` de la carte.
// Une carte ainsi créée est une idée : jamais programmée ni publiée avant « Valider » dans l'atelier.
import { parisWallClockToInstant } from "../../utils/timezone";

export const REELS_MAX = 10;
export const TITRE_MAX = 200;
export const SCRIPT_MAX = 20000;

export interface ReelAAjouter { titre: string; jour: string; script: string | null }

const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const jourValide = (j: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(j) && new Date(`${j}T12:00:00Z`).toISOString().slice(0, 10) === j;

/** Tout ou rien : un seul Reel qui ne va pas, et aucun n'est ajouté. `aujourdhui` : AAAA-MM-JJ. */
export function verifierReels(reels: unknown, aujourdhui: string): { reels: ReelAAjouter[] } | { erreur: string } {
  if (!Array.isArray(reels) || reels.length === 0) return { erreur: "Aucun Reel à ajouter." };
  if (reels.length > REELS_MAX) return { erreur: `${REELS_MAX} Reels au plus par demande.` };
  const ok: ReelAAjouter[] = [];
  for (const [i, r] of reels.entries()) {
    const n = `Reel ${i + 1}`;
    const titre = texte(r?.titre);
    if (!titre) return { erreur: `${n} : le titre est vide.` };
    if (titre.length > TITRE_MAX) return { erreur: `${n} : le titre dépasse ${TITRE_MAX} caractères.` };
    const jour = texte(r?.jour);
    if (!jourValide(jour)) return { erreur: `${n} : le jour doit être au format AAAA-MM-JJ.` };
    if (jour < aujourdhui) return { erreur: `${n} : le ${jour} est passé.` };
    const script = texte(r?.script);
    if (script.length > SCRIPT_MAX) return { erreur: `${n} : le script dépasse ${SCRIPT_MAX} caractères.` };
    ok.push({ titre, jour, script: script || null });
  }
  return { reels: ok };
}

const simple = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Le projet nommé : le nom exact d'abord, sinon le seul qui le contient. `quoi` : ce qu'on y ajoute. */
export function trouverProjet<P extends { id: number; nom: string }>(projets: P[], nom: unknown, quoi = "les Reels"): { projet: P } | { erreur: string } {
  const liste = projets.map((p) => p.nom).join(", ");
  const q = simple(texte(nom));
  if (!q) return { erreur: `Dis dans quel projet ajouter ${quoi}. Ses projets : ${liste}.` };
  const exact = projets.find((p) => simple(p.nom) === q);
  if (exact) return { projet: exact };
  const proches = projets.filter((p) => simple(p.nom).includes(q) || q.includes(simple(p.nom)));
  if (proches.length === 1) return { projet: proches[0] };
  if (proches.length > 1) return { erreur: `« ${texte(nom)} » correspond à plusieurs projets : ${proches.map((p) => p.nom).join(", ")}. Lequel ?` };
  return { erreur: `Projet « ${texte(nom)} » introuvable. Ses projets : ${liste}.` };
}

/**
 * La ligne `content` d'une carte Reel, celle que le connecteur crée depuis le 9 déc. : vidéo
 * Instagram au jour donné, 10 h (Paris), légende à écrire. `autoPost: false` explicite (la colonne
 * vaut « oui » par défaut) : seul « Valider » dans l'atelier programme un post.
 */
export function ligneCarteReel(userId: string, projectId: number, r: ReelAAjouter, origine: "connecteur" | "agent") {
  return {
    userId, projectId, origine, title: r.titre, body: "", script: r.script,
    platform: "instagram", postFormat: "reel", contentType: "post", pillar: "reel", goal: "visibility",
    contentStatus: "idea", autoPost: false, scheduledFor: parisWallClockToInstant(r.jour, "10:00"),
  };
}
