// Ce que Claude peut lire, créer, modifier et ranger dans Naya par le connecteur (spec
// 2026-12-21-claude-modifie-tout-etape-1). Module pur : la liste des éléments, de leurs champs
// ouverts et de ce qui reste fermé, et la vérification d'un appel AVANT toute écriture.
import { FORMATS_POST } from "../atelier/validation";
import { texteMax } from "@shared/articles";

export const GESTES_MAX = 50;

export const ELEMENTS = ["projet", "objectif", "jalon", "tache", "liste", "element_liste", "note", "contenu", "campagne"] as const;
export type NomElement = (typeof ELEMENTS)[number];
export type GesteEcriture = "creer" | "modifier" | "ranger" | "restaurer";

export type TypeChamp =
  | { genre: "texte"; max: number }
  | { genre: "entier"; min: number; max: number }
  | { genre: "jour" }
  | { genre: "heure" }
  | { genre: "booleen" }
  | { genre: "choix"; valeurs: readonly string[] }
  | { genre: "ref"; vers: NomElement }
  | { genre: "titres"; max: number; long: number };

export interface Champ {
  nom: string;
  aide: string;
  type: TypeChamp;
  /** Absent : ce champ ne se donne pas à la création. */
  creer?: "requis" | "permis";
  /** Ouvert à la modification. */
  modifier?: boolean;
  /** null (ou un texte vide) efface la valeur. */
  effacable?: boolean;
}

export interface Element {
  nom: NomElement;
  /** « une tâche », « un projet » : pour les messages. */
  un: string;
  libelle: string;
  description: string;
  champs: Champ[];
  /** null = ouvert ; sinon, pourquoi c'est fermé. `restaurer` suit `ranger`. */
  gestes: { creer: string | null; modifier: string | null; ranger: string | null };
  /** Ce que veut dire ranger, quand c'est ouvert. */
  rangerVeutDire?: string;
  fermes: string[];
}

const texte = (max: number): TypeChamp => ({ genre: "texte", max });
const choix = (...valeurs: string[]): TypeChamp => ({ genre: "choix", valeurs });
const ref = (vers: NomElement): TypeChamp => ({ genre: "ref", vers });
const JOUR: TypeChamp = { genre: "jour" };
const HEURE: TypeChamp = { genre: "heure" };
const BOOLEEN: TypeChamp = { genre: "booleen" };

const PAS_DE_CORBEILLE = "Naya n'a pas de corbeille pour cet élément (l'écran le supprime pour de bon) : fermé à l'étape 1.";

