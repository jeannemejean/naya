// Lecture d'une capture rapide, sans IA : ce qu'un texte dit de lui-même. Pur et testable.

// Tournures qui contiennent un mot de condition sans en poser une : une heure ou un jour
// (« cet après-midi », « après 14h »), une vérification (« vérifier si… »), une politesse
// (« si possible »). Retirées avant de chercher une vraie condition.
const PAS_UNE_CONDITION: RegExp[] = [
  /\bapr[eè]s[- ](?:midi|demain)\b/g,
  /\b(?:apr[eè]s|after)\s+\d+/g,
  /\bapr[eè]s\s+(?:(?:le\s+)?(?:petit[- ])?d[eé]jeuner|(?:le\s+)?d[iî]ner|(?:le\s+)?repas)\b/g,
  /\b(?:si|if)\s+(?:possible|besoin|n[eé]cessaire|needed)\b/g,
  /\bsi (?:tu|je) (?:peux|as le temps|ai le temps)\b/g,
  /\bquand m[eê]me\b/g,
  /\bd'apr[eè]s\b/g,
  /^et si\b/g,
  /\b(?:voir|v[eé]rifie[rz]?|demande[rz]?|savoir|regarde[rz]?|confirme[rz]?|teste[rz]?|check|see|ask|know)\b[^,.;:!]*?\b(?:si|if)\b/g,
];

/**
 * La capture pose-t-elle une règle « quand X, fais Y » ? Une règle ATTEND sa condition : elle ne
 * crée aucune tâche. Un faux positif fait donc disparaître une tâche (« Appeler Julie cet
 * après-midi » partait en règle à cause du mot « après »). Une question n'est jamais une règle.
 */
export function estRegleConditionnelle(texte: string): boolean {
  let t = texte.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
  if (t.endsWith("?")) return false;
  for (const motif of PAS_UNE_CONDITION) t = t.replace(motif, " ");
  return /\b(quand|when|si|if|dès que|once|après|after)\b/.test(t);
}

const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const JOURS: Record<string, number> = {
  dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};
const NOMBRES: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, dix: 10, quinze: 15 };

const plusJours = (jour: string, n: number) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const jourSemaine = (jour: string) => new Date(`${jour}T12:00:00Z`).getUTCDay();

/** AAAA-MM-JJ si la date existe, reportée à l'an prochain si elle est passée. */
function dateAVenir(j: number, m: number, aujourdhui: string): string | null {
  for (const annee of [Number(aujourdhui.slice(0, 4)), Number(aujourdhui.slice(0, 4)) + 1]) {
    const d = `${annee}-${String(m).padStart(2, "0")}-${String(j).padStart(2, "0")}`;
    const lue = new Date(`${d}T12:00:00Z`);
    if (Number.isNaN(lue.getTime()) || lue.toISOString().slice(0, 10) !== d) return null;
    if (d >= aujourdhui) return d;
  }
  return null;
}

/**
 * L'échéance dite dans une capture (français ou anglais), en AAAA-MM-JJ. Rien de dit : le jour même.
 * `aujourdhui` est le jour civil de l'utilisatrice, jamais celui du serveur.
 */
