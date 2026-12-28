// Juste avant un envoi : ce message annonce-t-il un salon annulé, un ancien jour ou un salon déjà passé ?
// Corriger le texte suffit à le laisser partir. PUR.
import { dernierJour, nommeLeSalon, phraseJours, type ChangementSalon, type StatutSalon } from "@shared/salons";

export interface SalonDeRetenue { nom: string; statut: StatutSalon; jours: string[]; debut: string; fin: string; changement: ChangementSalon | null }

/** La fin commune des raisons : la corriger puis la valider relance la séquence (prospection-validation.ts). */
const POUR_REPRENDRE = "rien n'est envoyé. Corrige-le, puis valide-le à nouveau.";
export const estRaisonSalon = (raison: string | null | undefined): boolean => !!raison?.endsWith(POUR_REPRENDRE);

const nu = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const nom = (iso: string, langue: string, quoi: "weekday" | "month", taille: "long" | "short") =>
  nu(new Date(`${iso}T12:00:00Z`).toLocaleDateString(langue, { [quoi]: taille, timeZone: "UTC" })).replace(/\.$/, "");

/** « samedi 16 », « 16 janvier », « 16/01 », « January 16th », « on the 16th », ou le jour de la semaine seul. */
export function ditLeJour(texte: string, iso: string): boolean {
  const t = nu(texte), n = String(Number(iso.slice(8, 10))), m = iso.slice(5, 7);
  const semaine = ["fr-FR", "en-GB"].flatMap((l) => [nom(iso, l, "weekday", "long"), nom(iso, l, "weekday", "short")]);
  const mois = ["fr-FR", "en-GB"].flatMap((l) => [nom(iso, l, "month", "long"), nom(iso, l, "month", "short")]);
  const [j, s, k] = [`0?${n}(?:er|st|nd|rd|th)?`, `(?:${semaine.join("|")})`, `(?:${mois.join("|")})`];
  const autreJour = `(?!\\.?,?\\s+(?:the\\s+)?\\d)`;
  return [
    `\\b${s}\\.?,?\\s+(?:the\\s+)?${j}\\b`, `\\b${j}\\s+(?:of\\s+)?${k}\\b`, `\\b${k}\\.?\\s+(?:the\\s+)?${j}\\b`, `\\b0?${n}/0?${Number(m)}\\b`,
    `\\bthe\\s+${n}(?:st|nd|rd|th)\\b`, `\\b(?:${[semaine[0], semaine[2]].join("|")})\\b${autreJour}`,
  ].some((r) => new RegExp(r).test(t));
}

/** Pourquoi ce message ne doit pas partir, ou null. */
export function raisonSalon(texte: string, salons: SalonDeRetenue[], o: { premierContact: boolean; aujourdhui: string }): string | null {
  const nommes = salons.filter((s) => s.statut !== "ecarte" && nommeLeSalon(texte, s.nom));
  for (const s of nommes) {
    if (s.statut === "annule" && dernierJour(s) >= o.aujourdhui) return `Tu ne vas plus à ${s.nom} et ce message l'annonce encore : ${POUR_REPRENDRE}`;
    const ancien = s.changement?.genre === "jour" ? s.changement.anciens.find((j) => ditLeJour(texte, j)) : undefined;
    if (ancien && !s.jours.some((j) => ditLeJour(texte, j))) return `Ce message annonce encore ta venue à ${s.nom} le ${phraseJours([ancien], "fr")} : ${POUR_REPRENDRE}`;
  }
  // Un premier contact qui annonce un salon passé. Une autre édition à venir du même salon ne retient rien.
  const passe = nommes.find((s) => dernierJour(s) < o.aujourdhui);
  if (o.premierContact && passe && !nommes.some((s) => dernierJour(s) >= o.aujourdhui)) return `${passe.nom} est passé et ce premier message l'annonce encore : ${POUR_REPRENDRE}`;
  return null;
}
