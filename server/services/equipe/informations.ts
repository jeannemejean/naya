// Ce que l'équipe doit savoir d'un projet, ce qui manque, et la question qui l'obtient. PUR.
// Une information = une question, un endroit où la ranger (reponses.ts), et une durée de validité.
import type { CleInformation, QuestionNaya, SaisieInformation } from "@shared/equipe";
import { chefDe, type CleChef } from "./roles";

type Langue = "fr" | "en";
const JOUR = 86_400_000;

/** Champs de l'ADN de marque où vit une information. */
export const CHAMP_ADN = {
  offre: "offers", tarifs: "priceRange", cible: "targetAudience", douleur: "corePainPoint",
  positionnement: "uniquePositioning", parcours: "clientJourney", succes: "pastSuccess",
  contraintes: "operationalConstraints", revenu: "revenueTarget",
} as const satisfies Partial<Record<CleInformation, string>>;
export type CleAdn = keyof typeof CHAMP_ADN;
export const estCleAdn = (c: CleInformation): c is CleAdn => c in CHAMP_ADN;

interface Definition {
  /** Nom court, pour la consigne de l'IA et le contexte. */ nom: string;
  question: Record<Langue, string>;
  /** À quoi la réponse va servir, dit simplement. */ sert: Record<Langue, string>;
  saisie: SaisieInformation;
  /** Plus c'est haut, plus l'absence coûte. */ poids: number;
  /** Au-delà, la réponse est périmée (jours). Absent : elle vaut jusqu'à nouvel ordre. */ validite?: number;
}