const CATALOGUE: Record<NomElement, Element> = {
  projet: {
    nom: "projet", un: "un projet", libelle: "Projet",
    description: "Un projet de l'utilisatrice (son activité, un client, un projet perso).",
    champs: [
      { nom: "nom", aide: "Nom du projet.", type: texte(120), creer: "requis", modifier: true },
      { nom: "description", aide: "Ce qu'est le projet.", type: texte(2000), creer: "permis", modifier: true, effacable: true },
      { nom: "type", aide: "Genre de projet.", type: choix("Business", "Personal Brand", "Passion Project", "Client Project", "Agency", "Internal", "Lifestyle"), creer: "permis", modifier: true },
      { nom: "nature", aide: "personal (le sien) ou client (mode agence). Seulement à la création.", type: choix("personal", "client"), creer: "permis" },
      { nom: "statut", aide: "active, paused (en pause) ou incubating.", type: choix("active", "paused", "incubating"), creer: "permis", modifier: true },
      { nom: "priorite", aide: "primary, secondary ou background.", type: choix("primary", "secondary", "background"), creer: "permis", modifier: true },
      { nom: "categorie", aide: "revenue ou passion.", type: choix("revenue", "passion"), creer: "permis", modifier: true, effacable: true },
      { nom: "budget_heures_jour", aide: "Heures par jour à lui donner.", type: { genre: "entier", min: 0, max: 16 }, creer: "permis", modifier: true, effacable: true },
      { nom: "intention", aide: "revenue-now, authority-building, exploratory ou none.", type: choix("revenue-now", "authority-building", "exploratory", "none"), creer: "permis", modifier: true },
      { nom: "note_statut", aide: "Où elle en est, en ses mots (« Dis à Naya où tu en es »).", type: texte(2000), creer: "permis", modifier: true, effacable: true },
      { nom: "client_nom", aide: "Nom du client.", type: texte(200), creer: "permis", modifier: true, effacable: true },
      { nom: "client_contact", aide: "Contact chez le client.", type: texte(200), creer: "permis", modifier: true, effacable: true },
      { nom: "client_brief", aide: "Le brief du client.", type: texte(4000), creer: "permis", modifier: true, effacable: true },
      { nom: "icone", aide: "Un emoji.", type: texte(8), creer: "permis", modifier: true },
      { nom: "couleur", aide: "Couleur, #RRGGBB.", type: texte(7), creer: "permis", modifier: true },
    ],
    gestes: { creer: null, modifier: null, ranger: `${PAS_DE_CORBEILLE} Pour le mettre de côté : statut paused.` },
    fermes: ["nature d'un projet existant (perso ↔ client change qui envoie et qui signe : c'est à elle)", "projet principal", "fenêtre d'attribution (figée sur chaque conversion)", "budget de production", "connexions et comptes"],
  },
  objectif: {
    nom: "objectif", un: "un objectif", libelle: "Objectif",
    description: "Un objectif d'un projet.",
    champs: [
      { nom: "projet", aide: "Identifiant du projet.", type: ref("projet"), creer: "requis" },
      { nom: "titre", aide: "L'objectif, en une phrase.", type: texte(200), creer: "requis", modifier: true },
      { nom: "description", aide: "Précisions.", type: texte(2000), creer: "permis", modifier: true, effacable: true },
      { nom: "type", aide: "monthly, quarterly, milestone, revenue, visibility ou consistency.", type: choix("monthly", "quarterly", "milestone", "revenue", "visibility", "consistency"), creer: "permis", modifier: true },
      { nom: "mode_reussite", aide: "revenue, visibility, consistency, exploration, learning ou wellbeing.", type: choix("revenue", "visibility", "consistency", "exploration", "learning", "wellbeing"), creer: "permis", modifier: true },
      { nom: "cible", aide: "La valeur visée (texte libre, ex. « 10 clients »).", type: texte(100), creer: "permis", modifier: true, effacable: true },
      { nom: "actuel", aide: "Où elle en est (texte libre).", type: texte(100), creer: "permis", modifier: true, effacable: true },
      { nom: "periode", aide: "La période (texte libre).", type: texte(100), creer: "permis", modifier: true, effacable: true },
      { nom: "echeance", aide: "Échéance, AAAA-MM-JJ.", type: JOUR, creer: "permis", modifier: true, effacable: true },
      { nom: "statut", aide: "active, completed ou paused.", type: choix("active", "completed", "paused"), creer: "permis", modifier: true },
    ],
    gestes: { creer: null, modifier: null, ranger: `${PAS_DE_CORBEILLE} Pour le mettre de côté : statut paused ou completed.` },
    fermes: ["projet d'un objectif existant", "plan de l'objectif (méthode, phases)", "proposition d'étapes par l'IA"],
  },
  jalon: {
    nom: "jalon", un: "un jalon", libelle: "Jalon",
    description: "Un jalon d'un projet. Un jalon créé naît verrouillé (locked), comme à l'écran : aucune tâche ne s'y rattache tant qu'il l'est.",
    champs: [
      { nom: "projet", aide: "Identifiant du projet.", type: ref("projet"), creer: "requis" },
      { nom: "titre", aide: "Le jalon.", type: texte(200), creer: "requis", modifier: true },
      { nom: "description", aide: "Précisions.", type: texte(2000), creer: "permis", modifier: true, effacable: true },
      { nom: "ordre", aide: "Sa place dans la chaîne (0, 1, 2…).", type: { genre: "entier", min: 0, max: 1000 }, creer: "permis", modifier: true },
      { nom: "date_cible", aide: "Date visée, AAAA-MM-JJ.", type: JOUR, creer: "permis", modifier: true, effacable: true },
      { nom: "objectif", aide: "Identifiant de l'objectif du projet qu'il sert.", type: ref("objectif"), creer: "permis", modifier: true, effacable: true },
      { nom: "pourquoi", aide: "Pourquoi ce jalon compte.", type: texte(1000), creer: "permis", modifier: true, effacable: true },
      { nom: "critique", aide: "true si le projet en dépend.", type: BOOLEEN, creer: "permis", modifier: true },
      { nom: "statut", aide: "locked, unlocked, active ou completed. completed déverrouille les jalons suivants.", type: choix("locked", "unlocked", "active", "completed"), modifier: true },
    ],
    gestes: { creer: null, modifier: null, ranger: PAS_DE_CORBEILLE },
    fermes: ["projet d'un jalon existant", "type de jalon", "conditions", "confirmation manuelle (elle fait proposer la suite par l'IA)"],
  },
  tache: {
    nom: "tache", un: "une tâche", libelle: "Tâche",
    description: "Une tâche du planning. Créée ou déplacée, elle prend sa place comme à l'écran (premier créneau libre du jour, jamais un jour non travaillé, jamais sous un jalon verrouillé).",
    champs: [
      { nom: "titre", aide: "Intitulé court.", type: texte(200), creer: "requis", modifier: true },
      { nom: "description", aide: "Le brief de la tâche.", type: texte(5000), creer: "permis", modifier: true, effacable: true },
      { nom: "projet", aide: "Identifiant du projet.", type: ref("projet"), creer: "permis" },
      { nom: "jalon", aide: "Identifiant d'un jalon NON verrouillé du projet.", type: ref("jalon"), creer: "permis" },
      { nom: "jour", aide: "Jour, AAAA-MM-JJ.", type: JOUR, creer: "permis", modifier: true },
      { nom: "heure", aide: "Heure de début, HH:MM (avec un jour).", type: HEURE, creer: "permis", modifier: true },
      { nom: "duree", aide: "Durée en minutes.", type: { genre: "entier", min: 5, max: 720 }, creer: "permis", modifier: true },
      { nom: "priorite", aide: "1 (haute), 2 ou 3 (basse).", type: { genre: "entier", min: 1, max: 3 }, creer: "permis", modifier: true },
      { nom: "terminee", aide: "true pour la cocher, false pour la décocher.", type: BOOLEEN, modifier: true },
    ],
    gestes: { creer: null, modifier: null, ranger: null },
    rangerVeutDire: "archivée (comme « Ignorer ») ; restaurer la sort de l'archive.",
    fermes: ["projet ou jalon d'une tâche existante", "dépendances", "créneaux réguliers"],
  },
  liste: {
    nom: "liste", un: "une liste", libelle: "Liste",
    description: "Une liste à cocher (courses, check-list), avec ses éléments.",
    champs: [
      { nom: "titre", aide: "Titre de la liste.", type: texte(200), creer: "requis" },
      { nom: "projet", aide: "Identifiant du projet.", type: ref("projet"), creer: "permis" },
      { nom: "elements", aide: `Les éléments, dans l'ordre (${GESTES_MAX} au plus).`, type: { genre: "titres", max: GESTES_MAX, long: 200 }, creer: "permis" },
    ],
    gestes: {
      creer: null,
      modifier: "L'écran ne renomme pas une liste : ajoute, renomme ou coche ses éléments (element_liste).",
      ranger: PAS_DE_CORBEILLE,
    },
    fermes: ["titre d'une liste existante"],
  },
  element_liste: {
    nom: "element_liste", un: "un élément de liste", libelle: "Élément de liste",
    description: "Une ligne d'une liste.",
    champs: [
      { nom: "liste", aide: "Identifiant de la liste.", type: ref("liste"), creer: "requis" },
      { nom: "titre", aide: "Le texte de la ligne.", type: texte(200), creer: "requis", modifier: true },
      { nom: "coche", aide: "true pour la cocher.", type: BOOLEEN, modifier: true },
      { nom: "ordre", aide: "Sa place (0, 1, 2…).", type: { genre: "entier", min: 0, max: 1000 }, modifier: true },
    ],
    gestes: { creer: null, modifier: null, ranger: PAS_DE_CORBEILLE },
    fermes: [],
  },
  note: {
    nom: "note", un: "une note", libelle: "Note",
    description: "Une note de la boîte de réception de Naya, liée ou non à un projet.",
    champs: [
      { nom: "texte", aide: "Le texte de la note.", type: texte(4000), creer: "requis", modifier: true },
      { nom: "projet", aide: "Identifiant du projet (null : aucun).", type: ref("projet"), creer: "permis", modifier: true, effacable: true },
    ],
    gestes: { creer: null, modifier: null, ranger: null },
    rangerVeutDire: "elle quitte la boîte de réception (comme « Vider les notes traitées ») et reste trouvable par la recherche ; restaurer l'y remet.",
    fermes: ["conversion en tâche"],
  },
  contenu: {
    nom: "contenu", un: "un contenu", libelle: "Contenu de l'atelier",
    description: "Un post, carrousel, story, article ou Reel de l'atelier. Modifier un contenu validé ou programmé le dévalide : il revient « à relire » et ne part plus seul, elle le revalide. Un contenu publié est en lecture seule.",
    champs: [
      { nom: "titre", aide: "Titre de la carte.", type: texte(300), modifier: true },
      { nom: "texte", aide: "Le texte (légende, post, article).", type: texte(texteMax("article")), modifier: true },
      { nom: "jour", aide: "Jour de publication, AAAA-MM-JJ.", type: JOUR, modifier: true },
      { nom: "heure", aide: "Heure de publication à Paris, HH:MM.", type: HEURE, modifier: true },
      { nom: "format", aide: `Un de : ${FORMATS_POST.join(", ")}.`, type: choix(...FORMATS_POST), modifier: true },
      { nom: "premier_commentaire", aide: "Le premier commentaire.", type: texte(2200), modifier: true, effacable: true },
      { nom: "campagne", aide: "Identifiant d'une de ses campagnes de contenu (null : aucune).", type: ref("campagne"), modifier: true, effacable: true },
    ],
    gestes: { creer: "Un contenu se crée par naya_ajouter_contenus (ou naya_ajouter_reels).", modifier: null, ranger: null },
    rangerVeutDire: "corbeille de 30 jours (jamais un contenu publié) ; restaurer l'en sort.",
    fermes: ["valider, programmer, publier", "compte de publication", "visuels", "options de publication", "validation client", "réécriture par l'IA"],
  },
  campagne: {
    nom: "campagne", un: "une campagne", libelle: "Campagne de contenu",
    description: "Une campagne de contenu (pas de prospection). Créée par Claude, elle reste en brouillon et rien n'est généré : les contenus, c'est Claude qui les apporte (naya_ajouter_contenus, puis le champ campagne d'un contenu).",
    champs: [
      { nom: "nom", aide: "Nom de la campagne.", type: texte(200), creer: "requis", modifier: true },
      { nom: "objectif", aide: "Ce que la campagne doit obtenir.", type: texte(1000), creer: "requis", modifier: true },
      { nom: "projet", aide: "Identifiant du projet.", type: ref("projet"), creer: "permis" },
      { nom: "message", aide: "Le message central.", type: texte(2000), creer: "permis", modifier: true, effacable: true },
      { nom: "audience", aide: "À qui elle parle.", type: texte(1000), creer: "permis", modifier: true, effacable: true },
      { nom: "debut", aide: "Début, AAAA-MM-JJ.", type: JOUR, creer: "permis", modifier: true, effacable: true },
      { nom: "fin", aide: "Fin, AAAA-MM-JJ.", type: JOUR, creer: "permis", modifier: true, effacable: true },
    ],
    gestes: { creer: null, modifier: null, ranger: `${PAS_DE_CORBEILLE} La pause et la reprise restent à elle, dans Naya.` },
    fermes: ["statut (lancer, pause, reprise)", "repenser, régénérer", "phases et plan générés", "projet d'une campagne existante", "durée et type"],
  },
};

