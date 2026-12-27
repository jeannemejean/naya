// Onglets de la page projet : tout ce qui concerne un projet vit dans sa page. L'onglet est dans
// l'URL (?onglet=…) : Retour, un lien copié ou une notification ouvrent exactement le bon écran.
export const ONGLETS = ["ensemble", "strategie", "fondations", "veille", "mesure", "reseaux", "client", "appels-offres"] as const;
export type Onglet = (typeof ONGLETS)[number];
/** `strategies` : la page s'ouvre sur la stratégie, qui remplace la vue d'ensemble. */
export type ContexteOnglets = { estClient: boolean; strategies?: boolean; appelsOffres?: boolean };

export function ongletsDuProjet({ estClient, strategies, appelsOffres }: ContexteOnglets): Onglet[] {
  // Les réseaux d'un projet client sont dans son onglet Client.
  const reseaux: Onglet = estClient ? "client" : "reseaux";
  if (!strategies) return ["ensemble", "fondations", "veille", "mesure", reseaux];
  return ["strategie", "fondations", reseaux, "veille", "mesure", ...(appelsOffres ? ["appels-offres" as const] : [])];
}

export function ongletDe(recherche: string, contexte: ContexteOnglets): Onglet {
  const demande = new URLSearchParams(recherche.startsWith("?") ? recherche.slice(1) : recherche).get("onglet");
  const o = demande === "reseaux" && contexte.estClient ? "client" : demande;
  const onglets = ongletsDuProjet(contexte);
  return onglets.find((x) => x === o) ?? onglets[0];
}

export function lienOnglet(projectId: number, onglet: Onglet): string {
  return onglet === "ensemble" || onglet === "strategie" ? `/projects/${projectId}` : `/projects/${projectId}?onglet=${onglet}`;
}

export const ongletPourAutreProjet = (onglet: Onglet, autre: ContexteOnglets): Onglet => ongletDe(`onglet=${onglet}`, autre);

/** Où envoyer une ancienne adresse (/fondations…) ; null tant que le serveur n'a pas répondu. */
export function cibleRedirection(p: { chargees: boolean; projetActif: number | null }, onglet: Onglet): string | null {
  if (!p.chargees) return null;
  return p.projetActif != null ? lienOnglet(p.projetActif, onglet) : "/projects";
}

/** L'ancienne page des appels d'offres : le projet concerné (le principal d'abord), sur l'appel demandé. */
export function cibleAppelsOffres(projets: { id: number; isPrimary?: boolean | null; appelsOffres?: boolean | null }[], ao: string | null): string {
  const [projet] = projets.filter((p) => p.appelsOffres).sort((a, b) => Number(!!b.isPrimary) - Number(!!a.isPrimary) || a.id - b.id);
  return projet ? lienOnglet(projet.id, "appels-offres") + (/^\d+$/.test(ao ?? "") ? `&ao=${ao}` : "") : "/projects";
}

const ANCIENNES: Record<string, Onglet> = { "/fondations": "fondations", "/veille": "veille", "/mesure": "mesure" };

/** Un lien vers une ancienne page de projet ouvre l'onglet du projet AFFICHÉ (pas du projet actif). */
export function lienDansProjet(page: string, projectId: number): string {
  const onglet = ANCIENNES[page];
  return onglet ? lienOnglet(projectId, onglet) : page;
}
