// Le parcours (spec 2026-12-16-parcours-connectes) : un seul langage pour ce qui est sorti, ce qui va
// sortir et ce qui reste à faire, quel que soit le module (post, message, réaction, réponse, étape).
// PUR : aucune base, aucune horloge implicite. Les textes sont des codes, l'écran les traduit.
import { lundiDe, plusJours, lienAtelier, etatPost } from "./atelier";
import { estExterne } from "./posts-externes";
import { limiteDeRetard, storyDuJour } from "./stories-du-jour";

export type GenrePoint = "post" | "message" | "reaction" | "reponse" | "etape";
/** `passe` : la date est passée et rien n'est parti (un post ni publié ni validé à temps). */
export type EtatPoint = "fait" | "prevu" | "a_toi" | "passe";
export type Reste = "ecrire" | "relire" | "tourner" | "monter";

export interface PointParcours {
  cle: string;
  jour: string;
  heure: string | null;
  genre: GenrePoint;
  etat: EtatPoint;
  titre: string;
  reseau: string | null;
  format: string | null;
  /** Messages d'un même jour regroupés ; 1 pour tout le reste. */
  nombre: number;
  projectId: number | null;
  projet: string | null;
  campagneId: number | null;
  reste: Reste | null;
  externe: boolean;
  /** Une story dont l'heure est passée, pas sortie, encore dans sa journée : « à sortir aujourd'hui ». */
  duJour?: boolean;
  /** Le même sujet repris sur un autre réseau : il ne compte pas dans le rythme. */
  decline: boolean;
  lien: string | null;
}

export interface PostSource {
  id: number; title?: string | null; consigne?: string | null; platform: string; postFormat?: string | null;
  scheduledFor: Date | string | null; publishedAt?: Date | string | null; postStatus?: string | null; contentStatus?: string | null;
  autoPost?: boolean | null; campaignId?: number | null; projectId?: number | null; body?: string | null;
  tendanceProjetId?: number | null; essaiId?: number | null; salonId?: number | null; origine?: string | null; sourceId?: number | null;
  tourner?: { completed: boolean } | null; monter?: { completed: boolean } | null;
}

const TZ = "Europe/Paris";
const fmtJour = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
const fmtHeure = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const jourDe = (v: Date | string) => fmtJour.format(new Date(v));
export const heureDe = (v: Date | string) => fmtHeure.format(new Date(v));

const HEURE_MS = 3_600_000;
/** Un post part dans les minutes qui suivent son heure ; un post Metricool est relu trois fois par jour. */
const GRACE_NAYA = HEURE_MS;
const GRACE_EXTERNE = 24 * HEURE_MS;

export function pointDePost(p: PostSource, maintenant: Date, projet: string | null = null): PointParcours | null {
  const etat = etatPost(p as any);
  const externe = estExterne(p);
  const quand = etat === "publie" ? p.publishedAt ?? p.scheduledFor : p.scheduledFor;
  if (!quand) return null;
  const instant = new Date(quand).getTime();
  const tournage = p.tourner != null && !p.tourner.completed;
  const montage = p.monter != null && !p.monter.completed;
  const pret = externe || (etat === "valide" && !tournage && !montage);
  // Une story garde sa journée (jusqu'à minuit, Paris) : elle n'est « pas sortie » qu'après.
  const depasse = (limiteDeRetard({ postFormat: p.postFormat, scheduledFor: new Date(instant) }, externe ? GRACE_EXTERNE : GRACE_NAYA) ?? Infinity) <= maintenant.getTime();
  const e: EtatPoint = etat === "publie" ? "fait" : depasse ? "passe" : pret ? "prevu" : "a_toi";
  const jour = jourDe(quand);
  return {
    cle: `post|${p.id}`, jour, heure: heureDe(quand), genre: "post", etat: e,
    titre: (p.title ?? "").trim() || (p.consigne ?? "").trim(),
    reseau: p.platform, format: p.postFormat ?? null, nombre: 1,
    projectId: p.projectId ?? null, projet, campagneId: p.campaignId ?? null,
    reste: e === "fait" || pret ? null : tournage ? "tourner" : montage ? "monter" : etat === "brouillon" ? "relire" : "ecrire",
    externe, decline: p.sourceId != null,
    duJour: e !== "fait" && storyDuJour({ postFormat: p.postFormat, scheduledFor: p.scheduledFor, publishedAt: p.publishedAt, postStatus: p.postStatus }, maintenant),
    // Un post suivi depuis Metricool ne s'ouvre pas dans l'éditeur : sa semaine, sans le post.
    lien: p.scheduledFor ? `${lienAtelier(lundiDe(jourDe(p.scheduledFor)))}${externe ? "" : `&post=${p.id}`}` : null,
  };
}

