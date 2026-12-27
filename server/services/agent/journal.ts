// Annulation des actions directes de l'agent (spec §6.3) : rejouer l'état d'avant de chaque
// ligne touchée, pendant 24 h, et SEULEMENT si aucune ligne n'a bougé entre-temps.
// « Modifiée entre-temps » = un des champs listés dans `apres` n'a plus la valeur que l'action
// lui avait donnée. Les autres champs (un titre changé après un « cocher ») ne bloquent pas.
// Tout est vérifié AVANT la première écriture : soit tout est annulé, soit rien.
// Exception, les actions de ANNULATION_PAR_LIGNE (journée allégée : une action, plusieurs tâches
// déplacées) : chaque ligne est jugée seule. Une tâche déplacée à la main depuis reste où elle est
// (`nonRemises`), les autres reviennent. Si aucune ne peut revenir : « modifiee », rien n'est écrit.
import { storage } from "../../storage";
import { dateDeRetassage } from "../repack-from";
import { lireSouvenir, perimerSouvenir } from "../memory/ranger";
import { depot, type LigneJournal } from "./depot";
import { changeLeCap, objectifPorte } from "../strategie/garde";

export const FENETRE_ANNULATION_MS = 24 * 3600 * 1000;

export const ANNULATION_PAR_LIGNE: ReadonlySet<string> = new Set(["alleger_journee"]);

export type ResultatAnnulation =
  | { ok: true; nonRemises?: { table: LigneJournal["table"]; id: number | string; raison: "modifiee" }[] }
  | { ok: false; raison: "introuvable" | "deja_annulee" | "expiree" | "modifiee" };

// ── Comparaison robuste ────────────────────────────────────────────────────────────────
// Le journal est du JSON (les dates y sont des chaînes ISO) ; la base rend des Date.
// null et undefined se valent. Une date AAAA-MM-JJ ou une heure HH:MM reste du texte.
const INSTANT_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function normaliser(v: unknown): unknown {
  if (v === undefined || v === null) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === "string" && INSTANT_ISO.test(v)) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : d.toISOString();
  }
  if (typeof v === "object") return JSON.stringify(trierCles(v));
  return v;
}

// Le JSONB de Postgres réordonne les clés d'un objet : on les trie avant de comparer.
function trierCles(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(trierCles);
  if (v && typeof v === "object" && !(v instanceof Date)) {
    return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, trierCles((v as any)[k])]));
  }
  return v;
}

export function memeValeur(a: unknown, b: unknown): boolean {
  return normaliser(a) === normaliser(b);
}

// Champs horodatés des tâches : réécrits en Date (le journal les a rendus en texte).
const CHAMPS_INSTANT_TACHE = new Set(["completedAt", "archivedAt"]);

function versEcritureTache(avant: Record<string, unknown>): Record<string, unknown> {
  const sortie: Record<string, unknown> = {};
  for (const [cle, valeur] of Object.entries(avant)) {
    sortie[cle] = CHAMPS_INSTANT_TACHE.has(cle) && typeof valeur === "string" ? new Date(valeur) : valeur;
  }
  return sortie;
}

// ── Une table = comment lire la ligne actuelle, la réécrire, la supprimer ────────────────
// Lecture TOUJOURS bornée à userId : une ligne d'une autre (ou disparue) rend undefined.
interface Gestion {
  lire(userId: string, id: number | string): Promise<Record<string, unknown> | undefined>;
  // Pour une ligne créée par l'action : y a-t-il ajouté quelque chose qui n'est pas dans
  // les champs comparés (texte, fichier) ? Si oui, la supprimer l'effacerait : on refuse.
  contenuAjoute?(userId: string, id: number | string): Promise<boolean>;
  /** La ligne est maintenant tenue ailleurs : l'annulation changerait ce qu'elle porte. */
  tenue?(userId: string, ligne: LigneJournal, actuelle: Record<string, unknown>): Promise<boolean>;
  restaurer(userId: string, ligne: LigneJournal & { avant: Record<string, unknown> }): Promise<void>;
  supprimer(userId: string, id: number | string): Promise<void>;
}

const gestes = () => import("../gestes/annulation");

/** Les champs de `avant` que l'annulation réécrit pour cette table (services/gestes/annulation.ts). */
async function remise(avant: Record<string, unknown>, table: "quick_capture_entries" | "projects" | "project_goals", instants: string[] = []) {
  const g = await gestes();
  return g.choisir(avant, g.RESTAURABLES[table], instants);
}

