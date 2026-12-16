// Propositions à valider de l'agent omniscient (spec §6.3) : pour un gros changement, l'agent
// n'exécute RIEN. Il produit un aperçu (la liste précise des changements, avant → après) et
// l'enregistre comme proposition `en_attente`, valable 1 h. Jeanne clique « Valider » ou
// « Annuler » (« Ajuster » = elle répond dans le fil, le client annule la proposition affichée).
//
// À la validation, dans cet ordre :
//   1. introuvable  — pas de proposition à cet id POUR CETTE utilisatrice ;
//   2. deja_traitee — déjà validée, annulée ou expirée ;
//   3. expiree      — l'heure est passée : `maintenant >= expire_a` (pile 60 min = expirée) ;
//   4. expiree      — l'empreinte n'est plus vraie : un des champs lus à l'aperçu a changé, ou
//                     la ligne a disparu / n'est plus à elle. Rien n'est exécuté ;
//   5. réclamation atomique (`en_attente` → `validee`, conditionnelle en base) : sur deux
//      clics simultanés, un seul exécute ; l'autre reçoit deja_traitee ;
//   6. exécution, élément par élément (réussite partielle possible), résultat enregistré.
import type { Changement, PropositionVue } from "@shared/agent";
import type { Task } from "@shared/schema";
import { storage } from "../../storage";
import { lireMoisMesure } from "../mesure/completer";
import { depot } from "./depot";
import { memeValeur } from "./journal";
import type { ContexteOutil, Outil, ResultatOutil } from "./registre";

export const DUREE_PROPOSITION_MS = 60 * 60 * 1000;

// Ce qu'on a lu à l'aperçu, pour chaque ligne que l'exécution touchera. Relu à la validation,
// toujours borné à l'utilisatrice.
// `lignes` (facultatif) : les changements que cette entrée concerne. Avec une sélection, seules les
// entrées des lignes retenues sont revérifiées : une ligne décochée qui a bougé ne bloque rien.
export type Empreinte = { table: string; id: number; champs: Record<string, unknown>; lignes?: number[] }[];

export interface Apercu {
  resume: string;
  changements: Changement[];
  empreinte: Empreinte;
}

export interface BilanExecution {
  reussis: string[];
  echecs: string[];
  // L'action de journal écrite par l'exécution, quand elle s'annule (journée allégée : 24 h).
  actionId?: number;
}

// Un refus d'aperçu : `erreur`, plus d'éventuels détails utiles au modèle (renvoyés tels quels).
export type RefusApercu = { erreur: string } & Record<string, unknown>;

export interface OutilAValider<A> {
  apercu(ctx: ContexteOutil, args: A): Promise<Apercu | RefusApercu>;
  executer(ctx: ContexteOutil, args: A): Promise<BilanExecution>;
}

// Un outil « à valider » tel que le registre le voit : son `executer` côté modèle ne fait que
// l'aperçu et enregistre la proposition ; l'exécution réelle est dans `aValider.executer`.
export type OutilPropose = Outil & { aValider: OutilAValider<any> };

// « 1 h », « 7 jours » : la durée de vie d'une proposition, pour la consigne au modèle.
function dureeLisible(ms: number): string {
  const heures = Math.round(ms / 3600_000);
  if (heures < 24) return `${heures} h`;
  const jours = Math.round(heures / 24);
  return `${jours} jour${jours > 1 ? "s" : ""}`;
}

