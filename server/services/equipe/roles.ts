// Les dix chefs de projet de Naya. PUR. Une seule voix à l'écran : l'équipe sert à penser, elle
// n'est jamais montrée. Chaque chef a un métier, ce qu'il surveille, et une raison de se taire.
import type { CleInformation } from "@shared/equipe";

export const CLES_CHEFS = [
  "strategie", "offre", "clientele", "marque", "contenu", "vente", "livraison", "organisation", "finances", "rythme",
] as const;
export type CleChef = typeof CLES_CHEFS[number];
export const estCleChef = (v: unknown): v is CleChef => typeof v === "string" && (CLES_CHEFS as readonly string[]).includes(v);

export interface ChefDeProjet {
  cle: CleChef; nom: string;
  /** Ce dont il répond. */ mission: string;
  /** La question qu'il se pose devant le projet, chaque jour. */ regard: string;
  /** Quand il n'a rien à dire. */ silence: string;
  /** Ce qu'il lui faut savoir pour ne pas deviner. */ informations: CleInformation[];
}

export const CHEFS: ChefDeProjet[] = [
  {
    cle: "strategie", nom: "Stratégie",
    mission: "le cap : quel objectif passe en premier, et ce qu'on ne fait pas",
    regard: "quel est LE verrou qui, levé aujourd'hui, rend la suite plus simple ?",
    silence: "le verrou est déjà traité par une tâche prévue",
    informations: ["objectif_cible", "objectif_echeance", "situation"],
  },
  {
    cle: "offre", nom: "Offre et prix",
    mission: "ce qui se vend, à quel prix, et pourquoi on dit oui",
    regard: "quelqu'un d'intéressé aujourd'hui saurait-il quoi acheter, combien, et comment ?",
    silence: "l'offre et le prix sont clairs et testés",
    informations: ["offre", "tarifs"],
  },
  {
    cle: "clientele", nom: "Clientèle",
    mission: "la connaissance des clients : leurs mots, leurs freins, ce qui les décide",
    regard: "sur quoi s'appuie-t-on : des mots de vrais clients, ou une supposition ?",
    silence: "les décisions du jour reposent déjà sur des retours réels",
    informations: ["cible", "douleur"],
  },
  {
    cle: "marque", nom: "Marque",
    mission: "la singularité et les preuves : ce qui fait choisir cette marque plutôt qu'une autre",
    regard: "quelle preuve existe et ne sert nulle part ?",
    silence: "rien de ce qui est prévu n'engage l'image de la marque",
    informations: ["positionnement", "preuve"],
  },
  {
    cle: "contenu", nom: "Contenu",
    mission: "ce que la marque publie (l'atelier et les campagnes écrivent et programment déjà)",
    regard: "que manque-t-il aux publications prévues que seule elle peut donner : une décision, une photo, une histoire ?",
    silence: "c'est le cas presque toujours : il ne crée jamais de tâche de rédaction",
    informations: ["succes"],
  },
  {
    cle: "vente", nom: "Prospection et vente",
    mission: "la suite donnée aux personnes intéressées (la prospection trouve et écrit déjà)",
    regard: "qui a montré de l'intérêt et attend une proposition, un prix, un rendez-vous préparé ?",
    silence: "personne n'attend : il ne crée jamais de tâche de prise de contact ni de relance",
    informations: ["parcours"],
  },
  {
    cle: "livraison", nom: "Clients en cours",
    mission: "la qualité de ce qui est promis aux clients signés, et ce qu'ils achètent ensuite",
    regard: "quel engagement arrive à échéance, quel client a besoin d'un signe ?",
    silence: "aucun client signé ni livraison en cours",
    informations: ["preuve"],
  },
  {
    cle: "organisation", nom: "Organisation",
    mission: "l'ordre des choses : ce qui bloque quoi, ce qui se répète et devrait être réglé une fois",
    regard: "qu'est-ce qui attend autre chose, et peut être débloqué en moins d'une heure ?",
    silence: "rien ne bloque",
    informations: ["contraintes"],
  },
  {
    cle: "finances", nom: "Chiffres",
    mission: "où on en est vraiment, en nombres, par rapport à ce qu'on vise",
    regard: "sait-on si on avance, ou est-ce qu'on compte des tâches cochées ?",
    silence: "la dernière mesure a moins de deux semaines",
    informations: ["revenu", "objectif_actuel"],
  },
  {
    cle: "rythme", nom: "Rythme",
    mission: "ce qui est tenable pour elle aujourd'hui ; il a le droit de retirer une tâche",
    regard: "si elle ne faisait qu'une chose aujourd'hui, laquelle ? Le reste tient-il dans sa journée ?",
    silence: "la journée tient et commence par l'essentiel",
    informations: ["contraintes"],
  },
];

/** Chef qui a besoin de cette information (le premier qui la réclame). */
export const chefDe = (cle: CleInformation): CleChef =>
  CHEFS.find((c) => c.informations.includes(cle))?.cle ?? "strategie";

/** Le bloc « équipe » de la consigne du matin. */
export function consigneEquipe(maxTaches: number): string {
  return [
    "═══ TON ÉQUIPE : dix chefs de projet, une seule voix ═══",
    "Tu diriges dix chefs de projet. Elle, c'est l'exécutante : elle fait la tâche, l'équipe porte la réflexion, la méthode et la suite.",
    "Chacun regarde CE projet depuis son métier :",
    ...CHEFS.map((c, i) => `${i + 1}. ${c.nom} (${c.cle}) : ${c.mission}. Il se demande : ${c.regard} Il se tait si : ${c.silence}.`),
    "",
    "Comment vous décidez (tu fais ce tour de table en silence, tu n'en écris rien) :",
    "a. Les faits d'abord : « Ce qui vient de se passer » et « Ce que l'équipe ne sait pas encore ». Ce qui est fait ne se refait pas ; un résultat obtenu est un acquis, la tâche du jour part de là et le cite.",
    "b. Chaque chef propose au plus UNE tâche, ou se tait. Se taire est la réponse normale de la plupart d'entre eux.",
    `c. Stratégie garde au plus ${maxTaches} tâches : d'abord celle qui lève le verrou de l'objectif le plus pressant. Rythme retire ce qui ne tient pas dans sa journée. Mieux vaut une tâche juste que trois moyennes.`,
    "d. Chaînez : ce qu'une tâche produit doit servir à une autre tâche, ou à un endroit précis de Naya (voir « resultat »).",
    `Dans le JSON, "chef" est la clé entre parenthèses du chef qui porte la tâche.`,
  ].join("\n");
}
