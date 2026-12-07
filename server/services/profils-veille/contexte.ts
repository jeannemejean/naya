// Profils de veille : le contexte d'un projet donné à Naya pour le ranger dans un profil (ou en
// proposer un). Correctif du 7 déc. : l'ancien lisait des champs du Brand DNA qui n'existent pas
// (seuls le nom et le type passaient) et ignorait la description du projet.
type Projet = { nom: string; description?: string | null };

const texte = (v: unknown, max = 600): string => {
  if (Array.isArray(v)) return v.filter(Boolean).join(", ").slice(0, max);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
};

export function contexteProjet(projet: Projet, dna: any, fond: any): string {
  const motivations = Array.isArray(fond?.motivations)
    ? fond.motivations.map((m: any) => [m?.nom, m?.angle].filter(Boolean).join(" — ")).filter(Boolean).join(" ; ")
    : "";
  const lignes: Array<[string, unknown]> = [
    ["Marque", dna?.businessName || projet.nom],
    ["Description du projet", projet.description],
    ["Type de business", dna?.businessType],
    ["Positionnement", dna?.uniquePositioning],
    ["Cible", dna?.targetAudience || dna?.audience],
    ["Offres", dna?.offers || dna?.offer],
    ["Territoire éditorial", dna?.editorialTerritory],
    ["Marques de référence", dna?.referenceBrands],
    ["Zone", dna?.geographicFocus],
    ["Plateformes", dna?.platformPriority],
    ["Offre (Fondations)", fond?.offre?.description || fond?.offre?.nom],
    ["Motivations d'achat", motivations],
  ];
  return lignes.map(([k, v]) => [k, texte(v)] as const).filter(([, v]) => v).map(([k, v]) => `${k} : ${v}`).join("\n");
}

/** Assez de matière pour ranger le projet : une description, des Fondations ou un Brand DNA. */
export function projetAssezDecrit(projet: Projet, dna: any, fond: any): boolean {
  return !!(texte(projet.description) || fond || dna);
}