// `dureeMs` : durée de vie de la proposition (défaut 1 h, celle de l'agent). Le fil conducteur
// laisse 7 jours à ses propositions d'étapes, que Jeanne voit au matin et pas dans une conversation.
// `expireA` (prioritaire) : une échéance qui dépend des arguments, comme la fin du jour pour la
// journée allégée.
export function outilAValider<A>(def: {
  nom: string;
  description: string;
  schema: Outil["schema"];
  dureeMs?: number;
  expireA?: (ctx: ContexteOutil, args: A) => Date;
  // Validable ligne par ligne : l'exécution reçoit `lignesRetenues` (indices des changements).
  selectionnable?: boolean;
} & OutilAValider<A>): OutilPropose {
  const aValider: OutilAValider<A> = { apercu: def.apercu, executer: def.executer };
  return {
    nom: def.nom,
    classe: "a_valider",
    description: def.description,
    schema: def.schema,
    aValider,
    async executer(ctx, args): Promise<ResultatOutil> {
      const a = await aValider.apercu(ctx, args as A);
      if ("erreur" in a) return { pourModele: a };
      const expireA = def.expireA
        ? def.expireA(ctx, args as A)
        : new Date(ctx.maintenant.getTime() + (def.dureeMs ?? DUREE_PROPOSITION_MS));
      const dureeMs = expireA.getTime() - ctx.maintenant.getTime();
      const p = await depot.ajouterProposition(ctx.userId, def.nom, args, a.changements, a.empreinte, expireA);
      const proposition: PropositionVue = {
        id: p.id, resume: a.resume, changements: a.changements, expireA: expireA.toISOString(),
        ...(def.selectionnable ? { selectionnable: true } : {}),
      };
      return {
        pourModele: {
          a_valider: true,
          propositionId: p.id,
          resume: a.resume,
          changements: a.changements.length,
          consigne: `Rien n'est fait : la proposition attend que l'utilisatrice la valide (${dureeLisible(dureeMs)} au plus).`,
        },
        proposition,
      };
    },
  };
}

// ── Lecture fraîche des lignes de l'empreinte ──────────────────────────────────────────
// Chaque lecteur rend la ligne actuelle de l'utilisatrice, ou undefined (disparue / à une autre).

// Les tâches « à faire » d'un jour : non cochées, non archivées, pas des marqueurs de jalon.
export async function tachesNonFaitesDuJour(userId: string, date: string): Promise<Task[]> {
  const taches = await storage.getTasksInRange(userId, date, date);
  return (taches as any[])
    .filter((t) => t.userId === userId && !t.completed && !t.archivedAt && t.type !== "milestone"
      && String(t.scheduledDate ?? "").slice(0, 10) === date && Number.isInteger(t.id) && t.id > 0)
    .sort((a, b) => a.id - b.id);
}

// Statuts d'une étape franchie : faite, ou sautée.
export const ETAPE_CLOSE: ReadonlySet<string> = new Set(["completed", "skipped"]);

type Lecteur = (userId: string, id: number, champs: Record<string, unknown>) => Promise<Record<string, unknown> | undefined>;