export const INFORMATIONS: Record<CleInformation, Definition> = {
  offre: {
    nom: "l'offre (ce qui est vendu, ce que la personne reçoit)", poids: 100, saisie: "texte",
    question: { fr: "Qu'est-ce que tu vends exactement avec {projet}, et qu'est-ce que la personne reçoit ?", en: "What exactly do you sell with {projet}, and what does the person get?" },
    sert: { fr: "Sert à tes tâches, tes campagnes et tes messages", en: "Used in your tasks, campaigns and messages" },
  },
  tarifs: {
    nom: "les prix", poids: 92, saisie: "texte",
    question: { fr: "À quels prix vends-tu {projet} ?", en: "What are your prices for {projet}?" },
    sert: { fr: "Sert à tes propositions, tes réponses et tes objectifs", en: "Used in your proposals, replies and goals" },
  },
  objectif_cible: {
    nom: "le chiffre à atteindre pour l'objectif", poids: 90, saisie: "nombre",
    question: { fr: "«\u00a0{objectif}\u00a0»\u00a0: à quel chiffre sauras-tu que c'est gagné\u00a0?", en: "“{objectif}”: what number tells you it's won?" },
    sert: { fr: "Sert à savoir si on avance vraiment", en: "Used to tell whether you're really moving forward" },
  },
  objectif_echeance: {
    nom: "la date visée pour l'objectif", poids: 84, saisie: "date",
    question: { fr: "«\u00a0{objectif}\u00a0»\u00a0: pour quelle date\u00a0?", en: "“{objectif}”: by what date?" },
    sert: { fr: "Sert à poser les étapes dans le bon ordre", en: "Used to lay out the steps in the right order" },
  },
  objectif_actuel: {
    nom: "où en est le chiffre de l'objectif", poids: 80, saisie: "nombre", validite: 14,
    question: { fr: "«\u00a0{objectif}\u00a0»\u00a0: tu en es à combien aujourd'hui\u00a0?", en: "“{objectif}”: where is the number today?" },
    sert: { fr: "Sert à ajuster le rythme et le nombre de contacts à trouver", en: "Used to adjust the pace and how many contacts to find" },
  },
  situation: {
    nom: "où en est le projet en ce moment", poids: 74, saisie: "texte", validite: 30,
    question: { fr: "Où en est {projet} en ce moment ? Ce qui avance, ce qui coince.", en: "Where is {projet} right now? What's moving, what's stuck." },
    sert: { fr: "Sert à choisir tes prochaines tâches", en: "Used to pick your next tasks" },
  },
  cible: {
    nom: "qui achète", poids: 72, saisie: "texte",
    question: { fr: "Qui achète {projet}, concrètement ? Pense à une vraie personne.", en: "Who actually buys {projet}? Think of a real person." },
    sert: { fr: "Sert à trouver tes prochains contacts et à écrire pour eux", en: "Used to find your next contacts and write for them" },
  },
  parcours: {
    nom: "ce qui se passe entre le premier contact et la signature", poids: 66, saisie: "texte",
    question: { fr: "{projet} : que se passe-t-il entre le premier message et la signature ?", en: "{projet}: what happens between the first message and the signature?" },
    sert: { fr: "Sert à préparer la suite de chaque contact intéressé", en: "Used to prepare what comes next for every interested contact" },
  },
  douleur: {
    nom: "le problème du client, dans ses mots", poids: 62, saisie: "texte",
    question: { fr: "Avec quels mots tes clients de {projet} décrivent-ils leur problème ?", en: "In what words do your {projet} clients describe their problem?" },
    sert: { fr: "Sert aux accroches de tes posts et de tes messages", en: "Used in the hooks of your posts and messages" },
  },
  preuve: {
    nom: "un résultat obtenu pour un client", poids: 60, saisie: "texte",
    question: { fr: "Quel résultat concret {projet} a-t-il déjà donné à quelqu'un ?", en: "What concrete result has {projet} already given someone?" },
    sert: { fr: "Sert de preuve ; rien n'est cité sans ton accord", en: "Used as proof; nothing is quoted without your OK" },
  },
  positionnement: {
    nom: "ce qui la distingue", poids: 56, saisie: "texte",
    question: { fr: "Pourquoi choisir {projet} plutôt qu'une autre option ?", en: "Why pick {projet} over another option?" },
    sert: { fr: "Sert à tout ce que tu publies", en: "Used in everything you publish" },
  },
  revenu: {
    nom: "le revenu visé", poids: 52, saisie: "texte",
    question: { fr: "Combien veux-tu que {projet} te rapporte par mois ?", en: "How much do you want {projet} to bring in per month?" },
    sert: { fr: "Sert à répartir ton temps entre tes projets", en: "Used to split your time between projects" },
  },
  succes: {
    nom: "ce qui a déjà marché", poids: 44, saisie: "texte",
    question: { fr: "Qu'est-ce qui a déjà bien marché pour {projet} ?", en: "What has already worked well for {projet}?" },
    sert: { fr: "Sert à refaire ce qui marche au lieu d'inventer", en: "Used to repeat what works instead of guessing" },
  },
  contraintes: {
    nom: "ses limites (temps, moyens, jours impossibles)", poids: 40, saisie: "texte",
    question: { fr: "Qu'est-ce qui te limite le plus sur {projet} : le temps, l'argent, autre chose ?", en: "What limits you most on {projet}: time, money, something else?" },
    sert: { fr: "Sert à ne te proposer que du faisable", en: "Used to only suggest what's doable" },
  },
};

/** Vide, ou rempli pour la forme (« à définir », « ? », « Non renseigné »). */
export function estVide(v: unknown): boolean {
  if (v == null) return true;
  if (Array.isArray(v)) return v.every(estVide);
  const t = String(v).trim();
  // Un seul chiffre est une vraie valeur (« 3 » clients) ; un seul signe, non.
  return (t.length < 2 && !/\d/.test(t)) || /^(non renseign|à (définir|preciser|préciser|compléter)|a definir|aucune?$|rien$|n\/?a$|tbd$|to be defined|not (set|specified|provided)|unknown$|inconnue?$|undefined$|null$|je ne sais pas)/i.test(t);
}

export interface EtatProjet {
  id: number; nom: string;
  priorite: string | null;   // primary | secondary | background
  statut: string | null;     // active | paused | incubating
  intention: string | null;  // revenue-now | authority-building | exploratory | none
  note: string | null; noteLe: Date | null;
  adn: Partial<Record<CleAdn, string | null>>;
  preuves: number;
  objectifs: { id: number; titre: string; type: string | null; mode: string | null; cible: string | null; actuel: string | null; echeance: Date | null; /** Porté par une stratégie en cours. */ strategie?: boolean }[];
  /** Réponses déjà données : clé de réponse → date de la plus récente. */
  reponses: Map<string, { texte: string; le: Date }>;
}