export interface MessageSource { le: Date | string; canal: string; envoye: boolean; campagneId: number | null; projectId: number | null }

/** Les messages de prospection, regroupés par jour, campagne, canal et état (« 8 invitations parties »). */
export function pointsDeMessages(messages: MessageSource[], noms: { campagne: (id: number) => string | null; projet: (id: number) => string | null }): PointParcours[] {
  const groupes = new Map<string, PointParcours>();
  for (const m of messages) {
    const jour = jourDe(m.le);
    const cle = `message|${jour}|${m.campagneId ?? 0}|${m.canal}|${m.envoye ? "fait" : "prevu"}`;
    const deja = groupes.get(cle);
    if (deja) { deja.nombre++; continue; }
    groupes.set(cle, {
      cle, jour, heure: null, genre: "message", etat: m.envoye ? "fait" : "prevu",
      titre: (m.campagneId != null ? noms.campagne(m.campagneId) : null) ?? "", reseau: m.canal, format: null, nombre: 1,
      projectId: m.projectId, projet: m.projectId != null ? noms.projet(m.projectId) : null, campagneId: m.campagneId,
      reste: null, externe: false, decline: false, lien: m.campagneId != null ? `/outreach/campaigns/${m.campagneId}` : "/outreach",
    });
  }
  return Array.from(groupes.values());
}

const RANG_GENRE: Record<GenrePoint, number> = { etape: 0, post: 1, message: 2, reaction: 3, reponse: 4 };
export const ordreDesPoints = (a: PointParcours, b: PointParcours) =>
  a.jour.localeCompare(b.jour) || (a.heure ?? "99").localeCompare(b.heure ?? "99") || RANG_GENRE[a.genre] - RANG_GENRE[b.genre] || a.cle.localeCompare(b.cle);

/**
 * Le même sujet sorti le même jour sur plusieurs réseaux : une seule ligne (« LinkedIn, Instagram »).
 * Seulement pour ce qui est déjà sorti : un post encore à travailler garde sa ligne, il s'ouvre.
 */
export function regrouperSortis(points: PointParcours[]): (PointParcours & { reseaux: string[] })[] {
  const lignes: (PointParcours & { reseaux: string[] })[] = [];
  for (const p of points) {
    const meme = p.genre === "post" && p.etat === "fait" && p.titre
      ? lignes.find((x) => x.genre === "post" && x.etat === "fait" && x.jour === p.jour && x.projectId === p.projectId && x.titre === p.titre) : undefined;
    if (meme) { if (p.reseau && !meme.reseaux.includes(p.reseau)) meme.reseaux.push(p.reseau); } else lignes.push({ ...p, reseaux: p.reseau ? [p.reseau] : [] });
  }
  return lignes;
}

export const joursDe = (lundi: string) => Array.from({ length: 7 }, (_, i) => plusJours(lundi, i));

// ── Les sujets du plan, pas encore écrits ───────────────────────────────────────────────────

/** Un sujet prévu dans le plan d'une campagne, pas encore devenu un post. `lundi` : sa semaine. */
export interface SujetPrevu { cle: string; lundi: string; titre: string; reseau: string; format: string; campagneId: number; campagne: string; projectId: number }

// ── Pourquoi c'est vide ─────────────────────────────────────────────────────────────────────

export interface CampagneVue {
  id: number; nom: string; projectId: number | null; statut: string; debut: string | null; fin: string | null;
}
export interface ProjetVue { id: number; nom: string; budget: { habituel: number; max: number } | null }

export const CODES_VIDES = [
  "semaine_passee", "aucune_campagne", "campagne_brouillon", "campagne_en_pause", "campagne_finie", "campagne_a_venir",
  "sans_budget", "budget_zero", "rythme_tenu", "ecrit_demain", "ecrit_le", "sujets_reportes", "sans_sujet",
] as const;
export type CodeVide = (typeof CODES_VIDES)[number];

