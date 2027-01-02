/** La liste d'attente : d'où viennent les inscrits. Le lien porte `?de=<code>`. */
export const PROVENANCES = {
  instagram: "Instagram",
  tiktok: "TikTok",
  linkedin: "LinkedIn de Jeanne",
  "linkedin-naya": "Page LinkedIn de Naya",
  message: "Message personnel",
  atelier: "Atelier",
  partenaire: "Partenaire",
  pub: "Publicité",
  landing: "Sans lien suivi",
} as const;
export type Provenance = keyof typeof PROVENANCES;

/** Un code inconnu, absent ou trafiqué compte comme « sans lien suivi » : rien d'autre ne s'écrit. */
export function lireProvenance(v: unknown): Provenance {
  const code = typeof v === "string" ? v.trim().toLowerCase() : "";
  return Object.prototype.hasOwnProperty.call(PROVENANCES, code) ? (code as Provenance) : "landing";
}

export const nomProvenance = (v: string | null | undefined): string => PROVENANCES[lireProvenance(v)];
