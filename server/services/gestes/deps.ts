// Les gestes de Claude, élément par élément (spec 2026-12-21-claude-modifie-tout-etape-1).
// Chaque écriture appelle la fonction de l'écran : creerTache / modifierTache / archiverTache,
// creerProjet / modifierProjet, devaliderPost puis enregistrerPost (atelier), la corbeille des
// posts, le storage pour le reste. Jamais de SQL à part. Chaque écriture rend sa ligne de journal
// (état d'avant et d'après) pour l'annulation. Aucun appel IA.
import { storage } from "../../storage";
import { insertProjectGoalSchema } from "@shared/schema";
import { etatPost } from "@shared/atelier";
import { postModifiable } from "@shared/livrables";
import { estExterne } from "@shared/posts-externes";
import { texteMax } from "@shared/articles";
import { dateCorbeilleLimite } from "@shared/gestion-posts";
import { estTachePerso } from "@shared/vie-perso";
import { parisTodayString, parisWallClockToInstant } from "../../utils/timezone";
import { resolveScheduledEndTime } from "../task-schedule-fields";
import { archiverTache, controlerTache, creerTache, modifierTache, refusJourNonTravaille, type Refus } from "../taches/ecrire-tache";
import { creerProjet, modifierProjet } from "../projets/ecrire-projet";
import { checkAndUnlockMilestones } from "../milestone-engine";
import { devaliderPost, jourHeureParis, lireModifications } from "../atelier/validation";
import { enregistrerPost } from "../atelier/enregistrer";
import { journaliser as historiquePost } from "../gestion-posts/historique";
import { depot, type LigneJournal } from "../agent/depot";
import { elementsDeListe, remettreLignes } from "../agent/journal";
import type { NomElement } from "./catalogue";
import type { Adaptateur, DepsGestes, Fait, FiltreLecture, Lu } from "./service";

type Valeurs = Record<string, unknown>;
type Carte = Record<string, string>;

// ── Petits outils ──────────────────────────────────────────────────────────────────────

/** Champs du catalogue → colonnes. */
function versColonnes(v: Valeurs, carte: Carte): Valeurs {
  const sortie: Valeurs = {};
  for (const [champ, col] of Object.entries(carte)) if (champ in v) sortie[col] = v[champ];
  return sortie;
}

/** Une ligne de la base → champs du catalogue (les instants en texte). */
function versChamps(ligne: Record<string, any>, carte: Carte): Valeurs {
  const sortie: Valeurs = {};
  for (const [champ, col] of Object.entries(carte)) sortie[champ] = enJson(ligne[col]);
  return sortie;
}

const enJson = (v: unknown) => (v instanceof Date ? v.toISOString() : v ?? null);

/** Les colonnes `cles` d'une ligne, prêtes pour le journal (JSON). */
function extrait(ligne: Record<string, any> | null | undefined, cles: string[]): Valeurs {
  const sortie: Valeurs = {};
  for (const k of cles) sortie[k] = enJson(ligne?.[k]);
  return sortie;
}

const court = (v: unknown) => {
  const s = v == null ? "vide" : String(v);
  return s.length > 40 ? null : s;
};

/** « statut active → paused, description modifiée » */
function changements(avant: Record<string, any>, apres: Record<string, any>, champs: Valeurs, carte: Carte): string {
  return Object.keys(champs).map((champ) => {
    const col = carte[champ] ?? champ;
    const a = court(enJson(avant[col])), b = court(enJson(apres[col]));
    if (a !== null && a === b) return `${champ} inchangé`;
    return a !== null && b !== null ? `${champ} ${a} → ${b}` : `${champ} modifié`;
  }).join(", ");
}

function contient(textes: unknown[], mot: string): boolean {
  const m = mot.toLowerCase();
  return textes.some((t) => typeof t === "string" && t.toLowerCase().includes(m));
}

function filtrer<T extends { id: number }>(l: T[], f: FiltreLecture, textes: (x: T) => unknown[]): T[] {
  let r = l;
  if (f.ids?.length) r = r.filter((x) => f.ids!.includes(x.id));
  if (f.recherche) r = r.filter((x) => contient(textes(x), f.recherche!));
  return r;
}

const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
function quand(jour: string | null | undefined, heure?: string | null): string {
  if (!jour) return "à planifier";
  const d = new Date(`${jour}T12:00:00Z`);
  return `${JOURS[d.getUTCDay()]} ${jour.slice(8, 10)}/${jour.slice(5, 7)}${heure ? ` ${heure}` : ""}`;
}

