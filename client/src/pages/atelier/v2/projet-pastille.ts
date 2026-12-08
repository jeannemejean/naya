// Pastille du projet sur les cartes de l'Atelier : une teinte stable par projet (palette Dusk, sans le bordeaux).
type Teinte = { fond: string; texte: string };
const TEINTES: Teinte[] = [
  { fond: "#DCE3F3", texte: "#2D4683" }, // bleu
  { fond: "#E6E1EC", texte: "#4A4260" }, // lavande
  { fond: "#DDE9EE", texte: "#34525F" }, // ciel
  { fond: "#EBDFEA", texte: "#5B3D5E" }, // lilas
  { fond: "#F1E4D6", texte: "#6B4A26" }, // sable
  { fond: "#E3E5EB", texte: "#3A4256" }, // ardoise
];
export const TEINTES_PROJET = { liste: TEINTES, neutre: { fond: "#ECE8E4", texte: "#5A6480" } as Teinte };

export function teintePastilleProjet(projectId: number | null): Teinte {
  if (projectId == null) return TEINTES_PROJET.neutre;
  return TEINTES[((projectId % TEINTES.length) + TEINTES.length) % TEINTES.length];
}