export function echeanceDepuisTexte(texte: string, aujourdhui: string): string {
  const t = texte.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’`]/g, "'").replace(/\s+/g, " ");

  const enLettres = t.match(new RegExp(`\\b(?:le|du|au) (\\d{1,2})(?:er)? (${MOIS.join("|")})\\b`));
  const enChiffres = t.match(/\b(?:le|du|au) (\d{1,2})\/(\d{1,2})\b/);
  const dite = enLettres ? dateAVenir(Number(enLettres[1]), MOIS.indexOf(enLettres[2]) + 1, aujourdhui)
    : enChiffres ? dateAVenir(Number(enChiffres[1]), Number(enChiffres[2]), aujourdhui) : null;
  if (dite) return dite;

  if (/\bapres[- ]demain\b/.test(t)) return plusJours(aujourdhui, 2);
  if (/\b(?:demain|tomorrow)\b/.test(t)) return plusJours(aujourdhui, 1);
  const dans = t.match(/\b(?:dans|in) (\d{1,2}|[a-z]+) (jours?|semaines?|days?|weeks?)\b/);
  if (dans) {
    const n = /^\d/.test(dans[1]) ? Number(dans[1]) : NOMBRES[dans[1]];
    if (n) return plusJours(aujourdhui, n * (/^(?:semaine|week)/.test(dans[2]) ? 7 : 1));
  }
  const nomme = t.match(new RegExp(`\\b(${Object.keys(JOURS).join("|")})\\b`));
  if (nomme) return plusJours(aujourdhui, (JOURS[nomme[1]] - jourSemaine(aujourdhui) + 7) % 7 || 7);
  if (/\bsemaine prochaine\b|\bnext week\b/.test(t)) return plusJours(aujourdhui, (1 - jourSemaine(aujourdhui) + 7) % 7 || 7);
  if (/\b(?:cette|fin de|fin de la) semaine\b|\b(?:this|end of) week\b/.test(t)) {
    const n = 5 - jourSemaine(aujourdhui); // vendredi ; le week-end, le jour même
    return n > 0 && n < 5 ? plusJours(aujourdhui, n) : aujourdhui;
  }
  return aujourdhui;
}

const EMOTION = [
  "i feel", "i'm feeling", "i don't feel like", "i can't bring myself", "i keep avoiding", "i always procrastinate", "i struggle with",
  "exhausted", "overwhelmed", "anxious", "uncomfortable", "don't want to", "dreading",
  "je me sens", "j'ai peur", "j'ai pas envie", "je n'ai pas envie", "pas la force", "epuise", "debordee", "angoiss", "stressee", "ca me stresse", "decourag", "je n'y arrive pas", "j'y arrive pas",
];
const HABITUDE = [
  "i always", "i never", "i tend to", "i work best", "i find it hard", "i notice i", "i realize i", "i keep",
  "je procrastine", "j'ai tendance", "je travaille mieux", "j'ai du mal a", "je remarque que je", "je repousse toujours", "je fais toujours", "je ne fais jamais",
];
// Verbe en tête : la forme naturelle d'une chose à faire. Une liste, pas « finit par -er » :
// « Dossier reçu », « Hier… », « Atelier… » n'en sont pas.
const VERBES = new Set((
  "write call send review create finish follow draft schedule prepare edit post reach reply update fix build buy get pick book pay " +
  "appeler rappeler envoyer renvoyer ecrire repondre relire creer finir terminer relancer rediger planifier programmer preparer corriger publier poster " +
  "contacter demander verifier valider modifier changer refaire faire mettre ajouter supprimer ranger classer trier acheter commander reserver payer regler " +
  "facturer signer imprimer deposer recuperer chercher trouver lire regarder organiser caler fixer prendre passer aller voir inviter proposer presenter " +
  "tourner filmer monter enregistrer telecharger installer remplir declarer resilier annuler confirmer noter imprimer livrer partager transmettre"
).split(" "));
const OBLIGATION = /^(?:il faut|faut|je dois|on doit|penser? a|ne pas oublier|n'oublie[zr]? pas|a faire|don't forget)\b/;

// Titre de 80 signes au plus, coupé entre deux mots ; jamais au milieu d'un emoji.
function titreCourt(texte: string, max = 80): string {
  const t = texte.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  const coupe = t.slice(0, max - 1);
  const espace = coupe.lastIndexOf(" ");
  return `${(espace > max / 2 ? coupe.slice(0, espace) : coupe).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

/**
 * Classement de secours, quand l'IA ne répond pas : une panne passagère ne doit pas faire
 * disparaître une tâche dite en français. Prudent : dans le doute, c'est une note.
 */
export function classerSansIA(texte: string): {
  type: "task" | "idea" | "note" | "reminder" | "emotional_signal" | "behavioral_insight"; summary: string; isActionable: boolean;
} {
  const t = texte.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’`]/g, "'").trim();
  const rendre = (type: ReturnType<typeof classerSansIA>["type"]) => ({ type, summary: titreCourt(texte), isActionable: type === "task" });
  if (EMOTION.some((p) => t.includes(p))) return rendre("emotional_signal");
  if (HABITUDE.some((p) => t.includes(p))) return rendre("behavioral_insight");
  if (VERBES.has(t.match(/^[a-z]+/)?.[0] ?? "") || OBLIGATION.test(t)) return rendre("task");
  if (/\bidees?\b|\bideas?\b|\bwhat if\b|^et si\b/.test(t)) return rendre("idea");
  if (/\b(?:demain|semaine prochaine|tomorrow|next week)\b|\ba \d{1,2} ?h|\bat \d/.test(t)) return rendre("reminder");
  return rendre("note");
}