/** Clé d'une réponse gardée : l'information, et l'objectif quand elle en dépend. */
export const cleReponse = (cle: CleInformation, objectifId: number | null): string => (objectifId ? `${cle}:o${objectifId}` : cle);

export interface Manque {
  cle: CleInformation; objectifId: number | null; objectif: string | null;
  echeance: Date | null; chef: CleChef; nom: string; poids: number;
  /** Connue un jour, mais trop vieille pour qu'on s'appuie dessus. */ perimee: boolean;
}

const revenu = (p: EtatProjet) => p.intention === "revenue-now" || p.objectifs.some((o) => o.mode === "revenue" || o.type === "revenue");
const COMMERCIALES = new Set<CleInformation>(["tarifs", "parcours", "revenu", "objectif_actuel", "offre"]);

/** Ce que l'équipe ne sait pas encore de ce projet, du plus coûteux au moins coûteux. */
export function manques(p: EtatProjet, maintenant: Date): Manque[] {
  const l: Manque[] = [];
  const repondu = (cle: CleInformation, o: number | null) => p.reponses.get(cleReponse(cle, o));
  const ajouter = (cle: CleInformation, o: EtatProjet["objectifs"][number] | null, perimee = false) => {
    // Un projet mené sans visée commerciale n'a pas à s'entendre demander ses prix.
    if (p.intention === "none" && COMMERCIALES.has(cle) && cle !== "offre") return;
    l.push({
      cle, objectifId: o?.id ?? null, objectif: o?.titre ?? null, echeance: o?.echeance ?? null, chef: chefDe(cle), nom: INFORMATIONS[cle].nom, perimee,
      poids: INFORMATIONS[cle].poids + (COMMERCIALES.has(cle) && revenu(p) ? 12 : 0),
    });
  };
  const fraiche = (d: Date | null | undefined, cle: CleInformation) =>
    !!d && maintenant.getTime() - d.getTime() <= (INFORMATIONS[cle].validite ?? Infinity) * JOUR;

  for (const cle of Object.keys(CHAMP_ADN) as CleAdn[]) if (estVide(p.adn[cle]) && !repondu(cle, null)) ajouter(cle, null);
  if (p.preuves === 0 && !repondu("preuve", null)) ajouter("preuve", null);

  const note = repondu("situation", null)?.le ?? (estVide(p.note) ? null : p.noteLe);
  if (!fraiche(note, "situation")) ajouter("situation", null, !!note);

  // Une stratégie en cours porte son but, sa date et son chiffre : ils se donnent dans son onglet.
  for (const o of p.objectifs.filter((x) => !x.strategie)) {
    const sansMesure = o.mode === "exploration" || o.mode === "learning" || o.mode === "wellbeing";
    if (!o.echeance && !repondu("objectif_echeance", o.id)) ajouter("objectif_echeance", o);
    if (sansMesure) continue;
    if (estVide(o.cible) && !repondu("objectif_cible", o.id)) { ajouter("objectif_cible", o); continue; }
    const mesure = repondu("objectif_actuel", o.id);
    if (!fraiche(mesure?.le, "objectif_actuel")) ajouter("objectif_actuel", o, !!mesure || !estVide(o.actuel));
  }
  return l.sort((a, b) => b.poids - a.poids);
}

const remplir = (modele: string, projet: string, objectif: string | null) =>
  // Fonctions, pas chaînes : un « $& » dans un nom serait lu comme une consigne de remplacement.
  // Le point final d'un objectif écrit en phrase n'a pas sa place au milieu de la question.
  modele.replace(/\{projet\}|\{objectif\}/g, (x) => (x === "{projet}" ? projet : (objectif ?? "").trim().replace(/(?<!\.)\.$/, "")));

export const questionDe = (m: Pick<Manque, "cle" | "objectif">, projet: string, langue: Langue): string =>
  remplir(INFORMATIONS[m.cle].question[langue], projet, m.objectif);