export interface RaisonVide {
  projectId: number; projet: string;
  /** Déjà sortis cette semaine : « plus rien » ne veut pas dire « rien ». */
  dejaSortis: number;
  prochain: PointParcours | null;
  code: CodeVide;
  params: { campagne?: string; jour?: string; n?: number; rythme?: number };
  lien: string | null;
}

export const lienCampagne = (projectId: number | null, campagneId?: number | null) =>
  `/campaigns${projectId != null ? `?projet=${projectId}${campagneId != null ? `&campagne=${campagneId}` : ""}` : ""}`;

const joursDepuisLundi = (jour: string) => (new Date(`${jour}T12:00:00Z`).getUTCDay() + 6) % 7;

/**
 * Pourquoi ce projet n'a plus rien à sortir la semaine `lundi`. La première cause vraie, dans l'ordre
 * où elle se règle. `sujets` : les sujets pas encore écrits du projet, toutes semaines confondues.
 */
export function raisonDuVide(
  p: ProjetVue, campagnes: CampagneVue[], sujets: SujetPrevu[],
  o: { lundi: string; aujourdhui: string; budgetActif: boolean; /** Contenus sortis, sans leurs déclinaisons. */ dejaSortis?: number },
): Pick<RaisonVide, "code" | "params" | "lien"> {
  const { lundi, aujourdhui, dejaSortis = 0 } = o;
  const dimanche = plusJours(lundi, 6);
  const courante = lundiDe(aujourdhui);
  if (dimanche < aujourdhui) return { code: "semaine_passee", params: {}, lien: null };
  const siennes = campagnes.filter((c) => c.projectId === p.id);
  const actives = siennes.filter((c) => c.statut === "active" && c.debut);
  const enCours = actives.filter((c) => c.debut! <= dimanche && (!c.fin || c.fin >= lundi));
  if (enCours.length === 0) {
    const parDebut = (a: CampagneVue, b: CampagneVue) => (a.debut ?? "9999").localeCompare(b.debut ?? "9999");
    const aVenir = actives.filter((c) => c.debut! > dimanche).sort(parDebut)[0];
    if (aVenir) return { code: "campagne_a_venir", params: { campagne: aVenir.nom, jour: aVenir.debut! }, lien: lienCampagne(p.id, aVenir.id) };
    const brouillon = siennes.filter((c) => c.statut === "draft" && (!c.fin || c.fin >= aujourdhui)).sort(parDebut)[0];
    if (brouillon) return { code: "campagne_brouillon", params: { campagne: brouillon.nom }, lien: lienCampagne(p.id, brouillon.id) };
    const pause = siennes.find((c) => c.statut === "paused");
    if (pause) return { code: "campagne_en_pause", params: { campagne: pause.nom }, lien: lienCampagne(p.id, pause.id) };
    const finie = [...actives].filter((c) => c.fin).sort((a, b) => b.fin!.localeCompare(a.fin!))[0];
    if (finie) return { code: "campagne_finie", params: { campagne: finie.nom, jour: finie.fin! }, lien: lienCampagne(p.id, finie.id) };
    return { code: "aucune_campagne", params: {}, lien: lienCampagne(p.id) };
  }
  if (o.budgetActif && !p.budget) return { code: "sans_budget", params: {}, lien: lienCampagne(p.id) };
  if (o.budgetActif && p.budget && p.budget.max === 0) return { code: "budget_zero", params: {}, lien: lienCampagne(p.id) };

  const ids = new Set(enCours.map((c) => c.id));
  // Un sujet non placé reste candidat deux semaines (rattrapage) : ils comptent avec ceux de la semaine.
  const n = sujets.filter((s) => ids.has(s.campagneId) && s.lundi <= lundi && s.lundi >= plusJours(lundi, -14)).length;
  // Tout est sorti et le rythme choisi est atteint : il n'y a pas de problème, seulement une bonne nouvelle.
  if (o.budgetActif && p.budget && p.budget.habituel > 0 && dejaSortis >= p.budget.habituel) {
    return { code: "rythme_tenu", params: { rythme: p.budget.habituel, n }, lien: null };
  }
  if (n === 0) return { code: "sans_sujet", params: { campagne: enCours[0].nom }, lien: lienCampagne(p.id, enCours[0].id) };
  const rang = joursDepuisLundi(aujourdhui);
  if (lundi === courante) {
    // Le rattrapage (lundi → mercredi) ne touche qu'une semaine encore sans aucun contenu.
    return rang <= 1 && dejaSortis === 0 ? { code: "ecrit_demain", params: { n }, lien: null } : { code: "sujets_reportes", params: { n }, lien: null };
  }
  const jeudi = plusJours(lundi, -4);
  return jeudi <= aujourdhui ? { code: "ecrit_demain", params: { n }, lien: null } : { code: "ecrit_le", params: { n, jour: jeudi }, lien: null };
}

