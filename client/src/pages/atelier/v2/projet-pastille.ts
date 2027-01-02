// Pastille du projet sur les cartes de l'Atelier : une teinte stable par projet (valeurs dans index.css, et aquarelle.css pour le style aquarelle).
type Teinte = { fond: string; texte: string };
const TEINTES: Teinte[] = [
  { fond: "var(--pastille-1-fond)", texte: "var(--pastille-1-texte)" }, // bleu
  { fond: "var(--pastille-2-fond)", texte: "var(--pastille-2-texte)" }, // lavande
  { fond: "var(--pastille-3-fond)", texte: "var(--pastille-3-texte)" }, // ciel
  { fond: "var(--pastille-4-fond)", texte: "var(--pastille-4-texte)" }, // lilas
  { fond: "var(--pastille-5-fond)", texte: "var(--pastille-5-texte)" }, // sable
  { fond: "var(--pastille-6-fond)", texte: "var(--pastille-6-texte)" }, // ardoise
];
export const TEINTES_PROJET = { liste: TEINTES, neutre: { fond: "var(--pastille-neutre-fond)", texte: "var(--pastille-neutre-texte)" } as Teinte };

export function teintePastilleProjet(projectId: number | null): Teinte {
  if (projectId == null) return TEINTES_PROJET.neutre;
  return TEINTES[((projectId % TEINTES.length) + TEINTES.length) % TEINTES.length];
}