function parGestes(table: LigneJournal["table"]): Gestion {
  return {
    async lire(userId, id) { return (await gestes()).lire(table, userId, Number(id)); },
    async contenuAjoute(userId, id) { return (await gestes()).contenuAjoute(table, userId, Number(id)); },
    async restaurer(userId, ligne) { await (await gestes()).restaurer(table, userId, ligne); },
    async supprimer(userId, id) { await (await gestes()).supprimer(table, userId, Number(id)); },
  };
}

const GESTIONS: Partial<Record<LigneJournal["table"], Gestion>> = {
  tasks: {
    async lire(userId, id) {
      const t = await storage.getTask(Number(id));
      return t && (t as any).userId === userId ? (t as any) : undefined;
    },
    async contenuAjoute(userId, id) {
      // Supprimer la tâche effacerait son espace de travail (clearTaskReferences) et
      // détacherait ses livrables : un dépôt de l'utilisatrice compte comme une modification.
      const entrees = await storage.getWorkspaceEntries(Number(id));
      if (entrees.length > 0) return true;
      return storage.tacheALivrables(Number(id), userId);
    },
    async restaurer(userId, ligne) {
      // Remise directe de l'état d'avant (pas de recherche de créneau : on revient où l'on
      // était), puis le filet anti-chevauchement, comme tout chemin de replanification.
      await storage.updateTask(Number(ligne.id), versEcritureTache(ligne.avant) as any);
      if ("scheduledDate" in ligne.avant || "scheduledTime" in ligne.avant) {
        const depuis = dateDeRetassage(
          (ligne.avant.scheduledDate as string | null) ?? null,
          (ligne.apres.scheduledDate as string | null) ?? null,
        );
        if (depuis) {
          await storage.fixOverlappingTasks(userId, depuis).catch((e: any) =>
            console.error("[agent:annuler] fixOverlappingTasks:", e?.message));
        }
      }
    },
    async supprimer(_userId, id) {
      // La propriété a été vérifiée par `lire` juste avant (deleteTask ne filtre pas).
      await storage.deleteTask(Number(id));
    },
  },
  task_lists: {
    async lire(userId, id) {
      const l = await storage.getTaskList(Number(id), userId);
      if (!l) return undefined;
      // Les éléments tels qu'ils sont, sous la forme journalisée par creer_liste : un élément
      // coché, ajouté, renommé ou retiré rend la liste « modifiée ».
      return { ...l, elements: elementsDeListe(l.items) };
    },
    async restaurer() {
      throw new Error("task_lists : seule la création est journalisée");
    },
    async supprimer(userId, id) {
      await storage.deleteTaskList(Number(id), userId);
    },
  },
  quick_capture_entries: {
    // Une note créée par l'agent : si elle a été éditée, rangée ou convertie depuis, un des
    // champs de `apres` a bougé et l'annulation est refusée. Lecture bornée à userId.
    async lire(userId, id) {
      return (await storage.getCaptureEntry(Number(id), userId)) as any;
    },
    // Modifiée ou rangée par un geste de Claude : son texte, son projet, sa place d'avant.
    async restaurer(userId, ligne) {
      await storage.updateCaptureEntry(Number(ligne.id), userId, await remise(ligne.avant, "quick_capture_entries") as any);
    },
    async supprimer(userId, id) {
      await storage.deleteCaptureEntry(Number(id), userId);
    },
  },
  livrables: {
    // Un texte déposé par l'agent dans une tâche : modifié depuis, l'annulation est refusée.
    async lire(userId, id) {
      return (await (await import("../livrables/deps")).livrablesDeps.lire(Number(id), userId)) as any;
    },
    // Un texte modifié par Claude : l'ancien revient par la fonction de l'écran.
    async restaurer(userId, ligne) {
      const [{ modifierLivrable }, { livrablesDeps }] = await Promise.all([import("../livrables/service"), import("../livrables/deps")]);
      await modifierLivrable(livrablesDeps, Number(ligne.id), userId, (ligne.avant.content as string | null) ?? null);
    },
    async supprimer(userId, id) {
      const [{ supprimerLivrable }, { livrablesDeps }] = await Promise.all([import("../livrables/service"), import("../livrables/deps")]);
      await supprimerLivrable(livrablesDeps, Number(id), userId);
    },
  },
  task_workspace_entries: {
    // Un texte écrit par l'agent dans une tâche : édité depuis, l'annulation est refusée.
    async lire(userId, id) {
      return (await storage.getWorkspaceEntry(Number(id), userId)) as any;
    },
    async restaurer() {
      throw new Error("task_workspace_entries : seule la création est journalisée");
    },
    async supprimer(userId, id) {
      await storage.deleteWorkspaceEntry(Number(id), userId);
    },
  },
  memory_entries: {
    async lire(userId, id) {
      return (await lireSouvenir(userId, Number(id))) as any;
    },
    async restaurer() {
      throw new Error("memory_entries : seule la création est journalisée");
    },
    // Jamais de suppression : le souvenir est périmé (superseded_at = now()).
    async supprimer(userId, id) {
      await perimerSouvenir(userId, Number(id));
    },
  },
  // Séance de redémarrage (note, statut) et gestes de Claude (les champs ouverts, la création).
  projects: {
    async lire(userId, id) {
      return (await storage.getProject(Number(id), userId)) as any;
    },
    async contenuAjoute(userId, id) {
      return (await gestes()).contenuAjoute("projects", userId, Number(id));
    },
    async restaurer(userId, ligne) {
      const { projectStatus, ...champs } = await remise(ligne.avant, "projects") as Record<string, any>;
      // Le statut d'avant revient par la vraie pause ou la vraie reprise (spec 2026-12-27).
      if (typeof projectStatus === "string") await (await import("../projets/pause")).changerStatut(userId, Number(ligne.id), projectStatus, new Date());
      if (Object.keys(champs).length) await storage.updateProject(Number(ligne.id), userId, champs as any);
    },
    async supprimer(userId, id) {
      await (await gestes()).supprimer("projects", userId, Number(id));
    },
  },
  // Une information donnée en conversation, rangée dans l'identité de la marque ou sur un objectif.
  brand_dna: {
    async lire(userId, id) {
      return (await (id === "global" ? storage.getBrandDna(userId) : storage.getBrandDnaForProject(userId, Number(id)))) as any;
    },
    async restaurer(userId, ligne) {
      if (ligne.id === "global") await storage.upsertBrandDna({ userId, ...ligne.avant } as any);
      else await storage.upsertBrandDnaForProject(userId, Number(ligne.id), ligne.avant as any);
    },
    // Créée par un geste de Claude (un projet sans marque propre) : retirée, le projet
    // retombe sur la marque générale. La générale n'est jamais créée ni retirée ici.
    async supprimer(userId, id) {
      if (id === "global") throw new Error("brand_dna : la marque générale n'est jamais créée par une action");
      await storage.deleteBrandDnaForProject(userId, Number(id));
    },
  },
  project_goals: {
    // L'objectif se lit sans compte : il n'est à elle que si son projet l'est.
    async lire(userId, id) {
      const g = await storage.getProjectGoal(Number(id));
      return g && (await storage.getProject(g.projectId, userId)) ? (g as any) : undefined;
    },
    async contenuAjoute(userId, id) {
      return (await gestes()).contenuAjoute("project_goals", userId, Number(id));
    },
    // Une stratégie posée depuis : sa cible, sa date et son statut ne reviennent pas en arrière à côté d'elle.
    async tenue(userId, ligne, actuelle) {
      return (ligne.avant === null || changeLeCap(actuelle, ligne.avant)) && objectifPorte(userId, actuelle as { id: number; projectId: number });
    },
    async restaurer(_userId, ligne) {
      await storage.updateProjectGoal(Number(ligne.id), await remise(ligne.avant, "project_goals", ["dueDate"]) as any);
    },
    async supprimer(userId, id) {
      await (await gestes()).supprimer("project_goals", userId, Number(id));
    },
  },
  // Gestes de Claude par le connecteur : tables qu'ils sont seuls à écrire (services/gestes/annulation).
  project_milestones: parGestes("project_milestones"),
  task_list_items: parGestes("task_list_items"),
  content: parGestes("content"),
  campaigns: parGestes("campaigns"),
  target_personas: parGestes("target_personas"),
  clients: parGestes("clients"),
  fondations: parGestes("fondations"),
  project_proofs: {
    async lire(userId, id) {
      return (await storage.getProjectProof(Number(id), userId)) as any;
    },
    async restaurer() {
      throw new Error("project_proofs : seule la création est journalisée");
    },
    async supprimer(userId, id) {
      await storage.deleteProjectProof(Number(id), userId);
    },
  },
  recurring_rituals: {
    async lire(userId, id) {
      return (await (await import("../ritual-store")).lireRituel(userId, Number(id))) as any;
    },
    async restaurer(userId, ligne) {
      await (await import("../ritual-store")).majRituel(userId, Number(ligne.id), ligne.avant as any);
      // Réactivé : l'arrêt avait retiré ses tâches à venir, on les remet (idempotent).
      if (ligne.avant.active === true) {
        const { materialiserQuinzaine, dateLocale } = await import("../ritual-create");
        await materialiserQuinzaine(userId, dateLocale(new Date()));
      }
    },
    // Un créneau créé par l'action : arrêté, et ses tâches à venir non faites retirées.
    async supprimer(userId, id) {
      await (await import("../ritual-store")).retirerRituel(userId, Number(id));
    },
  },
  envois: {
    async lire(userId, id) {
      return (await (await import("../envois/store")).getEnvoi(Number(id), userId)) as any;
    },
    async restaurer(userId, ligne) {
      await (await import("../envois/store")).majEnvoi(userId, Number(ligne.id), ligne.avant as any);
    },
    async supprimer(userId, id) {
      await (await import("../envois/store")).supprimerEnvoi(userId, Number(id));
    },
  },
  user_preferences: {
    async lire(userId, id) {
      if (id !== userId) return undefined;
      return (await storage.getUserPreferences(userId)) as any;
    },
    async restaurer(userId, ligne) {
      await storage.upsertUserPreferences(userId, ligne.avant as any);
    },
    async supprimer() {
      throw new Error("user_preferences : jamais créées par une action");
    },
  },
};

