/**
 * Bibliothèque de méthodes (spec 2026-12-02, §1) : comment des gens ont atteint un type
 * d'objectif. Une méthode est partagée par tous les utilisateurs ; l'adaptation à chacun
 * n'y est jamais enregistrée. Toute valeur cite ses sources, ou est marquée « non sourcé ».
 */
import { z } from "zod";
import { NATURES } from "@shared/profil-journee";

export const FAMILLES = ["premier_client", "lancer_newsletter", "audience", "lancer_produit"] as const;
export type Famille = typeof FAMILLES[number];

/** Ce qu'un levier peut exiger du point de départ (ex. un réseau existant). */
export const CONDITIONS = ["reseau", "preuves", "invitations_evenements"] as const;
export type Condition = typeof CONDITIONS[number];

/** Outils de Naya qui pilotent déjà un levier : il ne crée alors aucune tâche en double. */
export const MODULES = ["prospection", "envois", "campagnes", "rituels", "ao"] as const;
export type Module = typeof MODULES[number];

/** Point de départ d'un utilisateur : une condition absente est inconnue, pas fausse. */
export type PointDeDepart = Partial<Record<Condition, boolean>>;

const sourcage = { sources: z.array(z.string()), nonSource: z.boolean().optional() };

/** Nature du travail (lot d, profil de journée). Une valeur inconnue est retirée, jamais bloquante. */
const nature = z.enum(NATURES).optional().catch(undefined);

const schemaSource = z.object({ id: z.string().min(1), titre: z.string().min(1), url: z.string().url() });

const schemaEtape = z.object({
  id: z.string().min(1),
  titre: z.string().min(1),
  phase: z.number().int().positive(),
  dureeSemaines: z.object({ min: z.number().nonnegative(), max: z.number().nonnegative() }),
  dependDe: z.array(z.string()),
  critique: z.boolean(),
  nature,
  /** La durée est une proposition, même quand l'étape elle-même est sourcée. */
  dureeNonSourcee: z.boolean().optional(),
  ...sourcage,
});

export const schemaLevier = z.object({
  id: z.string().min(1),
  nom: z.string().min(1),
  cadence: z.object({
    min: z.number().nonnegative(),
    max: z.number().nonnegative(),
    par: z.enum(["jour", "semaine", "deux_semaines", "mois"]),
    unite: z.string().min(1),
  }).nullable(),
  dependDe: z.array(z.string()),
  declenche: z.array(z.object({
    cible: z.string().min(1),
    delaisJours: z.array(z.number().nonnegative()).optional(),
    /** Les délais sont une proposition, même quand le levier est sourcé. */
    nonSource: z.boolean().optional(),
  })),
  critique: z.boolean(),
  requiert: z.array(z.enum(CONDITIONS)).optional(),
  sousObjectif: z.enum(FAMILLES).optional(),
  module: z.enum(MODULES).optional(),
  nature,
  /** Cerveau (spec 2026-12-08) : formes de contenu qui alternent chaque semaine (ex. regard, coulisses). */
  formes: z.array(z.string().min(1)).optional(),
  ...sourcage,
});

const schemaConstat = z.object({ texte: z.string().min(1), ...sourcage });

/** Une façon d'atteindre l'objectif (spec 2026-12-27) : les étapes et leviers qu'elle garde, le reste est éteint. */
const schemaFacon = z.object({
  id: z.string().min(1), titre: z.string().min(1), complement: z.string().min(1), detail: z.string().min(1),
  noeuds: z.array(z.string()).min(1),
});

export const schemaMethode = z.object({
  id: z.string().min(1),
  version: z.number().int().positive(),
  famille: z.enum(FAMILLES),
  titre: z.string().min(1),
  etapes: z.array(schemaEtape),
  leviers: z.array(schemaLevier),
  debloque: z.array(schemaConstat),
  echoue: z.array(schemaConstat),
  delais: z.array(schemaConstat),
  sources: z.array(schemaSource),
  facons: z.array(schemaFacon).optional(),
});

export type Source = z.infer<typeof schemaSource>;
export type Etape = z.infer<typeof schemaEtape>;
export type Levier = z.infer<typeof schemaLevier>;
export type Constat = z.infer<typeof schemaConstat>;
export type Methode = z.infer<typeof schemaMethode>;