/** Les projets qui n'ont plus rien à sortir cette semaine, et pourquoi. */
export function videsDeLaSemaine(
  projets: ProjetVue[], campagnes: CampagneVue[], sujets: SujetPrevu[], points: PointParcours[],
  o: { lundi: string; aujourdhui: string; budgetActif: boolean },
): RaisonVide[] {
  const dimanche = plusJours(o.lundi, 6);
  const posts = points.filter((x) => x.genre === "post");
  const res: RaisonVide[] = [];
  for (const p of projets) {
    const siens = posts.filter((x) => x.projectId === p.id);
    const semaine = siens.filter((x) => x.jour >= o.lundi && x.jour <= dimanche);
    if (semaine.some((x) => x.etat === "prevu" || x.etat === "a_toi" || x.etat === "passe")) continue;
    const sortis = semaine.filter((x) => x.etat === "fait");
    const dejaSortis = sortis.length;
    if (dimanche < o.aujourdhui && dejaSortis > 0) continue; // une semaine passée avec des posts n'a rien à expliquer
    const prochain = siens.filter((x) => x.jour > dimanche && x.jour >= o.aujourdhui && x.etat !== "fait").sort(ordreDesPoints)[0] ?? null;
    res.push({ projectId: p.id, projet: p.nom, dejaSortis, prochain, ...raisonDuVide(p, campagnes, sujets, { ...o, dejaSortis: sortis.filter((x) => !x.decline).length }) });
  }
  return res;
}

// ── Ce que Naya voit venir ──────────────────────────────────────────────────────────────────

/** Du plus urgent au moins urgent : c'est l'ordre d'affichage. */
export const CODES_ALERTES = [
  "reponse", "signe_a_accueillir", "reaction", "post_passe", "post_a_finir", "echeance", "messages_a_valider", "valides_sans_envoi",
  "campagne_finie", "messages_sans_post", "campagne_finit", "semaine_sans_sujet", "surcharge", "sans_reponse",
] as const;
export type CodeAlerte = (typeof CODES_ALERTES)[number];

export interface Alerte {
  /** Stable d'un jour à l'autre : « masquer » retient cette clé. */
  cle: string;
  code: CodeAlerte;
  params: Record<string, string | number>;
  lien: string;
  projectId: number | null;
  campagneId: number | null;
}

export interface ProspectionVue {
  campagneId: number; nom: string; projectId: number | null; active: boolean;
  aValider: number; prets: number; enCours: number; ontRepondu: number; envoiOuvert: boolean;
}
export interface ReactionVue { leadId: number; nom: string; reaction: string; idee: string | null; le: string; projectId: number | null; campagneId: number | null; aRepondu: boolean }
export interface ReponseVue { conversationId: number; nom: string; projectId: number | null; campagneId: number | null }
/** Un prospect signé dont Naya a préparé la suite, pas encore validée. */
export interface SigneVu { leadId: number; nom: string; projectId: number | null; campagneId: number | null }
export type RisqueVu =
  | { genre: "echeance"; tacheId: number; titre: string; echeance: string; jour: string }
  | { genre: "surcharge"; jour: string; occupeMin: number; capaciteMin: number };

export interface EntreeAlertes {
  aujourdhui: string;
  points: PointParcours[];
  campagnes: CampagneVue[];
  sujets: SujetPrevu[];
  prospection: ProspectionVue[];
  reactions: ReactionVue[];
  reponses: ReponseVue[];
  signes: SigneVu[];
  /** Par prospection : combien de séquences finies sans réponse attendent une décision. */
  aDecider: ReadonlyMap<number, number>;
  risques: RisqueVu[];
  /** Projets dont les posts s'écrivent semaine après semaine : seuls ceux-là ont une « semaine sans sujet ». */
  projetsAvecBudget: Set<number>;
}

/** Une réaction est un signal chaud : passé une semaine, l'écrire n'a plus de sens. */
const REACTION_JOURS = 7;
const POST_BIENTOT_JOURS = 3;
const FIN_PROCHE_JOURS = 14;
const SEMAINES_DEVANT = 3;

