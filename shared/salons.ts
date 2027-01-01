/**
 * Un salon (ou un voyage) annoncé dans la prospection : types et règles communes au serveur et à l'écran.
 * Spec 2026-12-28 « suivi des salons ». PUR. Les dates sont des AAAA-MM-JJ, heure de Paris.
 */
import type { EtatPost } from "./atelier";
import type { Brouillon, CanalSuite } from "./suites";

export type GenreSalon = "salon" | "voyage";
/** `propose` : attend son accord. `ecarte` : elle n'en veut pas, on ne le propose plus. */
export type StatutSalon = "propose" | "suivi" | "annule" | "ecarte";
/** Ce qu'un post fait autour du salon. `jour` et `apres` ne s'écrivent qu'avec ses notes. */
export type RoleSalon = "annonce" | "jour" | "apres";

export interface LignePost {
  cle: string; genre: "post"; role: RoleSalon;
  projetId: number; projet: string; reseau: string; format: string;
  jour: string; heure: string; titre: string; idee: string; langue: "en" | null;
  /** Le post en base : déjà prévu (`repris`), ou créé à la validation. */
  contentId: number | null; repris: boolean;
  /** Semaine déjà pleine : ce sujet pas encore écrit laisse sa place et passe au jour `vers`. */
  remplace: { id: number; titre: string; vers: string } | null;
  /** Déjà prévu avec un salon voisin : à lire, pas à valider. `aEcrire` : son texte parlera des deux. Jamais enregistré. */
  avec?: { salon: string; aEcrire: boolean };
}
/** Un jour de présence. `visite` : une tâche y est déjà posée, la journée n'est pas bloquée. */
export interface LigneJour { cle: string; genre: "jour"; jour: string; visite: { id: number; titre: string; heure: string | null } | null }
/** Le jour où ses messages aux marques rencontrées sont prêts à relire. */
export interface LigneMessages { cle: "messages"; genre: "messages"; jour: string; tacheId: number | null; repris: boolean; titre: string }
export type LigneSuite = LignePost | LigneJour | LigneMessages;
export interface Suite { lignes: LigneSuite[] }

/** Le jour a changé, ou elle n'y va plus. `anciens` : les jours annoncés jusque-là. */
export interface ChangementSalon {
  genre: "jour" | "annulation"; le: string; anciens: string[];
  /** Une annulation commencée et pas finie (une étape a échoué) : elle se reprend. */
  enCours?: true;
}
/** Une campagne dit maintenant un autre jour que la fiche suivie. */
export interface SignalSalon { jours: string[]; campagneId: number }

export type MomentSalon = "a_dater" | "a_valider" | "avant" | "jour" | "apres" | "annule" | "ecarte";

export interface VueRencontre {
  id: number | null; leadId: number | null; campagneId: number | null; nom: string; personne: string | null;
  vue: boolean; notes: string; photos: { id: number; url: string }[];
  /** Elle a reçu un message de sa part avant le salon. */
  prevenue: boolean;
  message: Brouillon | null; canal: CanalSuite | null; envoyeLe: string | null;
  /** Elle a demandé à ne plus recevoir de message : Naya ne lui écrit pas. */
  desinscrit: boolean;
}
export interface VuePostSalon { id: number; role: RoleSalon; titre: string; reseau: string; projet: string; jour: string | null; heure: string | null; etat: EtatPost;
  /** Son texte annonce encore un ancien jour, ou une venue annulée. */
  faux?: boolean;
  /** Posé avec ce salon voisin : il parle des deux. */
  avec?: string }
/** GET /api/salons/:id */
export interface VueSalon {
  id: number; nom: string; genre: GenreSalon; lieu: string | null; debut: string; fin: string; jours: string[];
  statut: StatutSalon; moment: MomentSalon; notes: string;
  campagnes: { id: number; nom: string; extrait: string }[];
  suite: Suite | null; signal: (SignalSalon & { campagne: string }) | null; changement: ChangementSalon | null;
  /** `prevenues` : un message parti nomme le salon (`avant` : parti avant le changement de jour ou l'annulation). `retenus` : messages pas partis, à corriger avant l'envoi. */
  prospection: { prevenues: { leadId: number; campagneId: number; nom: string; le: string; avant: boolean }[]; enAttente: number; retenus: { leadId: number; campagneId: number }[]; aValider: { leadId: number; campagneId: number }[] };
  rencontres: VueRencontre[]; photos: { id: number; url: string }[]; posts: VuePostSalon[];
  /** Messages et posts que Naya peut écrire maintenant, avec les notes déjà prises. */
  aEcrire: number;
  /** Naya prépare la suite ou écrit, en ce moment. */
  enTrain: boolean;
  /** Salon annulé : sa propre tâche « écrire aux marques », restée dans son Planning. */
  tacheRestante: { titre: string; jour: string } | null;
}
/** GET /api/salons : ce que le Planning et la page d'une campagne affichent. */
export interface ResumeSalon { id: number; nom: string; genre: GenreSalon; jours: string[]; statut: StatutSalon; moment: MomentSalon; campagnes: number[] }

type Dates = { jours: string[]; debut: string; fin: string };
const triees = (jours: string[]) => Array.from(new Set(jours)).sort();

/** Son dernier jour sur place ; à défaut, le dernier jour du salon. */
export const dernierJour = (s: Dates): string => triees(s.jours).at(-1) ?? s.fin;
export const premierJour = (s: Dates): string => triees(s.jours)[0] ?? s.debut;

export function momentDe(s: Dates & { statut: StatutSalon }, aujourdhui: string): MomentSalon {
  if (s.statut === "annule" || s.statut === "ecarte") return s.statut;
  if (!s.jours.length) return "a_dater";
  if (s.statut === "propose") return "a_valider";
  return aujourdhui < premierJour(s) ? "avant" : aujourdhui > dernierJour(s) ? "apres" : "jour";
}

