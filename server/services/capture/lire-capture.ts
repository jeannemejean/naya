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