export function alertes(e: EntreeAlertes): Alerte[] {
  const a: Alerte[] = [];
  const { aujourdhui } = e;
  const posts = e.points.filter((p) => p.genre === "post").sort(ordreDesPoints);

  for (const r of e.reponses) {
    a.push({ cle: `reponse|${r.conversationId}`, code: "reponse", params: { nom: r.nom }, lien: `/outreach?onglet=reponses&conversation=${r.conversationId}`, projectId: r.projectId, campagneId: r.campagneId });
  }
  for (const s of e.signes) {
    a.push({ cle: `signe|${s.leadId}`, code: "signe_a_accueillir", params: { nom: s.nom }, lien: `/outreach?lead=${s.leadId}`, projectId: s.projectId, campagneId: s.campagneId });
  }
  // La même personne le même jour sur deux réseaux : un seul signal, son commentaire s'il y en a un.
  const vues = new Set<string>();
  for (const r of [...e.reactions].sort((x, y) => Number(y.reaction === "commentaire") - Number(x.reaction === "commentaire"))) {
    const cle = `reaction|${r.leadId}|${jourDe(r.le)}`;
    if (r.aRepondu || vues.has(cle) || jourDe(r.le) < plusJours(aujourdhui, -REACTION_JOURS)) continue;
    vues.add(cle);
    a.push({
      cle, code: "reaction",
      params: { nom: r.nom, reaction: r.reaction, idee: r.idee ?? "", jour: jourDe(r.le) },
      lien: r.campagneId != null ? `/outreach/campaigns/${r.campagneId}?onglet=prospects&ids=${r.leadId}` : "/outreach", projectId: r.projectId, campagneId: r.campagneId,
    });
  }
  for (const p of posts) {
    if (p.etat === "passe" && p.jour >= plusJours(aujourdhui, -REACTION_JOURS)) {
      a.push({ cle: p.cle, code: "post_passe", params: { titre: p.titre, jour: p.jour }, lien: p.lien ?? "/atelier", projectId: p.projectId, campagneId: p.campagneId });
    }
    if (p.etat === "a_toi" && p.jour <= plusJours(aujourdhui, POST_BIENTOT_JOURS)) {
      a.push({ cle: `${p.cle}|finir`, code: "post_a_finir", params: { titre: p.titre, jour: p.jour, reste: p.reste ?? "relire" }, lien: p.lien ?? "/atelier", projectId: p.projectId, campagneId: p.campagneId });
    }
  }
  for (const r of e.risques) {
    a.push(r.genre === "echeance"
      ? { cle: `echeance|${r.tacheId}`, code: "echeance", params: { titre: r.titre, echeance: r.echeance, jour: r.jour }, lien: `/planning?date=${r.jour}&taskId=${r.tacheId}`, projectId: null, campagneId: null }
      : { cle: `surcharge|${r.jour}`, code: "surcharge", params: { jour: r.jour, trop: r.occupeMin - r.capaciteMin }, lien: `/planning?date=${r.jour}`, projectId: null, campagneId: null });
  }
  for (const c of e.prospection) {
    const base = { projectId: c.projectId, campagneId: c.campagneId };
    const lien = `/outreach/campaigns/${c.campagneId}?onglet=prospects`;
    // Une séquence finie reste à décider même quand la campagne est en pause. Masquée, l'alerte revient la semaine suivante.
    const aDecider = e.aDecider.get(c.campagneId) ?? 0;
    if (aDecider > 0) a.push({ ...base, cle: `sans_reponse|${c.campagneId}|${lundiDe(aujourdhui)}`, code: "sans_reponse", params: { n: aDecider, campagne: c.nom }, lien: `${lien}&filtre=termines` });
    if (!c.active) continue; // en pause ou terminée : rien ne part, rien ne presse
    if (c.aValider > 0) a.push({ ...base, cle: `a_valider|${c.campagneId}`, code: "messages_a_valider", params: { n: c.aValider, campagne: c.nom }, lien: `${lien}&filtre=a_valider` });
    if (c.prets > 0 && !c.envoiOuvert) a.push({ ...base, cle: `prets|${c.campagneId}`, code: "valides_sans_envoi", params: { n: c.prets, campagne: c.nom }, lien: `${lien}&filtre=prets` });
  }

  // Des messages partent alors qu'aucun post ne sort la même semaine : un prospect contacté va voir le profil.
  const semainesMessages = new Map<string, PointParcours>();
  for (const m of e.points) {
    if (m.genre !== "message" || m.etat !== "prevu" || m.jour < aujourdhui || m.projectId == null) continue;
    const k = `${m.projectId}|${lundiDe(m.jour)}`;
    if (!semainesMessages.has(k)) semainesMessages.set(k, m);
  }
  for (const [k, m] of Array.from(semainesMessages)) {
    const lundi = k.split("|")[1];
    if (posts.some((p) => p.projectId === m.projectId && p.etat !== "passe" && lundiDe(p.jour) === lundi)) continue;
    a.push({ cle: `sans_post|${k}`, code: "messages_sans_post", params: { projet: m.projet ?? "", semaine: lundi }, lien: `${lienAtelier(lundi)}&projet=${m.projectId}`, projectId: m.projectId, campagneId: m.campagneId });
  }

  const actives = e.campagnes.filter((c) => c.statut === "active");
  for (const c of actives) {
    const suite = e.campagnes.some((x) => x.id !== c.id && x.projectId === c.projectId && (x.statut === "active" || x.statut === "draft")
      && (!x.fin || (c.fin != null && x.fin > c.fin)));
    if (c.fin && !suite) {
      const base = { projectId: c.projectId, campagneId: c.id, params: { campagne: c.nom, jour: c.fin }, lien: lienCampagne(c.projectId, c.id) };
      if (c.fin < aujourdhui) a.push({ ...base, cle: `finie|${c.id}`, code: "campagne_finie" });
      else if (c.fin <= plusJours(aujourdhui, FIN_PROCHE_JOURS)) a.push({ ...base, cle: `finit|${c.id}`, code: "campagne_finit" });
    }
    if (c.projectId == null || !e.projetsAvecBudget.has(c.projectId) || !c.debut) continue;
    for (let i = 1; i <= SEMAINES_DEVANT; i++) {
      const lundi = plusJours(lundiDe(aujourdhui), 7 * i);
      if (c.debut > plusJours(lundi, 6) || (c.fin && c.fin < lundi)) continue;
      const servie = posts.some((p) => p.projectId === c.projectId && lundiDe(p.jour) === lundi)
        || e.sujets.some((s) => s.projectId === c.projectId && s.lundi === lundi);
      if (servie) continue;
      const cle = `sans_sujet|${c.projectId}|${lundi}`;
      if (!a.some((x) => x.cle === cle)) a.push({ cle, code: "semaine_sans_sujet", params: { campagne: c.nom, semaine: lundi }, lien: lienCampagne(c.projectId, c.id), projectId: c.projectId, campagneId: c.id });
      break; // la première semaine vide suffit : la régler fait apparaître la suivante
    }
  }
  return a.map((x, i) => ({ x, i })).sort((u, v) => CODES_ALERTES.indexOf(u.x.code) - CODES_ALERTES.indexOf(v.x.code) || u.i - v.i).map(({ x }) => x);
}

