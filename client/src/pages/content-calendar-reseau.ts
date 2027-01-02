// Couleur (valeurs dans index.css et aquarelle.css) et nom lisible d'un réseau dans la vue calendrier. Pur : testable sans navigateur.
// Le rouge #833945 est réservé à l'urgent : aucun réseau ne le prend.
export type ReseauCalendrier = { libelle: string; couleur: string };

const ENCRE = "var(--reseau-encre)";

export function reseauDuCalendrier(platform: string | null | undefined): ReseauCalendrier {
  const brut = (platform ?? "").trim();
  const p = brut.toLowerCase();
  if (!p) return { libelle: "Post", couleur: ENCRE };
  if (/\bdm\b|message direct|-dm$/.test(p)) return { libelle: "Message direct", couleur: "var(--reseau-message)" };
  if (p.startsWith("instagram")) return { libelle: "Instagram", couleur: "var(--reseau-instagram)" };
  if (p.startsWith("linkedin")) return { libelle: "LinkedIn", couleur: "var(--reseau-linkedin)" };
  if (p.startsWith("facebook")) return { libelle: "Facebook", couleur: "var(--reseau-facebook)" };
  if (p.startsWith("tiktok")) return { libelle: "TikTok", couleur: ENCRE };
  if (p.startsWith("email") || p.startsWith("newsletter")) return { libelle: "E-mail", couleur: "var(--reseau-message)" };
  if (p.startsWith("blog")) return { libelle: "Blog", couleur: ENCRE };
  return { libelle: brut, couleur: ENCRE };
}