const plusJours = (jour: string, n: number) => {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const tronque = (t: unknown, max: number) => (typeof t === "string" && t.length > max ? `${t.slice(0, max)}… (tronqué : naya_lire avec ids pour tout lire)` : t ?? null);

async function projetsDe(userId: string, f: FiltreLecture): Promise<number[]> {
  if (f.projet) return (await storage.getProject(f.projet, userId)) ? [f.projet] : [];
  return (await storage.getProjects(userId, 200)).map((p) => p.id);
}

async function projetIntrouvable(userId: string, id: unknown): Promise<string | null> {
  if (id == null) return null;
  return (await storage.getProject(id as number, userId)) ? null : `projet #${id} introuvable.`;
}

async function objectifA(userId: string, id: number) {
  const g = await storage.getProjectGoal(id);
  return g && (await storage.getProject(g.projectId, userId)) ? g : null;
}

async function jalonA(userId: string, id: number) {
  const m = await storage.getMilestone(id);
  return m && m.userId === userId ? m : null;
}

function couleurFausse(v: Valeurs): string | null {
  return typeof v.couleur === "string" && !/^#[0-9a-fA-F]{6}$/.test(v.couleur) ? "couleur doit être #RRGGBB." : null;
}

const fait = (lignes: LigneJournal[], libelle: string, phrase: string): Fait => ({ lignes, libelle, phrase });

// ── Projet ─────────────────────────────────────────────────────────────────────────────

const COL_PROJET: Carte = {
  nom: "name", description: "description", type: "type", nature: "projectKind", statut: "projectStatus", priorite: "priorityLevel",
  categorie: "category", budget_heures_jour: "dailyTimeBudgetHours", intention: "monetizationIntent", note_statut: "statusNote",
  client_nom: "clientName", client_contact: "clientContact", client_brief: "clientBrief", icone: "icon", couleur: "color",
};

const projet: Adaptateur = {
  async lire(userId, f) {
    const l = filtrer(await storage.getProjects(userId, 200), f, (p) => [p.name, p.description, p.clientName]);
    return l.slice(0, f.limite).map((p): Lu => ({ id: p.id, ...versChamps(p, COL_PROJET), principal: !!p.isPrimary }));
  },
  async controlerCreation(_userId, v) {
    return couleurFausse(v);
  },
  async creer(userId, v) {
    const { projet: p } = await creerProjet(userId, versColonnes(v, COL_PROJET));
    return fait([{ table: "projects", id: p.id, avant: null, apres: { name: p.name } }], p.name, `projet #${p.id} « ${p.name} » créé`);
  },
  async controlerModification(userId, id, v) {
    return (await storage.getProject(id, userId)) ? couleurFausse(v) : `projet #${id} introuvable.`;
  },
  async modifier(userId, id, v) {
    const avant = await storage.getProject(id, userId);
    const cols = versColonnes(v, COL_PROJET);
    const r = await modifierProjet(userId, id, cols);
    if (!r.ok) throw new Error(r.message);
    const cles = Object.keys(cols);
    return fait([{ table: "projects", id, avant: extrait(avant, cles), apres: extrait(r.projet, cles) }], r.projet.name,
      `projet #${id} « ${r.projet.name} » : ${changements(avant ?? {}, r.projet, v, COL_PROJET)}`);
  },
};

// ── Objectif ───────────────────────────────────────────────────────────────────────────

const COL_OBJECTIF: Carte = {
  titre: "title", description: "description", type: "goalType", mode_reussite: "successMode", cible: "targetValue",
  actuel: "currentValue", periode: "timeframe", echeance: "dueDate", statut: "status",
};

/** L'échéance est un instant : le jour donné, à midi à Paris (aucun décalage de fuseau ne la change de jour). */
function colonnesObjectif(v: Valeurs): Valeurs {
  const cols = versColonnes(v, COL_OBJECTIF);
  if (typeof cols.dueDate === "string") cols.dueDate = parisWallClockToInstant(cols.dueDate, "12:00");
  return cols;
}

function objectifLu(g: Record<string, any>): Lu {
  return { id: g.id, projet: g.projectId, ...versChamps(g, COL_OBJECTIF), echeance: g.dueDate ? parisTodayString(new Date(g.dueDate)) : null };
}

const objectif: Adaptateur = {
  async lire(userId, f) {
    const goals = (await Promise.all((await projetsDe(userId, f)).map((p) => storage.getProjectGoals(p)))).flat();
    return filtrer(goals, f, (g) => [g.title, g.description]).slice(0, f.limite).map(objectifLu);
  },
  async controlerCreation(userId, v) {
    return projetIntrouvable(userId, v.projet);
  },
  async creer(userId, v) {
    const data = insertProjectGoalSchema.parse({ projectId: v.projet, ...colonnesObjectif(v) });
    const g = await storage.createProjectGoal(data);
    return fait([{ table: "project_goals", id: g.id, avant: null, apres: { title: g.title } }], g.title, `objectif #${g.id} « ${g.title} » créé`);
  },
  async controlerModification(userId, id) {
    return (await objectifA(userId, id)) ? null : `objectif #${id} introuvable.`;
  },
  async modifier(userId, id, v) {
    const avant = await objectifA(userId, id);
    const cols = colonnesObjectif(v);
    const g = await storage.updateProjectGoal(id, cols as any);
    if (!g) throw new Error("objectif introuvable");
    const cles = Object.keys(cols);
    return fait([{ table: "project_goals", id, avant: extrait(avant, cles), apres: extrait(g, cles) }], g.title,
      `objectif #${id} « ${g.title} » : ${changements(objectifLu(avant ?? {}), objectifLu(g), v, Object.fromEntries(Object.keys(COL_OBJECTIF).map((k) => [k, k])))}`);
  },
};

// ── Jalon ──────────────────────────────────────────────────────────────────────────────

const COL_JALON: Carte = {
  titre: "title", description: "description", ordre: "order", date_cible: "targetDate", objectif: "goalId",
  pourquoi: "pourquoi", critique: "critique", statut: "status",
};

async function objectifHorsProjet(userId: string, goalId: unknown, projectId: number): Promise<string | null> {
  if (goalId == null) return null;
  const g = await objectifA(userId, goalId as number);
  return g && g.projectId === projectId ? null : `objectif #${goalId} introuvable dans ce projet.`;
}

const jalon: Adaptateur = {
  async lire(userId, f) {
    const l = await storage.getMilestonesDeProjets(await projetsDe(userId, f), userId);
    return filtrer(l, f, (m) => [m.title, m.description, m.pourquoi])
      .sort((a, b) => a.projectId - b.projectId || (a.order ?? 0) - (b.order ?? 0))
      .slice(0, f.limite).map((m): Lu => ({ id: m.id, projet: m.projectId, ...versChamps(m, COL_JALON) }));
  },
  async controlerCreation(userId, v) {
    return (await projetIntrouvable(userId, v.projet)) ?? objectifHorsProjet(userId, v.objectif, v.projet as number);
  },
  async creer(userId, v) {
    // Comme POST /api/projects/:id/milestones : un jalon naît verrouillé.
    const m = await storage.createMilestone({
      projectId: v.projet as number, userId, title: v.titre as string, description: (v.description as string) ?? null,
      milestoneType: "action", order: (v.ordre as number) ?? 0, status: "locked", targetDate: (v.date_cible as string) ?? null,
      goalId: (v.objectif as number) ?? null, pourquoi: (v.pourquoi as string) ?? null, critique: (v.critique as boolean) ?? false,
    } as any);
    return fait([{ table: "project_milestones", id: m.id, avant: null, apres: { title: m.title } }], m.title,
      `jalon #${m.id} « ${m.title} » créé, verrouillé (comme à l'écran : statut à changer pour y rattacher des tâches)`);
  },
  async controlerModification(userId, id, v) {
    const m = await jalonA(userId, id);
    return m ? objectifHorsProjet(userId, v.objectif, m.projectId) : `jalon #${id} introuvable.`;
  },
  async modifier(userId, id, v) {
    const avant = (await jalonA(userId, id))!;
    const cols = versColonnes(v, COL_JALON);
    const avantChaine = cols.status === "completed" && avant.status !== "completed" ? await storage.getMilestones(avant.projectId, userId) : null;
    const m = await storage.updateMilestone(id, cols as any);
    if (!m) throw new Error("jalon introuvable");
    const cles = Object.keys(cols);
    const lignes: LigneJournal[] = [{ table: "project_milestones", id, avant: extrait(avant, cles), apres: extrait(m, cles) }];
    let suite = "";
    // Comme PATCH /api/milestones/:id : atteint, il déverrouille les suivants (sans IA).
    if (avantChaine) {
      const ouverts = await checkAndUnlockMilestones(avant.projectId, userId);
      for (const o of ouverts) {
        const a = avantChaine.find((x) => x.id === o.id);
        lignes.push({ table: "project_milestones", id: o.id, avant: extrait(a, ["status", "activatedAt"]), apres: extrait(o, ["status", "activatedAt"]) });
      }
      if (ouverts.length) suite = ` ; déverrouillé : ${ouverts.map((o) => `« ${o.title} »`).join(", ")}`;
    }
    return fait(lignes, m.title, `jalon #${id} « ${m.title} » : ${changements(avant, m, v, COL_JALON)}${suite}`);
  },
};

// ── Tâche ──────────────────────────────────────────────────────────────────────────────

const COL_TACHE: Carte = {
  titre: "title", description: "description", priorite: "priority", terminee: "completed", jour: "scheduledDate",
  heure: "scheduledTime", duree: "estimatedDuration",
};

function refusTache(r: Refus, v: Valeurs, titreJalon?: string): string {
  if (r.message === "milestone_locked") return `le jalon${titreJalon ? ` « ${titreJalon} »` : ""} est verrouillé : aucune tâche ne s'y rattache tant qu'il l'est (le déverrouiller : naya_modifier sur le jalon, statut).`;
  if (r.message === "milestone_not_found") return `jalon #${v.jalon} introuvable.`;
  if (r.message === "project_not_found") return `projet #${v.projet} introuvable.`;
  if (/work days/.test(r.message)) return `le ${quand(v.jour as string)} n'est pas un de ses jours travaillés.`;
  if (r.message === "ritual_already_that_day") return "ce créneau régulier a déjà sa tâche ce jour-là.";
  return r.message;
}

function tacheLue(t: Record<string, any>): Lu {
  return {
    id: t.id, projet: t.projectId ?? null, jalon: t.milestoneId ?? null, ...versChamps(t, COL_TACHE),
    terminee: !!t.completed, description: tronque(t.description, 500), archivee: !!t.archivedAt,
  };
}

const tache: Adaptateur = {
  async lire(userId, f, maintenant) {
    const aujourdhui = parisTodayString(maintenant);
    let l: any[];
    if (f.ids?.length) l = (await Promise.all(f.ids.map((id) => storage.getTask(id)))).filter((t) => t && t.userId === userId);
    else if (f.ranges) l = await storage.getArchivedTasks(userId, f.projet);
    else if (f.depuis || f.jusqua) l = await storage.getTasksInRange(userId, f.depuis ?? aujourdhui, f.jusqua ?? plusJours(f.depuis ?? aujourdhui, 30), f.projet);
    else if (f.projet || f.recherche) l = await storage.getTasks(userId, undefined, f.projet);
    else l = await storage.getTasksInRange(userId, aujourdhui, plusJours(aujourdhui, 13));
    if (!f.ranges && !f.ids?.length) l = l.filter((t) => !t.archivedAt);
    l = filtrer(l, { ...f, ids: undefined }, (t) => [t.title, t.description]);
    l.sort((a, b) => Number(!!a.completed) - Number(!!b.completed)
      || String(a.scheduledDate ?? "9999").localeCompare(String(b.scheduledDate ?? "9999"))
      || String(a.scheduledTime ?? "").localeCompare(String(b.scheduledTime ?? "")));
    return l.slice(0, f.limite).map(tacheLue);
  },
  async controlerCreation(userId, v) {
    let projectId = (v.projet as number) ?? null;
    let titreJalon: string | undefined;
    if (v.jalon != null) {
      const m = await jalonA(userId, v.jalon as number);
      if (!m) return `jalon #${v.jalon} introuvable.`;
      if (projectId != null && m.projectId !== projectId) return `le jalon #${v.jalon} n'est pas dans le projet #${projectId}.`;
      projectId = m.projectId;
      titreJalon = m.title;
    }
    const r = await controlerTache(userId, { projectId, milestoneId: (v.jalon as number) ?? null, scheduledDate: (v.jour as string) ?? null });
    return r ? refusTache(r, v, titreJalon) : null;
  },
  async creer(userId, v) {
    const jal = v.jalon != null ? await jalonA(userId, v.jalon as number) : null;
    const donnees: Valeurs = {
      title: v.titre, type: "planning", category: "planning", priority: v.priorite ?? 3, source: "manual",
      projectId: v.projet ?? jal?.projectId ?? null, milestoneId: v.jalon ?? null, description: v.description ?? null,
    };
    if (v.jour != null) donnees.scheduledDate = v.jour;
    if (v.heure != null) {
      donnees.scheduledTime = v.heure;
      donnees.scheduledEndTime = resolveScheduledEndTime(v.heure as string, (v.duree as number) ?? null);
    }
    if (v.duree != null) donnees.estimatedDuration = v.duree;
    const r = await creerTache(userId, donnees);
    if (!r.ok) throw new Error(refusTache(r, v));
    const t = r.tache as any;
    return fait([{ table: "tasks", id: t.id, avant: null, apres: { title: t.title, scheduledDate: t.scheduledDate ?? null, scheduledTime: t.scheduledTime ?? null, completed: !!t.completed } }],
      t.title, `tâche #${t.id} « ${t.title} » · ${quand(t.scheduledDate, t.scheduledTime)}`);
  },
  async controlerModification(userId, id, v) {
    const t = await storage.getTask(id);
    if (!t || t.userId !== userId) return `tâche #${id} introuvable.`;
    if (t.archivedAt) return "elle est archivée : restaure-la d'abord.";
    if (v.heure != null && v.jour == null && !t.scheduledDate) return "une heure demande un jour (elle n'en a pas).";
    if (typeof v.jour === "string" && !estTachePerso({ ...t, scheduledDate: v.jour } as any)) {
      const r = await refusJourNonTravaille(userId, v.jour);
      if (r) return refusTache(r, v);
    }
    return null;
  },
  async modifier(userId, id, v) {
    const cols = versColonnes(v, COL_TACHE);
    const r = await modifierTache(userId, id, cols);
    if (!r.ok) throw new Error(refusTache(r, v));
    const cles = Object.keys(cols);
    if (["scheduledDate", "scheduledTime", "estimatedDuration"].some((k) => k in cols)) cles.push("scheduledDate", "scheduledTime", "scheduledEndTime");
    if ("completed" in cols) cles.push("completedAt");
    const uniques = Array.from(new Set(cles));
    const t = r.tache as any;
    const decalees = r.reportees?.length ? ` (${r.reportees.length} autre${r.reportees.length > 1 ? "s" : ""} tâche${r.reportees.length > 1 ? "s" : ""} décalée${r.reportees.length > 1 ? "s" : ""} par le rangement de la journée)` : "";
    return fait([{ table: "tasks", id, avant: extrait(r.avant, uniques), apres: extrait(t, uniques) }], t.title,
      `tâche #${id} « ${t.title} » : ${changements(r.avant, t, v, COL_TACHE)} · ${quand(t.scheduledDate, t.scheduledTime)}${decalees}`);
  },
  async controlerRangement(userId, id, geste) {
    const t = await storage.getTask(id);
    if (!t || t.userId !== userId) return `tâche #${id} introuvable.`;
    if (geste === "ranger" && t.archivedAt) return "déjà archivée.";
    if (geste === "restaurer" && !t.archivedAt) return "elle n'est pas archivée.";
    return null;
  },
  async ranger(userId, id) {
    const r = await archiverTache(userId, id);
    if (!r.ok) throw new Error("tâche introuvable");
    return fait([{ table: "tasks", id, avant: { archivedAt: null }, apres: { archivedAt: enJson(r.tache.archivedAt) } }], r.tache.title, `tâche #${id} « ${r.tache.title} » archivée`);
  },
  async restaurer(userId, id, maintenant) {
    const t = (await storage.getTask(id))!;
    await storage.updateTask(id, { archivedAt: null } as any);
    // Revenue dans le planning : le filet anti-chevauchement, comme tout chemin de replanification.
    if (t.scheduledDate && t.scheduledDate >= parisTodayString(maintenant)) {
      await storage.fixOverlappingTasks(userId, t.scheduledDate).catch((e: any) => console.error("[gestes] fixOverlappingTasks :", e?.message));
    }
    return fait([{ table: "tasks", id, avant: { archivedAt: enJson(t.archivedAt) }, apres: { archivedAt: null } }], t.title,
      `tâche #${id} « ${t.title} » sortie de l'archive · ${quand(t.scheduledDate, t.scheduledTime)}`);
  },
};

// ── Listes ─────────────────────────────────────────────────────────────────────────────

const COL_ELEMENT: Carte = { titre: "title", coche: "completed", ordre: "order" };

const liste: Adaptateur = {
  async lire(userId, f) {
    const l = filtrer(await storage.getTaskLists(userId, f.projet), f, (x) => [x.title]).slice(0, f.limite);
    const pleines = await Promise.all(l.map((x) => storage.getTaskList(x.id, userId)));
    return pleines.filter((x): x is NonNullable<typeof x> => !!x).map((x): Lu => ({
      id: x.id, titre: x.title, projet: x.projectId ?? null,
      elements: x.items.map((i) => ({ id: i.id, titre: i.title, coche: !!i.completed, ordre: i.order ?? 0 })),
    }));
  },
  async controlerCreation(userId, v) {
    return projetIntrouvable(userId, v.projet);
  },
  async creer(userId, v) {
    // Comme POST /api/task-lists.
    const l = await storage.createTaskList({ userId, title: v.titre as string, projectId: (v.projet as number) ?? null, listType: "checklist", createdByCompanion: true });
    const titres = (v.elements as string[] | undefined) ?? [];
    for (const [i, titre] of titres.entries()) await storage.createTaskListItem({ listId: l.id, title: titre, order: i });
    const pleine = await storage.getTaskList(l.id, userId);
    return fait([{ table: "task_lists", id: l.id, avant: null, apres: { title: l.title, elements: elementsDeListe(pleine?.items ?? []) } }], l.title,
      `liste #${l.id} « ${l.title} » créée (${titres.length} élément${titres.length > 1 ? "s" : ""})`);
  },
};

const elementListe: Adaptateur = {
  async lire(userId, f) {
    const listes = f.liste ? [f.liste] : (await storage.getTaskLists(userId)).map((x) => x.id);
    const items = (await Promise.all(listes.map((id) => storage.getTaskList(id, userId))))
      .flatMap((x) => (x ? x.items : []));
    return filtrer(items, f, (i) => [i.title]).slice(0, f.limite)
      .map((i): Lu => ({ id: i.id, liste: i.listId, titre: i.title, coche: !!i.completed, ordre: i.order ?? 0 }));
  },
  async controlerCreation(userId, v) {
    return (await storage.getTaskList(v.liste as number, userId)) ? null : `liste #${v.liste} introuvable.`;
  },
  async creer(userId, v) {
    const l = (await storage.getTaskList(v.liste as number, userId))!;
    const ordre = l.items.reduce((m, i) => Math.max(m, (i.order ?? 0) + 1), 0);
    const i = await storage.createTaskListItem({ listId: l.id, title: v.titre as string, order: ordre });
    return fait([{ table: "task_list_items", id: i.id, avant: null, apres: { title: i.title } }], i.title, `« ${i.title} » ajouté à la liste « ${l.title} » (#${i.id})`);
  },
  async controlerModification(userId, id) {
    return (await storage.getTaskListItem(id, userId)) ? null : `élément #${id} introuvable.`;
  },
  async modifier(userId, id, v) {
    const avant = await storage.getTaskListItem(id, userId);
    const cols = versColonnes(v, COL_ELEMENT);
    const i = await storage.updateTaskListItem(id, userId, cols as any);
    if (!i) throw new Error("élément introuvable");
    const cles = Object.keys(cols);
    return fait([{ table: "task_list_items", id, avant: extrait(avant, cles), apres: extrait(i, cles) }], i.title,
      `élément #${id} « ${i.title} » : ${changements(avant ?? {}, i, v, COL_ELEMENT)}`);
  },
};

// ── Note ───────────────────────────────────────────────────────────────────────────────

const COL_NOTE: Carte = { texte: "content", projet: "projectId" };
const RANGEE = "dismissed";

const note: Adaptateur = {
  async lire(userId, f) {
    let l = (await storage.getCaptureEntries(userId)).filter((n) => (f.ranges ? n.routingStatus === RANGEE : n.routingStatus !== RANGEE));
    if (f.projet) l = l.filter((n) => n.projectId === f.projet);
    return filtrer(l, f, (n) => [n.content]).slice(0, f.limite).map((n): Lu => ({
      id: n.id, texte: n.content, projet: n.projectId ?? null, rangee: n.routingStatus === RANGEE,
      le: n.createdAt ? parisTodayString(new Date(n.createdAt)) : null,
    }));
  },
  async controlerCreation(userId, v) {
    return projetIntrouvable(userId, v.projet);
  },
  async creer(userId, v) {
    // Comme la note de l'agent (creer_note) : dans la boîte de réception.
    const n = await storage.createCaptureEntry({
      userId, projectId: (v.projet as number) ?? null, content: v.texte as string,
      captureType: "note", classifiedType: "note", isProcessed: false, routingStatus: "inbox",
    } as any);
    return fait([{ table: "quick_capture_entries", id: n.id, avant: null, apres: { content: n.content, projectId: n.projectId ?? null, routingStatus: n.routingStatus } }],
      debut(n.content), `note #${n.id} créée`);
  },
  async controlerModification(userId, id, v) {
    if (!(await storage.getCaptureEntry(id, userId))) return `note #${id} introuvable.`;
    return projetIntrouvable(userId, v.projet);
  },
  async modifier(userId, id, v) {
    const avant = await storage.getCaptureEntry(id, userId);
    const cols = versColonnes(v, COL_NOTE);
    const n = await storage.updateCaptureEntry(id, userId, cols as any);
    if (!n) throw new Error("note introuvable");
    const cles = Object.keys(cols);
    return fait([{ table: "quick_capture_entries", id, avant: extrait(avant, cles), apres: extrait(n, cles) }], debut(n.content),
      `note #${id} : ${changements(avant ?? {}, n, v, COL_NOTE)}`);
  },
  async controlerRangement(userId, id, geste) {
    const n = await storage.getCaptureEntry(id, userId);
    if (!n) return `note #${id} introuvable.`;
    if (geste === "ranger" && n.routingStatus === RANGEE) return "déjà rangée.";
    if (geste === "restaurer" && n.routingStatus !== RANGEE) return "elle n'est pas rangée.";
    return null;
  },
  async ranger(userId, id) {
    const avant = (await storage.getCaptureEntry(id, userId))!;
    await storage.updateCaptureEntry(id, userId, { routingStatus: RANGEE } as any);
    return fait([{ table: "quick_capture_entries", id, avant: { routingStatus: avant.routingStatus ?? null }, apres: { routingStatus: RANGEE } }],
      debut(avant.content), `note #${id} rangée (hors de la boîte de réception, trouvable par la recherche)`);
  },
  async restaurer(userId, id) {
    const avant = (await storage.getCaptureEntry(id, userId))!;
    await storage.updateCaptureEntry(id, userId, { routingStatus: "inbox" } as any);
    return fait([{ table: "quick_capture_entries", id, avant: { routingStatus: RANGEE }, apres: { routingStatus: "inbox" } }],
      debut(avant.content), `note #${id} revenue dans la boîte de réception`);
  },
};

function debut(t: unknown): string {
  const s = String(t ?? "").replace(/\s+/g, " ").trim();
  return s.length > 50 ? `${s.slice(0, 50)}…` : s;
}

// ── Contenu de l'atelier ───────────────────────────────────────────────────────────────

const EN_COURS = ["posting", "uploading", "processing"];
const ETATS: Record<string, string> = { a_rediger: "à écrire", brouillon: "à relire", valide: "validé", publie: "publié" };

function contenuLu(p: Record<string, any>, entier: boolean): Lu {
  const q = p.scheduledFor ? jourHeureParis(new Date(p.scheduledFor)) : null;
  return {
    id: p.id, projet: p.projectId ?? null, reseau: p.platform ?? null, format: p.postFormat ?? null,
    jour: q?.jour ?? null, heure: q?.heure ?? null, titre: p.title ?? null, texte: entier ? p.body ?? null : tronque(p.body, 600),
    premier_commentaire: p.premierCommentaire ?? null, campagne: p.campaignId ?? null,
    etat: ETATS[etatPost(p as any)] ?? etatPost(p as any), programme: p.autoPost === true, range: !!p.supprimeLe,
  };
}

const COL_CONTENU: Carte = { titre: "title", texte: "body", format: "postFormat", premier_commentaire: "premierCommentaire", campagne: "campaignId" };

const contenu: Adaptateur = {
  async lire(userId, f, maintenant) {
    let l: any[];
    if (f.ids?.length) l = (await Promise.all(f.ids.map((id) => storage.getContentByIdMemeSupprime(id, userId)))).filter(Boolean);
    else if (f.ranges) l = await storage.getCorbeille(userId, dateCorbeilleLimite(maintenant));
    else l = await storage.getContent(userId, 500, f.projet);
    if (f.projet) l = l.filter((p) => p.projectId === f.projet);
    if (!f.ids?.length && !f.ranges) {
      const depuis = f.depuis ?? parisTodayString(maintenant);
      l = l.filter((p) => {
        if (!p.scheduledFor) return !f.depuis && !f.jusqua;
        const jour = jourHeureParis(new Date(p.scheduledFor)).jour;
        return jour >= depuis && (!f.jusqua || jour <= f.jusqua);
      });
    }
    l = filtrer(l, { ...f, ids: undefined }, (p) => [p.title, p.body]);
    l.sort((a, b) => (a.scheduledFor ? new Date(a.scheduledFor).getTime() : Infinity) - (b.scheduledFor ? new Date(b.scheduledFor).getTime() : Infinity));
    return l.slice(0, f.limite).map((p) => contenuLu(p, !!f.ids?.length));
  },
  async controlerModification(userId, id, v) {
    const p = await storage.getContentByIdMemeSupprime(id, userId);
    if (!p) return `contenu #${id} introuvable.`;
    if (p.supprimeLe) return "il est dans la corbeille : restaure-le d'abord.";
    if (estExterne(p)) return "écrit hors de Naya (Metricool) : il se modifie là-bas.";
    if (etatPost(p as any) === "publie") return "publié : il est en lecture seule.";
    if (EN_COURS.includes(String(p.postStatus ?? "")) || !postModifiable(p.postStatus)) return "en cours de publication : il est en lecture seule.";
    if ((v.heure != null) !== (v.jour != null) && !p.scheduledFor) return "il n'a pas encore de date : donne le jour et l'heure.";
    const format = (v.format as string) ?? p.postFormat;
    if (typeof v.texte === "string" && v.texte.length > texteMax(format)) return `le texte dépasse ${texteMax(format)} caractères pour ce format.`;
    if (v.campagne != null && !(await storage.getCampaign(v.campagne as number, userId))) return `campagne #${v.campagne} introuvable.`;
    return null;
  },
  async modifier(userId, id, v) {
    const original = (await storage.getContentById(id, userId))!;
    let post = original;
    let devalide = false;
    // Validé ou programmé : dévalidé d'abord, comme dans l'atelier (il ne part plus seul ; elle le revalide).
    if (etatPost(original as any) === "valide") {
      const { depsValidation } = await import("../atelier/deps");
      const r = await devaliderPost(depsValidation, userId, id);
      if (r.statut !== "brouillon") throw new Error(`dévalidation impossible (${r.statut})`);
      await historiquePost(userId, id, "devalide", { par: "claude" });
      devalide = true;
      post = (await storage.getContentById(id, userId))!;
    }
    const modifs: Record<string, unknown> = { body: v.texte, title: v.titre, postFormat: v.format, premierCommentaire: v.premier_commentaire };
    if (v.jour != null || v.heure != null) {
      const actuel = post.scheduledFor ? jourHeureParis(new Date(post.scheduledFor)) : null;
      modifs.scheduledFor = parisWallClockToInstant((v.jour as string) ?? actuel!.jour, (v.heure as string) ?? actuel!.heure).toISOString();
    }
    for (const k of Object.keys(modifs)) if (modifs[k] === undefined) delete modifs[k];
    const patch = lireModifications(modifs as any, (v.format as string) ?? post.postFormat);
    if (!patch) throw new Error("modification refusée par l'atelier");
    if ("campagne" in v) patch.campaignId = v.campagne;
    if (!(await enregistrerPost(userId, post, patch))) throw new Error("validé entre-temps");
    const apres = (await storage.getContentById(id, userId))!;
    const cles = Array.from(new Set([...Object.keys(patch).filter((k) => k !== "consigne"), "autoPost", "contentStatus"]));
    const titre = apres.title ?? `contenu ${id}`;
    const quoi = Object.keys(v).join(", ");
    return fait([{ table: "content", id, avant: extrait(original, cles), apres: extrait(apres, cles) }], titre,
      `contenu #${id} « ${titre} » : ${quoi} modifié${Object.keys(v).length > 1 ? "s" : ""}${devalide ? " — il était validé : il revient « à relire » et ne partira pas avant qu'elle le revalide dans l'atelier" : ""}`);
  },
  async controlerRangement(userId, id, geste) {
    const p = await storage.getContentByIdMemeSupprime(id, userId);
    if (!p) return `contenu #${id} introuvable.`;
    if (estExterne(p)) return "écrit hors de Naya (Metricool) : sa corbeille suit Metricool.";
    if (geste === "restaurer") return p.supprimeLe ? null : "il n'est pas dans la corbeille.";
    if (p.supprimeLe) return "déjà dans la corbeille.";
    if (etatPost(p as any) === "publie") return "publié : il est en lecture seule.";
    if (EN_COURS.includes(String(p.postStatus ?? ""))) return "en cours de publication.";
    return null;
  },
  async ranger(userId, id) {
    const p = (await storage.getContentById(id, userId))!;
    if (!(await storage.mettreALaCorbeille(id, userId))) throw new Error("publication en cours");
    await historiquePost(userId, id, "supprime", { etaitProgramme: p.autoPost === true, par: "claude" });
    const apres = await storage.getContentByIdMemeSupprime(id, userId);
    const titre = p.title ?? `contenu ${id}`;
    return fait([{ table: "content", id, avant: { supprimeLe: null }, apres: { supprimeLe: enJson(apres?.supprimeLe) } }], titre,
      `contenu #${id} « ${titre} » mis à la corbeille (30 jours, restaurable)${p.autoPost ? " — il était programmé : il ne partira pas" : ""}`);
  },
  async restaurer(userId, id) {
    const p = (await storage.getContentByIdMemeSupprime(id, userId))!;
    if (!(await storage.restaurerContenu(id, userId))) throw new Error("pas dans la corbeille");
    await historiquePost(userId, id, "restaure", { par: "claude" });
    const titre = p.title ?? `contenu ${id}`;
    return fait([{ table: "content", id, avant: { supprimeLe: enJson(p.supprimeLe) }, apres: { supprimeLe: null } }], titre,
      `contenu #${id} « ${titre} » sorti de la corbeille (non validé : elle le valide dans l'atelier)`);
  },
};

// ── Campagne de contenu ────────────────────────────────────────────────────────────────

const COL_CAMPAGNE: Carte = {
  nom: "name", objectif: "objective", projet: "projectId", message: "coreMessage", audience: "targetAudience", debut: "startDate", fin: "endDate",
};

function datesInversees(debutJ: unknown, finJ: unknown): string | null {
  return typeof debutJ === "string" && typeof finJ === "string" && finJ < debutJ ? "la fin est avant le début." : null;
}

const campagne: Adaptateur = {
  async lire(userId, f) {
    const l = filtrer(await storage.getCampaigns(userId, f.projet), f, (c) => [c.name, c.objective, c.coreMessage]);
    return l.slice(0, f.limite).map((c): Lu => ({ id: c.id, ...versChamps(c, COL_CAMPAGNE), statut: c.status ?? null }));
  },
  async controlerCreation(userId, v) {
    return (await projetIntrouvable(userId, v.projet)) ?? datesInversees(v.debut, v.fin);
  },
  async creer(userId, v) {
    // Comme POST /api/campaigns, en brouillon : rien n'est généré.
    const c = await storage.createCampaign({ ...versColonnes(v, COL_CAMPAGNE), userId, status: "draft" } as any);
    return fait([{ table: "campaigns", id: c.id, avant: null, apres: { name: c.name } }], c.name,
      `campagne #${c.id} « ${c.name} » créée, en brouillon (rien n'est généré : ses contenus, c'est toi qui les apportes)`);
  },
  async controlerModification(userId, id, v) {
    const c = await storage.getCampaign(id, userId);
    if (!c) return `campagne #${id} introuvable.`;
    return datesInversees("debut" in v ? v.debut : c.startDate, "fin" in v ? v.fin : c.endDate);
  },
  async modifier(userId, id, v) {
    const avant = await storage.getCampaign(id, userId);
    const cols = versColonnes(v, COL_CAMPAGNE);
    const c = await storage.updateCampaign(id, userId, cols as any);
    if (!c) throw new Error("campagne introuvable");
    const cles = Object.keys(cols);
    return fait([{ table: "campaigns", id, avant: extrait(avant, cles), apres: extrait(c, cles) }], c.name,
      `campagne #${id} « ${c.name} » : ${changements(avant ?? {}, c, v, COL_CAMPAGNE)}`);
  },
};

// ── Assemblage ─────────────────────────────────────────────────────────────────────────

const ADAPTATEURS: Record<NomElement, Adaptateur> = {
  projet, objectif, jalon, tache, liste, element_liste: elementListe, note, contenu, campagne,
};

export const depsGestes: DepsGestes = {
  adaptateurs: ADAPTATEURS,
  async journaliser(userId, outil, resume, lignes) {
    return (await depot.ajouterAction(userId, outil, resume, lignes)).id;
  },
  remettre: remettreLignes,
};
