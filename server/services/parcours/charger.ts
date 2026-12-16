// Le parcours d'une période (spec 2026-12-16-parcours-connectes) : assemble ce que chaque module sait
// déjà. Lecture seule, aucun appel IA. Une lecture en panne retire son morceau, jamais l'écran.
import { plusJours, lundiDe } from "@shared/atelier";
import {
  alertes, joursDe, ordreDesPoints, pointDePost, pointsDeMessages, postsEnsuite, videsDeLaSemaine,
  type CampagneVue, type MessageSource, type PointParcours, type PostSource, type ProjetVue, type ProspectionVue,
  type ReactionVue, type ReponseParcours, type ReponseVue, type RisqueVu, type SigneVu, type SujetPrevu, type TempsParcours,
} from "@shared/parcours";
import { lundiDeLaPiece, sujetsNonEcrits, type PiecePlan } from "../campagne/budget/pieces";

export interface CampagneLue extends CampagneVue {
  contentPlan: PiecePlan[]; channels: unknown; prospectionId: number | null;
  /** Titres des posts déjà posés : leurs sujets sont écrits, même quand le plan ne porte pas la marque (campagne sans budget). */
  titresPrevus?: ReadonlySet<string>;
}
export interface EtapeLue { id: number; titre: string; statut: string; jour: string; projectId: number }
export interface ProspectionLue { campagnes: ProspectionVue[]; messages: MessageSource[] }
export interface PersonnesLues { suivi: boolean; personnes: number; prospects: number }

export interface DepsParcours {
  projets(userId: string): Promise<ProjetVue[]>;
  campagnes(userId: string): Promise<CampagneLue[]>;
  /** Posts prévus ou publiés entre deux jours, hors corbeille, avec leur tournage et leur montage. */
  posts(userId: string, du: string, au: string): Promise<PostSource[]>;
  /** Tous les posts d'une campagne, sans borne de date. */
  postsDeCampagne(userId: string, campagneId: number): Promise<PostSource[]>;
  prospection(userId: string, du: string, au: string, maintenant: Date): Promise<ProspectionLue>;
  /** Les étapes datées d'un projet (verrouillées comprises : elles sont « à venir », jamais des tâches). */
  etapes(userId: string, projectId: number): Promise<EtapeLue[]>;
  reactions(userId: string, depuis: string): Promise<ReactionVue[]>;
  reponses(userId: string): Promise<ReponseVue[]>;
  /** Les prospects signés dont la suite attend un accord. */
  signes(userId: string): Promise<SigneVu[]>;
  /** Par prospection : les séquences finies sans réponse dont la suite reste à décider. */
  suites(userId: string): Promise<ReadonlyMap<number, number>>;
  risques(userId: string, lundi: string, maintenant: Date): Promise<RisqueVu[]>;
  personnes(userId: string, projectId: number | null, depuis: string | null): Promise<PersonnesLues>;
  budgetActif(userId: string): boolean;
}

export interface DemandeParcours { du: string; au: string; projectId: number | null; campagneId: number | null }

/** Jusqu'où regarder devant pour « Ensuite » et les semaines à venir. */
const DEVANT_JOURS = 60;
const DERRIERE_JOURS = 7;

/** Les sujets du plan pas encore écrits, à la semaine où le plan les prévoit, dans les dates de la campagne. */
export function sujetsDesCampagnes(campagnes: CampagneLue[]): SujetPrevu[] {
  return campagnes.flatMap((c) => {
    if (c.statut !== "active" || !c.debut || c.projectId == null) return [];
    return sujetsNonEcrits(c).flatMap(({ piece, index }): SujetPrevu[] => {
      if (c.titresPrevus?.has(piece.angle)) return [];
      const lundi = lundiDeLaPiece(c.debut!, piece);
      if (c.fin && lundi > c.fin) return [];
      return [{ cle: `${c.id}|${index}`, lundi, titre: piece.angle, reseau: piece.platform, format: piece.format, campagneId: c.id, campagne: c.nom, projectId: c.projectId! }];
    });
  });
}

const ETATS_ETAPE: Record<string, PointParcours["etat"]> = { completed: "fait", locked: "prevu", unlocked: "a_toi", active: "a_toi" };