const LECTEURS: Record<string, Lecteur> = {
  async quick_capture_entries(userId, id) {
    return (await storage.getCaptureEntry(id, userId)) as any;
  },
  async tasks(userId, id) {
    const t = await storage.getTask(id);
    return t && (t as any).userId === userId ? (t as any) : undefined;
  },
  // Un post, dates en ISO pour se comparer à l'aperçu.
  async content(userId, id) {
    const p = await storage.getContentById(id, userId);
    if (!p) return undefined;
    const iso = (v: unknown) => (v ? new Date(v as any).toISOString() : null);
    return {
      ...(p as any), scheduledFor: iso(p.scheduledFor), publishedAt: iso(p.publishedAt), autoPost: !!p.autoPost,
      contentStatus: p.contentStatus ?? null, updatedAt: iso((p as any).updatedAt),
    };
  },
  // id = campagne ; champs = { ids } : ses posts non publiés qui partent seuls.
  async posts_auto_campagne(userId, id) {
    if (!(await storage.getCampaign(id, userId))) return undefined;
    const { postsAutoDeCampagne } = await import("./outils/a-valider");
    return { ids: (await postsAutoDeCampagne(userId, id)).map((p) => p.id) };
  },
  async campaigns(userId, id) {
    const c: any = await storage.getCampaign(id, userId);
    return c ? { ...c, updatedAt: c.updatedAt ? new Date(c.updatedAt).toISOString() : null } : undefined;
  },
  // id = projet ; champs = { texte } : le rythme retenu (null s'il n'y en a pas).
  async rythme_projet(userId, id) {
    if (!(await storage.getProject(id, userId))) return undefined;
    const { rythmeDeLaMarque } = await import("../campagne/rythme"); // la base, seulement ici
    return { texte: (await rythmeDeLaMarque(userId, id))?.texte ?? null };
  },
  async projects(userId, id) {
    return (await storage.getProject(id, userId)) as any;
  },
  async recurring_rituals(userId, id) {
    return (await (await import("../ritual-store")).lireRituel(userId, id)) as any;
  },
  async envois(userId, id) {
    return (await (await import("../envois/store")).getEnvoi(id, userId)) as any;
  },
  async project_milestones(userId, id) {
    const j = await storage.getMilestone(id);
    return j && j.userId === userId ? (j as any) : undefined;
  },
  async leads(userId, id) {
    return (await storage.getLead(id, userId)) as any;
  },
  // id = projet ; champs.mois = le mois. L'id de la ligne (null si le mois n'existait pas) fait
  // partie des champs : un mois saisi entre-temps rend la proposition périmée.
  async mesures_mensuelles(userId, id, champs) {
    const projet = await storage.getProject(id, userId);
    if (!projet || typeof champs.mois !== "string") return undefined;
    const ligne = await lireMoisMesure(userId, id, champs.mois);
    return { ...(ligne ?? {}), id: ligne?.id ?? null, mois: champs.mois };
  },
  // id = projet ; champs = { nombre } : le nombre de jalons du projet. Un jalon créé depuis
  // l'aperçu (creer_jalons ne s'applique qu'à un projet sans jalon) rend la proposition périmée.
  async jalons_du_projet(userId, id) {
    const projet = await storage.getProject(id, userId);
    if (!projet) return undefined;
    return { nombre: (await storage.getMilestones(id, userId)).length };
  },
  // Objectif du fil conducteur : appartient à l'utilisatrice par son projet.
  async project_goals(userId, id) {
    const objectif = await storage.getProjectGoal(id);
    if (!objectif || !(await storage.getProject(objectif.projectId, userId))) return undefined;
    return objectif as any;
  },
  // id = objectif ; champs = { nombre, ouvertes } : ses étapes (jalons reliés) et celles qui ne
  // sont ni faites ni sautées. Une chaîne posée depuis l'aperçu rend la proposition périmée.
  async etapes_objectif(userId, id) {
    const objectif = await storage.getProjectGoal(id);
    if (!objectif || !(await storage.getProject(objectif.projectId, userId))) return undefined;
    const etapes = (await storage.getMilestones(objectif.projectId, userId)).filter((j) => j.goalId === id);
    return { nombre: etapes.length, ouvertes: etapes.filter((j) => !ETAPE_CLOSE.has(j.status)).length };
  },
  // Cerveau, lot 2 : la couche prospection se pose sur un plan d'objectif encore valide.
  async plans_objectif(userId, id) {
    const [{ db }, { plansObjectif }, { and, eq }] = await Promise.all([import("../../db"), import("@shared/schema"), import("drizzle-orm")]);
    const [l] = await db.select({ statut: plansObjectif.statut }).from(plansObjectif)
      .where(and(eq(plansObjectif.id, id), eq(plansObjectif.userId, userId)));
    return l ? { statut: l.statut } : undefined;
  },
  // id = 0 (pas une ligne) ; champs = { date, ids } : la liste des tâches à faire du jour.
  // Une tâche ajoutée, cochée ou partie depuis l'aperçu la change.
  async taches_du_jour(userId, _id, champs) {
    if (typeof champs.date !== "string") return undefined;
    const ids = (await tachesNonFaitesDuJour(userId, champs.date)).map((t) => t.id);
    return { date: champs.date, ids };
  },
};

/** Une table que la validation sait relire (une empreinte sur une autre table rend la proposition expirée). */
export const tableLisible = (table: string): boolean => Object.prototype.hasOwnProperty.call(LECTEURS, table);

async function empreinteIntacte(userId: string, empreinte: unknown, retenues?: number[]): Promise<boolean> {
  if (!Array.isArray(empreinte)) return false;
  for (const e of empreinte as Empreinte) {
    if (retenues && Array.isArray(e?.lignes) && !e.lignes.some((i) => retenues.includes(i))) continue;
    const lire = LECTEURS[e?.table];
    if (!lire) return false; // table inconnue : prudence, on ne valide pas
    const actuelle = await lire(userId, Number(e.id), e.champs ?? {});
    if (!actuelle) return false;
    for (const [champ, valeur] of Object.entries(e.champs ?? {})) {
      if (!memeValeur(actuelle[champ], valeur)) return false;
    }
  }
  return true;
}

// ── Proposer hors conversation ─────────────────────────────────────────────────────────

/**
 * Crée une proposition sans passer par la conversation (fil conducteur : étapes proposées à la
 * création d'un objectif, rattachement des chaînes). Même chemin que le modèle : arguments
 * vérifiés contre le schéma, aperçu, proposition `en_attente` avec la durée de l'outil.
 */
