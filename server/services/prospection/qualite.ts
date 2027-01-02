/**
 * Contrôle qualité des messages de prospection, couche 1 (code). PURE.
 *
 * Vérifie tout ce que la doctrine (doctrine.ts) permet de vérifier sans IA. La couche 2
 * (relecture.ts) juge ce que le code ne voit pas : le ton, l'usage réel du déclencheur.
 *
 * Reprend les défauts déjà observés en production (prospection-message-quality.ts :
 * compliment retourné, formules creuses). « Finir sur une question » n'est PAS un défaut ici :
 * la doctrine autorise une demande facile ; ce sont les questions de RÉFLEXION qui sont
 * interdites.
 */
import { normaliserTexte } from "../sequence-distinct";
import { defautsDuMessage } from "../prospection-message-quality";
import { cleEntreprise } from "../prospection-entreprises";
import { nomAbrege } from "./nom-structure";
import { chiffresSansSource } from "./chiffres";
import { dureeRelative } from "./durees";
import { messageHorsLangue, raisonHorsLangue, type Language } from "@shared/language";
import {
  limitePour, OBJET_MOTS, TICS_INTERDITS, MOTIFS_TRACKING, estQuestionDeReflexion,
  type RoleTouche, type Canal,
} from "./doctrine";

export type CodeDefaut =
  | "trop_long" | "trop_court" | "objet" | "tic" | "question_reflexion" | "tracking"
  | "lien_inconnu" | "placeholder" | "tiret" | "genre" | "sans_entreprise" | "compliment_retourne"
  | "date_perimee" | "nom_abrege"
  /** Prix, volume, délai ou résultat que personne n'a donné. */
  | "chiffre_invente"
  /** Message écrit, ou ouvert, dans une autre langue que celle fixée par la campagne. */
  | "langue"
  /** « Dans trois semaines » : faux le jour de l'envoi. */
  | "duree_relative"
  /** La même, remplacée par la date : dit à l'écran ce que Naya a changé. */
  | "duree_corrigee"
  /** Défaut relevé par la relecture IA (couche 2). */
  | "relecture";

export interface Defaut { code: CodeDefaut; raison: string; avant?: string; apres?: string }

/** Ce qui se dit sans retenir : un avis de style, une durée à remplacer, une correction faite. */
const SANS_RETENUE: ReadonlySet<string | undefined> = new Set<CodeDefaut>(["relecture", "duree_relative", "duree_corrigee"]);

/**
 * Une faute relevée par le code retient le message. Une réserve de la relecture IA est un avis de
 * style : elle s'affiche, sans retenir ni la validation ni l'envoi (28 déc. 2026 : elle refusait
 * 13 invitations sur 14, et des prospects validés par Jeanne restaient « à valider »).
 */
export const estBloquant = (d: { code?: string } | null | undefined): boolean => !SANS_RETENUE.has(d?.code);

/** Message gardé qui ne peut pas partir tel quel. Sans raison connue, il est retenu. */
export function resteARevoir(m: { qualite?: string | null; edited?: boolean | null; defauts?: unknown } | null | undefined): boolean {
  if (!m || m.edited || m.qualite !== "a_revoir") return false;
  const defauts = Array.isArray(m.defauts) ? m.defauts : [];
  return defauts.length === 0 || defauts.some(estBloquant);
}

export interface MessageAControler {
  role: RoleTouche;
  canal: Canal;
  body: string;
  subject?: string | null;
}