export function pointsDesEtapes(etapes: EtapeLue[], campagnes: CampagneVue[], aujourdhui: string, nomProjet: (id: number) => string | null): PointParcours[] {
  const base = (cle: string, jour: string, projectId: number | null): PointParcours => ({
    cle, jour, heure: null, genre: "etape", etat: "prevu", titre: "", reseau: null, format: null, nombre: 1,
    projectId, projet: projectId != null ? nomProjet(projectId) : null, campagneId: null, reste: null, externe: false, decline: false, lien: null,
  });
  const points: PointParcours[] = [];
  for (const e of etapes) {
    const etat = ETATS_ETAPE[e.statut];
    if (!etat) continue; // « skipped » : elle n'a pas eu lieu
    points.push({ ...base(`etape|${e.id}`, e.jour, e.projectId), etat, titre: e.titre, format: "jalon", lien: `/projects/${e.projectId}` });
  }
  for (const c of campagnes) {
    if (c.statut !== "active") continue;
    for (const [borne, jour] of [["debut", c.debut], ["fin", c.fin]] as const) {
      if (jour) points.push({ ...base(`campagne|${c.id}|${borne}`, jour, c.projectId), etat: jour < aujourdhui ? "fait" : "prevu", titre: c.nom, format: `campagne_${borne}`, campagneId: c.id });
    }
  }
  return points;
}

async function sauf<T>(quoi: string, lecture: Promise<T>, defaut: T): Promise<T> {
  try { return await lecture; } catch (e: any) { console.error(`[parcours] ${quoi} :`, e?.message ?? e); return defaut; }
}

export async function chargerParcours(userId: string, d: DemandeParcours, aujourdhui: string, maintenant: Date, deps: DepsParcours): Promise<ReponseParcours> {
  const lundiCourant = lundiDe(aujourdhui);
  const min = (a: string, b: string) => (a < b ? a : b);
  const max = (a: string, b: string) => (a > b ? a : b);
  const debut = min(d.du, plusJours(aujourdhui, -DERRIERE_JOURS));
  const fin = max(d.au, plusJours(aujourdhui, DEVANT_JOURS));

  // Les projets et les posts sont le cœur de l'écran : sans eux il n'y a rien à montrer, l'erreur remonte.
  const [projets, posts, campagnes, prospection, etapes, reactions, reponses, signes, aDecider, risquesA, risquesB] = await Promise.all([
    deps.projets(userId),
    deps.posts(userId, debut, fin),
    deps.campagnes(userId),
    sauf("prospection", deps.prospection(userId, debut, fin, maintenant), { campagnes: [], messages: [] } as ProspectionLue),
    d.projectId != null ? sauf("étapes", deps.etapes(userId, d.projectId), []) : [],
    sauf("réactions", deps.reactions(userId, plusJours(aujourdhui, -DERRIERE_JOURS)), []),
    sauf("réponses", deps.reponses(userId), []),
    sauf("clients à accueillir", deps.signes(userId), []),
    sauf("suites à décider", deps.suites(userId), new Map<number, number>()),
    sauf("risques", deps.risques(userId, lundiCourant, maintenant), []),
    sauf("risques", deps.risques(userId, plusJours(lundiCourant, 7), maintenant), []),
  ]);

  const nomProjet = (id: number) => projets.find((p) => p.id === id)?.nom ?? null;
  const nomProspection = (id: number) => prospection.campagnes.find((c) => c.campagneId === id)?.nom ?? null;
  const sujets = sujetsDesCampagnes(campagnes);
  const tous = [
    ...posts.flatMap((p) => pointDePost(p, maintenant, p.projectId != null ? nomProjet(p.projectId) : null) ?? []),
    ...pointsDeMessages(prospection.messages, { campagne: nomProspection, projet: nomProjet }),
    ...(d.projectId != null ? pointsDesEtapes(etapes, campagnes, aujourdhui, nomProjet) : []),
  ].sort(ordreDesPoints);

  const lie = d.campagneId != null ? campagnes.find((c) => c.id === d.campagneId)?.prospectionId ?? null : null;
  const garde = (p: { projectId: number | null; campagneId?: number | null; genre?: string }) =>
    (d.projectId == null || p.projectId === d.projectId)
    && (d.campagneId == null || (p.genre === "message" ? lie != null && p.campagneId === lie : p.campagneId === d.campagneId));
  const points = tous.filter(garde);

  // En cours, ou prête à lancer (un vieux brouillon dont les dates sont passées ne compte pas).
  const actives = new Set(campagnes.filter((c) => c.statut === "active" || (c.statut === "draft" && c.fin != null && c.fin >= aujourdhui)).map((c) => c.projectId));
  // Un projet sans campagne, sans budget et sans post n'est pas « vide » : il ne publie pas.
  const publient = projets.filter((p) => (d.projectId == null || p.id === d.projectId)
    && (p.budget || actives.has(p.id) || tous.some((x) => x.genre === "post" && x.projectId === p.id) || p.id === d.projectId));
  const toutesAlertes = alertes({
    aujourdhui, points: tous, campagnes, sujets, prospection: prospection.campagnes, reactions, reponses, signes, aDecider,
    risques: [...risquesA, ...risquesB],
    projetsAvecBudget: new Set(projets.filter((p) => p.budget).map((p) => p.id)),
  });

  // Une semaine demandée : la sienne. Le fil d'un projet, sur plusieurs semaines : celle d'aujourd'hui.
  const uneSemaine = joursDe(d.du)[6] === d.au;
  const lundiDesVides = d.campagneId != null ? null : uneSemaine ? d.du : d.projectId != null && d.du <= aujourdhui && aujourdhui <= d.au ? lundiCourant : null;

  const r: ReponseParcours = {
    actif: true, aujourdhui, du: d.du, au: d.au,
    points: points.filter((p) => p.jour >= d.du && p.jour <= d.au),
    ensuite: postsEnsuite(points, d.au, aujourdhui),
    sujets: sujets.filter((s) => garde(s) && s.lundi <= d.au && s.lundi >= lundiDe(d.du)),
    vides: lundiDesVides ? videsDeLaSemaine(publient, campagnes, sujets, tous, { lundi: lundiDesVides, aujourdhui, budgetActif: deps.budgetActif(userId) }) : [],
    alertes: toutesAlertes.filter((a) => (d.projectId == null || a.projectId === d.projectId || a.projectId == null)
      && (d.campagneId == null || a.campagneId === d.campagneId || (lie != null && a.campagneId === lie))),
  };
  if (d.campagneId != null) {
    const temps = await sauf("parcours de la cible", tempsDeLaCampagne(userId, d.campagneId, { campagnes, prospection, sujets, reponses }, aujourdhui, maintenant, deps), null);
    if (temps) r.temps = temps;
  }
  return r;
}