/** Les mots d'un texte, sans accent ni ponctuation. « & », « et » et « and » se valent. */
const mots = (t: string): string[] =>
  (t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’'`´]/g, "")
    .split(/[^a-z0-9]+/).filter((m) => m && m !== "et" && m !== "and");
const nomNu = (nom: string) => mots(nom).filter((m) => !/^20\d\d$/.test(m));
const suitEn = (grand: string[], petit: string[], i: number) => petit.length > 0 && petit.every((m, j) => grand[i + j] === m);
const contient = (grand: string[], petit: string[]) => grand.some((_, i) => suitEn(grand, petit, i));

const GENERIQUES = new Set("salon salons foire voyage sejour deplacement trip show fair le la les du de des au a en the to in".split(" "));
const VILLES = new Set("paris londres london lyon milan milano bruxelles copenhague lisbonne barcelone anvers cannes monaco".split(" "));
/** Un lieu écrit dans l'autre langue : un voyage porte souvent le nom de la ville. */
const LIEUX = [["londres", "london"], ["angleterre", "england"], ["royaume uni", "uk"], ["ecosse", "scotland"], ["milan", "milano"], ["copenhague", "copenhagen"], ["lisbonne", "lisbon"], ["bruxelles", "brussels"],
  ["anvers", "antwerp"], ["barcelone", "barcelona"], ["venise", "venice"], ["italie", "italy"], ["espagne", "spain"], ["allemagne", "germany"], ["danemark", "denmark"], ["suede", "sweden"], ["new york", "nyc"]];

/** Les façons d'écrire ce nom, la plus longue d'abord : en entier, sans « Salon » ni « Paris » autour, un lieu dans l'autre langue. */
function variantes(nom: string): string[][] {
  const entier = nomNu(nom), court = [...entier];
  while (court.length && GENERIQUES.has(court[0])) court.shift();
  while (court.length && GENERIQUES.has(court[court.length - 1])) court.pop();
  if (court.length > 2 && VILLES.has(court[court.length - 1])) court.pop();
  // Un seul mot restant (« luxe ») dirait trop de choses, sauf un lieu.
  const lieu = LIEUX.find((l) => l.includes(court.join(" ")));
  return [entier, ...(court.length > 1 || lieu ? [court] : []), ...(lieu ?? []).map((l) => l.split(" "))].filter((v) => v.length).sort((a, b) => b.length - a.length);
}

/** Le texte en mots nus, le nom du salon remplacé par « § ». */
export function motsAvecSalon(texte: string, nom: string): string {
  const noms = variantes(nom), l = mots(texte), r: string[] = [];
  for (let i = 0; i < l.length;) {
    const v = noms.find((x) => suitEn(l, x, i));
    r.push(v ? "§" : l[i]);
    i += v ? v.length : 1;
  }
  return r.join(" ");
}

/** Ce texte parle-t-il de ce salon ? Mots entiers seulement. */
export const nommeLeSalon = (texte: string, nom: string): boolean => motsAvecSalon(texte, nom).includes("§");

/** Une note écrite à deux endroits. `de` : le texte d'où part celui qui enregistre. Ce qu'il a ajouté va à la suite, rien ne se perd. */
export function reunirNotes(de: string, ici: string, la: string): string {
  if (la === de || la === ici) return ici;
  const ajout = (ici.startsWith(de) ? ici.slice(de.length).replace(/^[\s,;.]+/, "") : ici).trim();
  return !ajout || la.includes(ajout) ? la : [la.trimEnd(), ajout].filter(Boolean).join("\n");
}

const JOUR = 86_400_000;
export const plusJours = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * JOUR).toISOString().slice(0, 10);

/** Le même événement, même si deux campagnes ne l'écrivent pas pareil. Une autre édition n'est pas le même. */
export function memeSalon(a: { nom: string; debut: string; fin: string }, b: { nom: string; debut: string; fin: string }): boolean {
  const proches = variantes(a.nom).some((x) => variantes(b.nom).some((y) => contient(x, y) || contient(y, x)));
  return proches && a.debut <= plusJours(b.fin, 3) && b.debut <= plusJours(a.fin, 3);
}

/** Tous les jours d'un salon, du premier au dernier compris. */
export function joursEntre(debut: string, fin: string): string[] {
  const l = [debut];
  while (l[l.length - 1] < fin && l.length < 100) l.push(plusJours(l[l.length - 1], 1));
  return l;
}

/** « samedi 16 janvier », « vendredi 15 et samedi 16 janvier », « du dimanche 14 au samedi 20 février ». */
export function phraseJours(jours: string[], langue: "fr" | "en"): string {
  const l = triees(jours);
  if (!l.length) return "";
  const en = langue === "en";
  const dire = (iso: string, mois: boolean) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat(en ? "en-GB" : "fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
      .formatToParts(new Date(`${iso}T12:00:00Z`)).map((x) => [x.type, x.value]));
    return `${p.weekday} ${!en && p.day === "1" ? "1er" : p.day}${mois ? ` ${p.month}` : ""}`;
  };
  const dernier = l[l.length - 1];
  const redire = (iso: string) => dire(iso, iso === dernier || iso.slice(0, 7) !== dernier.slice(0, 7));
  if (l.length > 2 && plusJours(l[0], l.length - 1) === dernier) return en ? `${redire(l[0])} to ${redire(dernier)}` : `du ${redire(l[0])} au ${redire(dernier)}`;
  return l.length === 1 ? redire(dernier) : `${l.slice(0, -1).map(redire).join(", ")} ${en ? "and" : "et"} ${redire(dernier)}`;
}