export function elementsDeListe(items: { title: string; completed: boolean | null }[]): { titre: string; coche: boolean }[] {
  return items.map((i) => ({ titre: i.title, coche: !!i.completed }));
}

function gestion(table: LigneJournal["table"]): Gestion {
  const g = GESTIONS[table];
  if (!g) throw new Error(`annulation non prise en charge pour la table ${table}`);
  return g;
}

export async function annulerAction(userId: string, actionId: number, maintenant: Date): Promise<ResultatAnnulation> {
  // Le dépôt filtre sur userId : l'action d'une autre est « introuvable ».
  const action = await depot.getAction(actionId, userId);
  if (!action) return { ok: false, raison: "introuvable" };
  if (action.annuleeAt) return { ok: false, raison: "deja_annulee" };
  const creee = action.createdAt ? new Date(action.createdAt).getTime() : NaN;
  if (!Number.isFinite(creee) || maintenant.getTime() - creee > FENETRE_ANNULATION_MS) {
    return { ok: false, raison: "expiree" };
  }

  const lignes = (Array.isArray(action.lignes) ? action.lignes : []) as LigneJournal[];
  const parLigne = ANNULATION_PAR_LIGNE.has(action.outil);

  // 1. Vérifier TOUTES les lignes avant d'écrire quoi que ce soit.
  const aRemettre: LigneJournal[] = [];
  const nonRemises: NonNullable<Extract<ResultatAnnulation, { ok: true }>["nonRemises"]> = [];
  for (const ligne of lignes) {
    if (await ligneIntacte(userId, ligne)) { aRemettre.push(ligne); continue; }
    if (!parLigne) return { ok: false, raison: "modifiee" };
    nonRemises.push({ table: ligne.table, id: ligne.id, raison: "modifiee" });
  }
  if (parLigne && lignes.length > 0 && aRemettre.length === 0) return { ok: false, raison: "modifiee" };

  // 2. Rejouer l'état d'avant, de la dernière ligne touchée à la première.
  await remettreLignes(userId, aRemettre);

  await depot.marquerAnnulee(actionId, userId, maintenant);
  return nonRemises.length ? { ok: true, nonRemises } : { ok: true };
}