async function tempsDeLaCampagne(
  userId: string, campagneId: number,
  lu: { campagnes: CampagneLue[]; prospection: ProspectionLue; sujets: SujetPrevu[]; reponses: ReponseVue[] },
  aujourdhui: string, maintenant: Date, deps: DepsParcours,
): Promise<TempsParcours | null> {
  const c = lu.campagnes.find((x) => x.id === campagneId);
  if (!c) return null;
  const [posts, personnes] = await Promise.all([
    deps.postsDeCampagne(userId, campagneId),
    sauf("réactions de la campagne", deps.personnes(userId, c.projectId, c.debut), { suivi: false, personnes: 0, prospects: 0 }),
  ]);
  const points = posts.flatMap((p) => pointDePost(p, maintenant) ?? []).sort(ordreDesPoints);
  const n = (etat: PointParcours["etat"]) => points.filter((p) => p.etat === etat).length;
  // Pas de prospection reliée : celle du projet qui tourne le plus. On la montre, on ne la relie pas
  // (rejeter une campagne supprime les prospects de la prospection reliée).
  const reliee = c.prospectionId != null ? lu.prospection.campagnes.find((x) => x.campagneId === c.prospectionId) ?? null : null;
  const pros = reliee ?? lu.prospection.campagnes.filter((x) => x.active && c.projectId != null && x.projectId === c.projectId)
    .sort((a, b) => b.enCours - a.enCours || b.aValider - a.aValider)[0] ?? null;
  const messages = pros ? lu.prospection.messages.filter((m) => m.campagneId === pros.campagneId) : [];
  const aVenir = messages.filter((m) => !m.envoye).map((m) => new Date(m.le).toISOString()).sort();
  return {
    campagne: { id: c.id, nom: c.nom, debut: c.debut, fin: c.fin, statut: c.statut },
    decouvre: {
      sortis: n("fait"), aVenir: n("prevu"), aFinir: n("a_toi"),
      sujets: lu.sujets.filter((s) => s.campagneId === campagneId && s.lundi >= plusJours(lundiDe(aujourdhui), -14)).length,
      prochain: points.find((p) => p.etat === "prevu" || p.etat === "a_toi") ?? null,
    },
    reagit: personnes,
    ecris: pros ? {
      prospectionId: pros.campagneId, nom: pros.nom, reliee: reliee != null, aValider: pros.aValider, prets: pros.prets, enCours: pros.enCours,
      partis: messages.filter((m) => m.envoye).length, prochain: aVenir[0] ?? null,
    } : null,
    repond: { repondu: pros?.ontRepondu ?? 0, aTraiter: pros ? lu.reponses.filter((r) => r.campagneId === pros.campagneId).length : 0 },
  };
}