/** Clé de mise en sommeil d'une question (« plus tard »), rangée avec les constats masqués. */
export const cleMasque = (projetId: number, cle: CleInformation, objectifId: number | null) => `question:p${projetId}:${cleReponse(cle, objectifId)}`;
/** Posée quand une question vient d'être traitée : au plus une question par jour. */
export const MASQUE_DU_JOUR = "question:jour";

const IMPORTANCE: Record<string, number> = { primary: 1.35, secondary: 1, background: 0.6 };

/**
 * LA question du jour, ou null. Au plus une par jour, sur un projet actif ; la plus utile, tous projets
 * confondus. Ce qui a été remis à plus tard ne revient pas avant sa date.
 */
export function questionDuJour(
  projets: EtatProjet[], masques: Record<string, string>, aujourdhui: string, maintenant: Date, langue: Langue,
): QuestionNaya | null {
  const dort = (cle: string) => !!masques[cle] && masques[cle] > aujourdhui;
  if (dort(MASQUE_DU_JOUR)) return null;
  let meilleur: { m: Manque; p: EtatProjet; score: number } | null = null;
  for (const p of projets) {
    if (p.statut && p.statut !== "active") continue;
    for (const m of manques(p, maintenant)) {
      if (dort(cleMasque(p.id, m.cle, m.objectifId))) continue;
      const score = m.poids * (IMPORTANCE[p.priorite ?? "secondary"] ?? 1);
      if (!meilleur || score > meilleur.score) meilleur = { m, p, score };
    }
  }
  if (!meilleur) return null;
  const { m, p } = meilleur;
  return {
    cle: m.cle, projetId: p.id, objectifId: m.objectifId, question: questionDe(m, p.nom, langue),
    sert: INFORMATIONS[m.cle].sert[langue], saisie: INFORMATIONS[m.cle].saisie,
    ...(m.objectif !== null ? { objectif: { titre: m.objectif, echeance: m.echeance?.toISOString().slice(0, 10) ?? null } } : {}),
  };
}

const MANQUES_DITS = 5;

/** Le bloc « ce que l'équipe ne sait pas encore » de la consigne du matin. Vide si tout est connu. */
export function consigneManques(liste: Manque[]): string {
  if (liste.length === 0) return "";
  return [
    "═══ CE QUE L'ÉQUIPE NE SAIT PAS ENCORE ═══",
    ...liste.slice(0, MANQUES_DITS).map((m) => `- ${m.nom}${m.objectif ? ` « ${m.objectif} »` : ""}${m.perimee ? " (connu, mais trop ancien)" : ""} [${m.cle}]`),
    "N'invente jamais une de ces informations et ne fais pas comme si tu l'avais. Si l'une d'elles change ce qu'il faut faire aujourd'hui, la première tâche est le geste qui l'obtient (trancher, chiffrer, appeler un client), avec son \"resultat\". Sinon, n'en parle pas : Naya la demandera en son temps.",
  ].join("\n");
}

/** Le bloc « resultat » de la consigne du matin : ce que chaque tâche rapporte, et où ça se range. */
export function consigneResultat(): string {
  return [
    "═══ CE QUE CHAQUE TÂCHE RAPPORTE ═══",
    "Ce qu'elle obtient en faisant la tâche est la matière première de l'équipe. Pour toute tâche qui produit une information, une décision, un chiffre ou le retour de quelqu'un, ajoute :",
    `"resultat": { "question": "la seule question à lui poser une fois la tâche faite", "cle": "où Naya range la réponse, ou null" }`,
    "La question porte sur CE que la tâche vient de produire et se répond en une phrase, dans la langue du compte : « Quel prix plancher as-tu retenu pour l'audit ? ». Jamais « Comment ça s'est passé ? ».",
    "\"cle\" est l'une de ces valeurs, seulement si la réponse EST cette information ; sinon null :",
    ...Object.entries(INFORMATIONS).map(([cle, d]) => `- ${cle} : ${d.nom}`),
    "Omets \"resultat\" quand il n'y a rien à rapporter (payer une facture, ranger des fichiers).",
  ].join("\n");
}
