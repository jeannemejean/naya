// Reprise unique de l'existant (spec 2026-12-06, objectif 2d) : Naya relit ce qu'elle a déjà
// gardé en mémoire (fils cap et founder), en tire les phrases qui parlent du contenu d'une marque,
// reformulées en règles, et les propose une seule fois, à cocher.
import { z } from "zod/v4";
import type { PropositionVue } from "@shared/agent";
import { normaliserTexte, type Sens } from "./pur";
import type { ArgsReprise } from "./outils";

export const MAX_SOUVENIRS = 80;
export const MAX_REGLES_REPRISE = 10;

export const SCHEMA_REPRISE = z.object({
  regles: z.array(z.object({ projetId: z.number().int().nullable(), texte: z.string(), sens: z.enum(["suivre", "eviter"]) })),
});

export interface DepsReprise {
  dejaProposee(userId: string): Promise<boolean>;
  /** Marque la tentative AVANT l'appel au modèle : même sans résultat, la reprise n'a lieu qu'une fois. */
  marquerTentee(userId: string): Promise<void>;
  souvenirs(userId: string): Promise<string[]>;
  projets(userId: string): Promise<{ id: number; nom: string }[]>;
  generer(system: string, prompt: string, userId: string): Promise<z.infer<typeof SCHEMA_REPRISE> | null>;
  proposer(userId: string, args: ArgsReprise): Promise<PropositionVue | { erreur: string }>;
}

// Une reprise à la fois par utilisatrice (deux onglets, un changement de marque) : un seul processus sert Naya.
const enCours = new Map<string, Promise<boolean>>();

export function proposerRepriseSiPremiere(userId: string, deps?: DepsReprise): Promise<boolean> {
  const deja = enCours.get(userId);
  if (deja) return deja;
  const p = reprise(userId, deps).finally(() => enCours.delete(userId));
  enCours.set(userId, p);
  return p;
}

async function reprise(userId: string, deps?: DepsReprise): Promise<boolean> {
  const d = deps ?? (await import("./reprise-deps")).depsReprise;
  if (await d.dejaProposee(userId)) return false;
  const souvenirs = (await d.souvenirs(userId)).slice(0, MAX_SOUVENIRS);
  if (souvenirs.length === 0) return false;
  await d.marquerTentee(userId);
  const projets = await d.projets(userId);
  const system = [
    "Tu es Naya. Voici des phrases que tu as gardées en mémoire sur l'utilisatrice et ses marques.",
    "Garde seulement celles qui disent une préférence durable sur le CONTENU d'une marque (ton, sujets, formats, plateformes, rythme de publication, ce qui sort déjà ailleurs).",
    "Écarte tout le reste, même si ça parle de contenu en passant : son énergie, ses jours et heures de travail, quand elle écrit ou tourne, les tâches faites ou archivées, la prospection, les faits ponctuels.",
    "Une règle dit ce que le contenu publié doit être ou éviter (ce qu'un rédacteur appliquerait en écrivant ou en planifiant un post).",
    "Reformule chacune en règle courte (une phrase, 120 caractères au plus), à la manière d'une consigne, sans doublon. Garde seulement les plus utiles.",
    `projetId : l'identifiant de la marque concernée parmi la liste, ou null si elle vaut pour toutes ses marques. ${MAX_REGLES_REPRISE} règles au plus.`,
    "Marques :",
    ...projets.map((p) => `- ${p.id} : ${p.nom}`),
  ].join("\n");
  const prompt = ["Les phrases :", ...souvenirs.map((s) => `- ${normaliserTexte(s)}`)].join("\n");
  const sortie = await d.generer(system, prompt, userId);
  const connus = new Set(projets.map((p) => p.id));
  const regles = (sortie?.regles ?? [])
    .map((r) => ({ projetId: r.projetId ?? null, texte: normaliserTexte(r.texte), sens: r.sens as Sens }))
    .filter((r) => r.texte && (r.projetId == null || connus.has(r.projetId)))
    .slice(0, MAX_REGLES_REPRISE);
  if (regles.length === 0) return false;
  const p = await d.proposer(userId, { regles });
  return !("erreur" in p);
}