const FERME_PARTOUT = [
  "abonnement", "comptes connectés (LinkedIn, Instagram, Google…)", "codes d'accès", "suppression du compte",
  "données d'une autre personne", "toute suppression définitive",
];
const PLUS_TARD = [
  "étape 2 : marque, personas, clients, livrables, portails",
  "étape 3 : réglages de journée, routines, vie perso, veille, mesures",
];

export function elementDe(nom: unknown): Element | null {
  return typeof nom === "string" && (ELEMENTS as readonly string[]).includes(nom) ? CATALOGUE[nom as NomElement] : null;
}

export type Verification = { ok: true; valeurs: Record<string, unknown> } | { ok: false; erreur: string };

const JOUR_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEURE_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function jourValide(v: string): boolean {
  if (!JOUR_RE.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Une valeur vérifiée, ou le texte de l'erreur. `undefined` n'arrive pas ici. */
function verifierValeur(c: Champ, v: unknown): { ok: true; valeur: unknown } | { ok: false; erreur: string } {
  const efface = v === null || (typeof v === "string" && v.trim() === "" && c.type.genre === "texte");
  if (efface) return c.effacable ? { ok: true, valeur: null } : { ok: false, erreur: `« ${c.nom} » ne peut pas être vide.` };
  const t = c.type;
  switch (t.genre) {
    case "texte": {
      if (typeof v !== "string") return { ok: false, erreur: `« ${c.nom} » doit être un texte.` };
      const s = v.trim();
      return s.length > t.max ? { ok: false, erreur: `« ${c.nom} » dépasse ${t.max} caractères.` } : { ok: true, valeur: s };
    }
    case "entier":
      return typeof v === "number" && Number.isInteger(v) && v >= t.min && v <= t.max
        ? { ok: true, valeur: v } : { ok: false, erreur: `« ${c.nom} » doit être un entier de ${t.min} à ${t.max}.` };
    case "jour":
      return typeof v === "string" && jourValide(v) ? { ok: true, valeur: v } : { ok: false, erreur: `« ${c.nom} » doit être un jour AAAA-MM-JJ.` };
    case "heure":
      return typeof v === "string" && HEURE_RE.test(v) ? { ok: true, valeur: v } : { ok: false, erreur: `« ${c.nom} » doit être une heure HH:MM.` };
    case "booleen":
      return typeof v === "boolean" ? { ok: true, valeur: v } : { ok: false, erreur: `« ${c.nom} » doit être true ou false.` };
    case "choix":
      return typeof v === "string" && t.valeurs.includes(v) ? { ok: true, valeur: v } : { ok: false, erreur: `« ${c.nom} » doit être un de : ${t.valeurs.join(", ")}.` };
    case "ref":
      return typeof v === "number" && Number.isInteger(v) && v > 0
        ? { ok: true, valeur: v } : { ok: false, erreur: `« ${c.nom} » doit être l'identifiant (nombre) d'${CATALOGUE[t.vers].un}, lu par naya_lire.` };
    case "titres": {
      if (!Array.isArray(v) || v.length === 0 || v.length > t.max) return { ok: false, erreur: `« ${c.nom} » doit être une liste de 1 à ${t.max} textes.` };
      const titres = v.map((x) => (typeof x === "string" ? x.trim() : ""));
      if (titres.some((x) => !x || x.length > t.long)) return { ok: false, erreur: `« ${c.nom} » : chaque élément est un texte non vide de ${t.long} caractères au plus.` };
      return { ok: true, valeur: titres };
    }
  }
}

/** Les champs donnés par Claude pour un geste, vérifiés et nettoyés, sans rien lire en base. */
export function verifierChamps(el: Element, geste: "creer" | "modifier", brut: unknown): Verification {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return { ok: false, erreur: "les champs doivent être un objet { champ: valeur }." };
  const donnes = Object.entries(brut as Record<string, unknown>).filter(([, v]) => v !== undefined);
  const ouverts = el.champs.filter((c) => (geste === "creer" ? !!c.creer : !!c.modifier));
  const valeurs: Record<string, unknown> = {};
  for (const [nom, v] of donnes) {
    const c = el.champs.find((x) => x.nom === nom);
    if (!c) return { ok: false, erreur: `« ${nom} » n'est pas un champ d'${el.un}. Champs : ${ouverts.map((x) => x.nom).join(", ")}.` };
    if (geste === "creer" && !c.creer) return { ok: false, erreur: `« ${nom} » ne se donne pas à la création d'${el.un}.` };
    if (geste === "modifier" && !c.modifier) return { ok: false, erreur: `« ${nom} » ne se modifie pas sur ${el.un}.` };
    const r = verifierValeur(c, v);
    if (!r.ok) return r;
    valeurs[nom] = r.valeur;
  }
  if (geste === "creer") {
    const manque = el.champs.find((c) => c.creer === "requis" && valeurs[c.nom] == null);
    if (manque) return { ok: false, erreur: `« ${manque.nom} » manque.` };
    if (el.nom === "tache" && valeurs.heure != null && valeurs.jour == null) return { ok: false, erreur: "une heure demande un jour." };
  } else if (Object.keys(valeurs).length === 0) {
    return { ok: false, erreur: "aucun champ à modifier." };
  }
  return { ok: true, valeurs };
}

/** Le lot d'un appel : une liste de 1 à GESTES_MAX éléments. null si tout va bien. */
export function verifierLot(liste: unknown, quoi: string): string | null {
  if (!Array.isArray(liste)) return `donne une liste de ${quoi}s.`;
  if (liste.length === 0) return `donne au moins un ${quoi}.`;
  if (liste.length > GESTES_MAX) return `${GESTES_MAX} ${quoi}s au plus par appel (${liste.length} donnés) : découpe en plusieurs appels.`;
  return null;
}

function decrireType(t: TypeChamp): string {
  switch (t.genre) {
    case "texte": return `texte ≤ ${t.max}`;
    case "entier": return `entier ${t.min}–${t.max}`;
    case "jour": return "AAAA-MM-JJ";
    case "heure": return "HH:MM";
    case "booleen": return "true/false";
    case "choix": return t.valeurs.join(" | ");
    case "ref": return `id d'${CATALOGUE[t.vers].un}`;
    case "titres": return `liste de ${t.max} textes au plus`;
  }
}

/** Le catalogue tel que Claude le lit (naya_catalogue). */
export function texteCatalogue(): string {
  const blocs = ELEMENTS.map((n) => {
    const e = CATALOGUE[n];
    const geste = (g: keyof Element["gestes"], nom: string) => (e.gestes[g] === null ? `${nom} : oui` : `${nom} : non (${e.gestes[g]})`);
    const champs = e.champs.map((c) => {
      const ou = [c.creer === "requis" ? "requis à la création" : c.creer ? "création" : null, c.modifier ? "modification" : null, c.effacable ? "null efface" : null]
        .filter(Boolean).join(", ");
      return `  - ${c.nom} (${decrireType(c.type)} ; ${ou}) : ${c.aide}`;
    });
    return [
      `## ${n} — ${e.libelle}`,
      e.description,
      `${geste("creer", "Créer")} · ${geste("modifier", "Modifier")} · ${geste("ranger", "Ranger/restaurer")}${e.rangerVeutDire ? ` — rangé = ${e.rangerVeutDire}` : ""}`,
      "Champs :",
      ...champs,
      ...(e.fermes.length ? [`Fermé : ${e.fermes.join(" ; ")}.`] : []),
    ].join("\n");
  });
  return [
    `Ce que tu peux faire dans Naya avec naya_lire, naya_creer, naya_modifier, naya_ranger et naya_restaurer (${GESTES_MAX} éléments au plus par appel, tout ou rien).`,
    "Avant toute écriture : montre-lui ce qui va changer (élément par élément, avant → après) et attends son accord. Chaque changement est visible dans Naya (« Claude a changé ») et s'annule 24 h.",
    "Les identifiants viennent de naya_lire. Les champs se donnent avec les noms ci-dessous.",
    "",
    ...blocs.flatMap((b) => [b, ""]),
    `Fermé partout : ${FERME_PARTOUT.join(", ")}.`,
    `Plus tard : ${PLUS_TARD.join(" ; ")}.`,
  ].join("\n");
}
