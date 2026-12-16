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