export async function proposerHorsConversation(
  userId: string,
  nomOutil: string,
  args: unknown,
  maintenant: Date,
  options: { fuseau?: string; outils?: Outil[] } = {},
): Promise<PropositionVue | { erreur: string }> {
  const registre = await import("./registre");
  const outils = options.outils ?? registre.REGISTRE;
  const o = outils.find((x) => x.nom === nomOutil) as OutilPropose | undefined;
  if (!o?.aValider) return { erreur: "outil_inconnu" };
  const raison = registre.validerArgs(o.schema, args);
  if (raison) return { erreur: raison };
  const r = await o.executer({ userId, maintenant, fuseau: options.fuseau ?? "Europe/Paris" }, args);
  if (r.proposition) return r.proposition;
  const refus = r.pourModele as { erreur?: unknown } | undefined;
  return { erreur: typeof refus?.erreur === "string" ? refus.erreur : "refusee" };
}

// ── Valider / annuler ──────────────────────────────────────────────────────────────────

export type ResultatValidation =
  | { ok: true; reussis: string[]; echecs: string[]; actionId?: number }
  | { ok: false; raison: "introuvable" | "deja_traitee" | "expiree" | "lignes_invalides" };

export async function validerProposition(
  userId: string,
  id: number,
  maintenant: Date,
  // `lignes` : indices des changements retenus (proposition sélectionnable). Absent = tout.
  options: { fuseau?: string; outils?: Outil[]; lignes?: number[] } = {},
): Promise<ResultatValidation> {
  // Le dépôt filtre sur userId : la proposition d'une autre est « introuvable ».
  const p = await depot.getProposition(id, userId);
  if (!p) return { ok: false, raison: "introuvable" };
  if (p.statut !== "en_attente") return { ok: false, raison: "deja_traitee" };

  // Import différé : le registre importe les outils, qui importent ce module.
  const outils = options.outils ?? (await import("./registre")).REGISTRE;
  const o = outils.find((x) => x.nom === p.outil) as OutilPropose | undefined;
  if (!o?.aValider) return { ok: false, raison: "introuvable" };

  // Sélection : chaque indice doit désigner un changement de l'aperçu.
  if (options.lignes) {
    const n = Array.isArray(p.changements) ? (p.changements as unknown[]).length : 0;
    if (options.lignes.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) return { ok: false, raison: "lignes_invalides" };
  }

  // Expirée (pile 60 min comprise), ou ce qui était vrai à l'aperçu ne l'est plus : on la
  // marque expirée, sans rien exécuter.
  const perimee = maintenant.getTime() >= new Date(p.expireA).getTime()
    || !(await empreinteIntacte(userId, p.empreinte, options.lignes));
  if (perimee) {
    const marquee = await depot.reclamerProposition(id, userId, "expiree");
    return { ok: false, raison: marquee ? "expiree" : "deja_traitee" };
  }

  // Un seul clic gagne : la réclamation est conditionnelle en base.
  if (!(await depot.reclamerProposition(id, userId, "validee"))) return { ok: false, raison: "deja_traitee" };

  const ctx: ContexteOutil = { userId, maintenant, fuseau: options.fuseau ?? "Europe/Paris" };
  let bilan: BilanExecution;
  try {
    const args = options.lignes ? { ...(p.arguments as any), lignesRetenues: options.lignes } : p.arguments;
    bilan = await o.aValider.executer(ctx, args as any);
  } catch (e: any) {
    // Les outils traitent chaque élément à part ; une erreur ici a tout interrompu.
    console.error(`[agent] exécution de la proposition ${id} (${p.outil}) :`, e?.message ?? e);
    bilan = { reussis: [], echecs: ["L'exécution s'est interrompue sur une erreur imprévue."] };
  }
  await depot.majProposition(id, userId, { resultat: bilan });
  return {
    ok: true, reussis: bilan.reussis, echecs: bilan.echecs,
    ...(bilan.actionId != null ? { actionId: bilan.actionId } : {}),
  };
}

export async function annulerProposition(
  userId: string,
  id: number,
): Promise<{ ok: true } | { ok: false; raison: "introuvable" | "deja_traitee" }> {
  const p = await depot.getProposition(id, userId);
  if (!p) return { ok: false, raison: "introuvable" };
  if (!(await depot.reclamerProposition(id, userId, "annulee"))) return { ok: false, raison: "deja_traitee" };
  return { ok: true };
}