/**
 * Rejoue l'état d'avant de ces lignes, de la dernière à la première, SANS rien vérifier : pour
 * l'annulation (après vérification) et pour les gestes de Claude dont une écriture a échoué en route.
 */
export async function remettreLignes(userId: string, lignes: LigneJournal[]): Promise<void> {
  for (const ligne of [...lignes].reverse()) {
    const g = gestion(ligne.table);
    if (ligne.avant === null) await g.supprimer(userId, ligne.id);
    else await g.restaurer(userId, ligne as LigneJournal & { avant: Record<string, unknown> });
  }
}

// La ligne est-elle telle que l'action l'a laissée ? (champs de `apres`, et rien d'ajouté à
// une ligne créée par l'action)
async function ligneIntacte(userId: string, ligne: LigneJournal): Promise<boolean> {
  const g = gestion(ligne.table);
  const actuelle = await g.lire(userId, ligne.id);
  if (!actuelle) return false;
  for (const [champ, valeur] of Object.entries(ligne.apres ?? {})) {
    if (!memeValeur(actuelle[champ], valeur)) return false;
  }
  if (await g.tenue?.(userId, ligne, actuelle)) return false;
  if (ligne.avant === null && g.contenuAjoute && (await g.contenuAjoute(userId, ligne.id))) return false;
  return true;
}