// ── Le parcours de la cible d'une campagne ──────────────────────────────────────────────────

export interface TempsParcours {
  campagne: { id: number; nom: string; debut: string | null; fin: string | null; statut: string };
  decouvre: { sortis: number; aVenir: number; aFinir: number; sujets: number; prochain: PointParcours | null };
  reagit: { suivi: boolean; personnes: number; prospects: number };
  /** null : aucune prospection en cours. `reliee` faux : c'est celle du projet, pas celle de la campagne. */
  ecris: { prospectionId: number; nom: string; reliee: boolean; aValider: number; prets: number; enCours: number; partis: number; prochain: string | null } | null;
  repond: { repondu: number; aTraiter: number };
}

export interface ReponseParcours {
  actif: true;
  aujourdhui: string; du: string; au: string;
  points: PointParcours[];
  ensuite: PointParcours[];
  sujets: SujetPrevu[];
  vides: RaisonVide[];
  alertes: Alerte[];
  temps?: TempsParcours;
}
export type ParcoursLu = ReponseParcours | { actif: false };

/** Les trois prochains posts après `au` (ou après aujourd'hui pour une semaine passée). */
export function postsEnsuite(points: PointParcours[], au: string, aujourdhui: string, n = 3): PointParcours[] {
  return points.filter((p) => p.genre === "post" && p.jour > au && p.jour >= aujourdhui && p.etat !== "fait").sort(ordreDesPoints).slice(0, n);
}