export interface ContexteControle {
  /** Entreprise du prospect : la première touche doit la nommer (signe d'une vraie personnalisation). */
  entreprise?: string | null;
  /** Liens fournis par la preuve ou les consignes : seuls autorisés dans un message. */
  liensAutorises: string[];
  premiereTouche: boolean;
  /** Date d'envoi prévue (défaut : maintenant) : une saison d'une année passée est périmée. */
  aujourdhui?: Date;
  /** Nom de la structure de l'expéditrice (projet), à écrire en entier (« Agence JMD », pas « JMD »). */
  nomStructure?: string | null;
  /** Langue fixée par la campagne : un message dans l'autre langue (ou qui s'y ouvre) est un défaut. */
  langue?: Language | null;
  /**
   * Tout ce qui a été donné sur l'offre et sur le prospect : seules sources permises pour un prix, un
   * volume, un délai ou un résultat. Absent (texte écrit à la main) : les chiffres ne sont pas jugés.
   */
  sourcesChiffres?: string | null;
}

const mots = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

// Liens complets, et domaines nus (« monsite.fr/offre », « calendly.com/x ») : un modèle qui
// invente un lien l'écrit souvent sans « https:// ».
const LIEN = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+|(?<![@\w.-])[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:fr|com|io|co|net|org|app|eu|be|ch|ca|me|ly|link|page|site|studio|agency|design|art|shop|store)(?:\/[^\s<>"')\]]*)?(?![a-z0-9])/gi;
const nettoyerLien = (u: string) => u.replace(/[.,;:!?]+$/, "").replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "").toLowerCase();

/** Adjectif accordé qui décrit l'expéditrice : la phrase doit être tournée autrement. */
// Formes ACCORDÉES seulement (participes et adjectifs) : « Intéressant de… », « Heureusement »,
// « Touchant de… » ne décrivent pas l'expéditrice et ne doivent pas être signalés.
const RACINES_GENRE = "(?:ravie?s?|curieu(?:x|se)|int[ée]ress[ée]e?|surprise?|convaincue?|impressionn[ée]e?|heureu(?:x|se)|enchant[ée]e?|touch[ée]e?)\\b";
const GENRE = new RegExp(
  // « je suis ravie », ou en tête de phrase ou de ligne (email en paragraphes) : « Ravie d'être
  // connectée », « Curieuse de… ».
  `(?:\\b(?:je\\s+suis|suis)\\s+(?:très\\s+|tres\\s+|vraiment\\s+)?${RACINES_GENRE}|(?:^|[.!?]\\s+|\\n\\s*)${RACINES_GENRE}\\s+(?:de|d['’]|que|par|pour))`,
  "i",
);

// Une saison, une campagne, une collection ou un mois suivi d'une année : « printemps 2025 »,
// « collection de juin 2025 ». Une année seule (« depuis 2005 ») est de l'histoire, pas une actualité.
const MOMENT_DATE = /\b(?:printemps|ete|automne|hiver|saison|collections?|campagnes?|soldes|lancements?|fashion week|noel|fetes|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\s+(?:[a-z]+\s+){0,2}(20\d{2})\b/g;
// Codes de saison de la mode : SS25, AW24, FW25, PE25, AH24.
const CODE_SAISON = /\b(?:ss|aw|fw|pe|ah)\s?(\d{2})\b/g;

function anneesPerimees(texte: string, annee: number): string[] {
  const n = normaliserTexte(texte);
  const out: string[] = [];
  for (const m of n.matchAll(MOMENT_DATE)) if (Number(m[1]) < annee) out.push(m[0]);
  for (const m of n.matchAll(CODE_SAISON)) if (2000 + Number(m[1]) < annee) out.push(m[0]);
  return out;
}

/**
 * Mots d'un objet, le nom de l'entreprise du prospect comptant pour un seul : « Viva La Gentil at
 * Who's Next » en prenait six, et l'objet le plus factuel était refusé (23 déc. 2026).
 */
function motsObjet(objet: string, entreprise: string | null | undefined): number {
  const tokens = objet.split(/\s+/).filter(Boolean);
  const cle = cleEntreprise(entreprise);
  if (cle) {
    for (let i = 0; i < tokens.length; i++) {
      for (let j = i + 2; j <= tokens.length; j++) {
        if (normaliserTexte(tokens.slice(i, j).join(" ")) === cle) return tokens.length - (j - i) + 1;
      }
    }
  }
  return tokens.length;
}

function nomme(body: string, entreprise: string): boolean {
  const corps = ` ${normaliserTexte(body)} `;
  const nom = normaliserTexte(entreprise);
  if (!nom) return true;
  if (corps.includes(` ${nom} `)) return true;
  // Un mot distinctif du nom suffit (« Marc Jacobs » → « Jacobs »).
  return nom.split(" ").filter((w) => w.length >= 4).some((w) => corps.includes(` ${w} `));
}

export function controlerMessage(m: MessageAControler, ctx: ContexteControle): Defaut[] {
  const body = (m.body ?? "").trim();
  const out: Defaut[] = [];
  const add = (code: CodeDefaut, raison: string) => {
    if (!out.some((d) => d.code === code)) out.push({ code, raison });
  };

  // Longueur
  const lim = limitePour(m.role, m.canal);
  if (lim.maxCaracteres && body.length > lim.maxCaracteres) {
    add("trop_long", `Le message fait ${body.length} caractères, la limite pour ce type de message est ${lim.maxCaracteres}.`);
  }
  const n = mots(body);
  if (lim.motsMax && n > lim.motsMax) add("trop_long", `Le message fait ${n} mots, il en faut ${lim.motsMax} au plus.`);
  if (lim.motsMin && n < lim.motsMin) add("trop_court", `Le message fait ${n} mots, il en faut au moins ${lim.motsMin} pour poser le contexte.`);

  // Objet d'email
  if (m.canal === "email" && (m.role === "email_ouverture" || m.subject)) {
    const s = (m.subject ?? "").trim();
    if (!s || mots(s) < OBJET_MOTS.min || motsObjet(s, ctx.entreprise) > OBJET_MOTS.max || /[:!]/.test(s)) {
      add("objet", `L'objet doit faire ${OBJET_MOTS.min} à ${OBJET_MOTS.max} mots (le nom de l'entreprise compte pour un), factuels, sans formule poétique ni deux-points.`);
    }
  }

  // Langue fixée par la campagne (21 déc. 2026 : une première touche en français, un « Bonjour »
  // devant un corps anglais, dans une campagne réglée en anglais). Le corps d'abord : c'est sa
  // première ligne qui porte la salutation.
  if (ctx.langue && messageHorsLangue(m.subject ? `${body}\n\n${m.subject}` : body, ctx.langue)) {
    add("langue", raisonHorsLangue(ctx.langue));
  }

  // Tics et formules creuses
  const norm = ` ${normaliserTexte(`${m.subject ?? ""} ${body}`)} `;
  const tic = TICS_INTERDITS.find((t) => norm.includes(` ${t} `) || norm.includes(` ${t}`));
  if (tic) add("tic", `Formule d'IA ou de prospection de masse : « ${tic} ». Écris-le comme une personne le dirait.`);
  const anciens = defautsDuMessage(body);
  if (anciens.includes("formule_creuse")) add("tic", "Formule creuse typique d'une prospection de masse.");
  if (anciens.includes("compliment_retourne")) add("compliment_retourne", "Compliment suivi d'un « mais » qui le retire : cela revient à dire au prospect que son travail est médiocre.");

  if (estQuestionDeReflexion(body)) {
    add("question_reflexion", "La question demande au prospect de réfléchir pour toi. Remplace-la par une demande à laquelle on répond en trois mots.");
  }
  if (MOTIFS_TRACKING.some((r) => r.test(body))) {
    add("tracking", "Le message laisse entendre que tu sais qu'un message a été ouvert ou lu.");
  }

  // Liens
  const autorises = new Set(ctx.liensAutorises.map(nettoyerLien));
  const liens = body.match(LIEN) || [];
  if (liens.some((l) => !autorises.has(nettoyerLien(l)))) {
    add("lien_inconnu", "Le message contient un lien qui ne vient ni d'une preuve ni de tes consignes.");
  }

  if (/\[[^\]\n]{1,40}\]|\{[^{}]*\}/.test(`${m.subject ?? ""}\n${body}`)) add("placeholder", "Le message contient un texte à remplacer, entre crochets ou accolades.");
  if (/[—–]|\s--\s/.test(`${m.subject ?? ""} ${body}`)) add("tiret", "Le message contient un tiret long : remplace-le par une virgule ou un point.");
  if (GENRE.test(body)) add("genre", "L'expéditrice se décrit avec un adjectif accordé : tourne la phrase autrement.");

  const tout = `${m.subject ?? ""} ${body}`;
  const perimees = anneesPerimees(tout, (ctx.aujourdhui ?? new Date()).getUTCFullYear());
  if (perimees.length) {
    add("date_perimee", `Le message parle d'un moment passé comme s'il était d'actualité (« ${perimees[0]} ») : parle de ce qui se passe maintenant.`);
  }
  const duree = dureeRelative(tout);
  if (duree) add("duree_relative", `« ${duree} » sera faux le jour de l'envoi : le message part plus tard qu'il n'est écrit. Donne la date, ou retire-le.`);
  if (ctx.nomStructure && nomAbrege(tout, ctx.nomStructure)) {
    add("nom_abrege", `Écris le nom de ta structure en entier, tel qu'il s'écrit : « ${ctx.nomStructure.trim()} ».`);
  }

  if (ctx.sourcesChiffres != null) {
    const inventes = chiffresSansSource(`${m.subject ?? ""}\n${body}`, ctx.sourcesChiffres);
    if (inventes.length) {
      add("chiffre_invente", `Chiffre donné nulle part (ni dans la campagne, ni sur la fiche, ni dans une preuve) : ${inventes.slice(0, 3).map((c) => `« ${c} »`).join(", ")}. Retire-le et décris la proposition sans chiffre.`);
    }
  }

  if (ctx.premiereTouche && ctx.entreprise && !nomme(`${m.subject ?? ""} ${body}`, ctx.entreprise)) {
    add("sans_entreprise", `Le premier message ne nomme pas ${ctx.entreprise} : la personnalisation ne se voit pas.`);
  }
  return out;
}

/** Fautes que le texte seul (et le nom de l'entreprise) suffit à rejuger. Les autres demandent la preuve, les consignes ou la langue. */
const REJUGEABLES: ReadonlySet<string> = new Set<CodeDefaut>([
  "trop_long", "trop_court", "objet", "tic", "question_reflexion", "tracking", "placeholder", "tiret", "genre", "compliment_retourne", "date_perimee",
]);

/**
 * PURE. Message gardé, débarrassé des reproches que la règle d'aujourd'hui ne lui fait plus : une règle
 * assouplie ne libérait pas les messages déjà retenus (28 déc. 2026, « Viva La Gentil at Who's Next »).
 * N'ajoute jamais de reproche.
 */
export function rejuger<T extends { body?: string | null; subject?: string | null; qualite?: string | null; edited?: boolean | null; defauts?: unknown } | null | undefined>(
  m: T, touche: { role: RoleTouche; canal: Canal; entreprise?: string | null },
): T {
  if (!m || !resteARevoir(m) || !Array.isArray(m.defauts) || m.defauts.length === 0) return m;
  const actuels = new Set<string>(controlerMessage(
    { role: touche.role, canal: touche.canal, body: m.body ?? "", subject: m.subject },
    { entreprise: touche.entreprise ?? null, liensAutorises: [], premiereTouche: false },
  ).map((d) => d.code));
  const defauts = m.defauts.filter((d: any) => !REJUGEABLES.has(d?.code) || actuels.has(d.code));
  if (defauts.length === m.defauts.length) return m;
  return { ...m, defauts, qualite: defauts.some(estBloquant) ? "a_revoir" : "ok" };
}
