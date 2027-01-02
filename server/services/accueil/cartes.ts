// Accueil v2 (spec 2026-12-06-accueil-nouveau-look, objectif 6) : trois cartes de chiffres choisies.
// Une carte n'existe que si Naya a la donnée : jamais de chiffre inventé, jamais un 0 faute de donnée.
// Aucun commentaire : le chiffre, son libellé, une évolution.
import {
  CARTES_PAR_DEFAUT, CLES_CARTES, type Carte, type ChoixAccueil, type CleCarte, type EntreeCatalogue, type FamilleCarte, type FavoriAccueil,
} from "@shared/accueil";

/** publies28j / prevus7j : null quand Metricool n'a pas pu lire les posts (jamais un 0 trompeur). */
export type ReleveFavori = { publies28j: number | null; prevus7j: number | null; interactionsMoyennes: number | null; porteeMoyenne: number | null };

/** PURE. La ligne du réseau favori d'un relevé Metricool. */
export function releveFavori(
  r: { publiesParSemaine: number | null; parReseau: { reseau: string; publies28j: number; prevus7j: number; interactionsMoyennes: number | null; porteeMoyenne: number | null }[]; limites: string[] },
  reseau: string,
): ReleveFavori | null {
  const l = r.parReseau.find((x) => x.reseau === reseau);
  if (!l) return null;
  const postsLus = r.publiesParSemaine != null && !r.limites.some((x) => x === "posts_refuses" || x === "posts_indisponibles");
  return {
    publies28j: postsLus ? l.publies28j : null, prevus7j: postsLus ? l.prevus7j : null,
    interactionsMoyennes: l.interactionsMoyennes, porteeMoyenne: l.porteeMoyenne,
  };
}
export type Resolu = {
  reseau: string | null;
  releve: ReleveFavori | null;
  meilleur: { texte: string; interactions: number } | null;
  abonnes: { actuel: number; ilYa7j: number | null } | null;
  taches: { faites: number; prevues: number; faitesAvant: number | null; prevuesAvant: number | null } | null;
  reprises: number | null;
  budget: { sources: number; plafond: number } | null;
  prospects: { interesses: number } | null;
  tauxReponse: { reponses: number; envoyes: number } | null;
  relances: number | null;
  rdv: number | null;
};

/** Les sources d'une utilisatrice (liées à elle par la fabrique réelle). Chacune rend null sans donnée. */
export interface SourcesCartes {
  favoris(): Promise<FavoriAccueil[]>;
  releve(projectId: number, reseau: string): Promise<ReleveFavori | null>;
  meilleur(projectId: number, reseau: string): Promise<{ texte: string; interactions: number } | null>;
  abonnes(projectId: number, reseau: string): Promise<{ actuel: number; ilYa7j: number | null } | null>;
  tachesSemaine(lundi: string): Promise<Resolu["taches"]>;
  reprisesSemaine(lundi: string): Promise<number | null>;
  budget(lundi: string): Promise<Resolu["budget"]>;
  prospects(debutMois: Date): Promise<Resolu["prospects"]>;
  tauxReponse(depuis: Date): Promise<Resolu["tauxReponse"]>;
  relancesEnAttente(): Promise<number | null>;
  rendezVous(): Promise<number | null>;
}

const FAMILLE: Record<CleCarte, FamilleCarte> = {
  abonnes_gagnes: "reseaux", reseau_interactions: "reseaux", reseau_portee: "reseaux", reseau_publies: "reseaux", reseau_meilleur_post: "reseaux",
  taches_semaine: "fonctionnement", reprises_semaine: "fonctionnement", budget_contenu: "fonctionnement",
  prospects_interesses: "prospection", taux_reponse: "prospection", relances_attente: "prospection", rendez_vous: "prospection",
};
const TEINTE = { reseaux: "rose", fonctionnement: "sauge", prospection: "sable" } as const;
const NOMS_RESEAUX: Record<string, string> = { instagram: "Instagram", instagram_reels: "Reels Instagram", tiktok: "TikTok", linkedin: "LinkedIn", facebook: "Facebook" };
const nf = (n: number) => Math.round(n).toLocaleString("fr-FR").replace(/ | /g, " ");
const pct = (a: number, b: number) => Math.round((a / b) * 100);

const LIBELLES: Record<CleCarte, (reseau: string) => string> = {
  abonnes_gagnes: (r) => `Abonnés gagnés · ${r}`,
  reseau_interactions: (r) => `Interactions par post · ${r}`,
  reseau_portee: (r) => `Portée moyenne · ${r}`,
  reseau_publies: (r) => `Posts publiés · ${r}`,
  reseau_meilleur_post: (r) => `Meilleur post · ${r}`,
  taches_semaine: () => "Tâches faites cette semaine",
  reprises_semaine: () => "Tâches reprises par Naya",
  budget_contenu: () => "Budget contenu",
  prospects_interesses: () => "Prospects intéressés",
  taux_reponse: () => "Taux de réponse",
  relances_attente: () => "Relances en attente",
  rendez_vous: () => "Rendez-vous obtenus",
};

function valeurEtEvolution(cle: CleCarte, r: Resolu): { valeur: string; evolution: string | null; part?: number } | null {
  switch (cle) {
    case "abonnes_gagnes": {
      if (!r.abonnes || r.abonnes.ilYa7j == null) return null;
      const d = r.abonnes.actuel - r.abonnes.ilYa7j;
      return { valeur: d >= 0 ? `+${nf(d)}` : `−${nf(-d)}`, evolution: `${nf(r.abonnes.actuel)} abonnés` };
    }
    case "reseau_interactions":
      return r.releve?.interactionsMoyennes != null ? { valeur: nf(r.releve.interactionsMoyennes), evolution: "sur 28 jours" } : null;
    case "reseau_portee":
      return r.releve?.porteeMoyenne != null ? { valeur: nf(r.releve.porteeMoyenne), evolution: "sur 28 jours" } : null;
    case "reseau_publies":
      return r.releve?.publies28j != null
        ? { valeur: nf(r.releve.publies28j), evolution: r.releve.prevus7j != null ? `${nf(r.releve.prevus7j)} prévus cette semaine` : null } : null;
    case "reseau_meilleur_post": {
      if (!r.meilleur) return null;
      const t = r.meilleur.texte.trim();
      return { valeur: `${nf(r.meilleur.interactions)} interactions`, evolution: t.length > 40 ? `${t.slice(0, 40)}…` : t || null };
    }
    case "taches_semaine": {
      const t = r.taches;
      if (!t || t.prevues === 0) return null;
      const avant = t.prevuesAvant ? ` · semaine dernière ${pct(t.faitesAvant ?? 0, t.prevuesAvant)} %` : null;
      return { valeur: `${t.faites} / ${t.prevues}`, evolution: avant ? `${pct(t.faites, t.prevues)} %${avant}` : null, part: Math.min(1, t.faites / t.prevues) };
    }
    case "reprises_semaine":
      return r.reprises != null ? { valeur: nf(r.reprises), evolution: "cette semaine" } : null;
    case "budget_contenu":
      return r.budget ? { valeur: `${r.budget.sources} / ${r.budget.plafond}`, evolution: "contenus à produire cette semaine" } : null;
    case "prospects_interesses":
      return r.prospects ? { valeur: nf(r.prospects.interesses), evolution: "ce mois-ci" } : null;
    case "taux_reponse":
      return r.tauxReponse && r.tauxReponse.envoyes > 0
        ? { valeur: `${pct(r.tauxReponse.reponses, r.tauxReponse.envoyes)} %`, evolution: `sur ${nf(r.tauxReponse.envoyes)} envois` } : null;
    case "relances_attente":
      return r.relances != null ? { valeur: nf(r.relances), evolution: null } : null;
    case "rendez_vous":
      return r.rdv != null ? { valeur: nf(r.rdv), evolution: "sur 4 semaines" } : null;
  }
}

/** PURE. Le compte relié de la marque favorite : celui du projet, sinon le seul compte sans projet. */
export function compteDuFavori(comptes: { id: number; projectId: number | null }[], projectId: number): number | null {
  const duProjet = comptes.find((c) => c.projectId === projectId);
  if (duProjet) return duProjet.id;
  const libres = comptes.filter((c) => c.projectId == null);
  return libres.length === 1 ? libres[0].id : null;
}

/** PURE. La carte, ou null si la donnée manque. */
export function calculerCarte(cle: CleCarte, r: Resolu): Carte | null {
  const v = valeurEtEvolution(cle, r);
  if (!v) return null;
  const famille = FAMILLE[cle];
  const reseau = NOMS_RESEAUX[r.reseau ?? ""] ?? r.reseau ?? "";
  return { cle, famille, libelle: LIBELLES[cle](reseau), valeur: v.valeur, evolution: v.evolution, teinte: TEINTE[famille], ...(v.part != null ? { part: v.part } : {}) };
}

const JOUR = 86400000;
const parisJour = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
const lundiDe = (j: string) => { const d = new Date(j + "T12:00:00Z"); return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * JOUR).toISOString().slice(0, 10); };

async function prudent<T>(nom: string, f: () => Promise<T>): Promise<T | null> {
  try { return await f(); } catch (e: any) { console.error(`[accueil] carte (${nom}) :`, e?.message ?? e); return null; }
}

export async function cartesAccueil(choix: ChoixAccueil | null, maintenant: Date, s: SourcesCartes): Promise<{
  cartes: Carte[]; catalogue: EntreeCatalogue[]; favoris: FavoriAccueil[]; choix: ChoixAccueil;
}> {
  const favoris = (await prudent("favoris", () => s.favoris())) ?? [];
  const voulu = choix?.favori && favoris.some((f) => f.projectId === choix.favori!.projectId) ? choix.favori : null;
  const favori = voulu ?? (favoris[0]?.reseaux[0] ? { projectId: favoris[0].projectId, reseau: favoris[0].reseaux[0] } : null);
  const lundi = lundiDe(parisJour(maintenant));
  const j = parisJour(maintenant);
  const debutMois = new Date(`${j.slice(0, 8)}01T00:00:00Z`);
  const [releve, meilleur, abonnes, taches, reprises, budget, prospects, tauxReponse, relances, rdv] = await Promise.all([
    favori ? prudent("releve", () => s.releve(favori.projectId, favori.reseau)) : null,
    favori ? prudent("meilleur", () => s.meilleur(favori.projectId, favori.reseau)) : null,
    favori ? prudent("abonnes", () => s.abonnes(favori.projectId, favori.reseau)) : null,
    prudent("taches", () => s.tachesSemaine(lundi)),
    prudent("reprises", () => s.reprisesSemaine(lundi)),
    prudent("budget", () => s.budget(lundi)),
    prudent("prospects", () => s.prospects(debutMois)),
    prudent("taux", () => s.tauxReponse(new Date(maintenant.getTime() - 30 * JOUR))),
    prudent("relances", () => s.relancesEnAttente()),
    prudent("rdv", () => s.rendezVous()),
  ]);
  const r: Resolu = { reseau: favori?.reseau ?? null, releve, meilleur, abonnes, taches, reprises, budget, prospects, tauxReponse, relances, rdv };
  const disponibles = new Map<CleCarte, Carte>();
  for (const cle of CLES_CARTES) { const c = calculerCarte(cle, r); if (c) disponibles.set(cle, c); }

  let voulues: CleCarte[] = choix?.cartes ?? [...CARTES_PAR_DEFAUT];
  if (!choix && !disponibles.has("abonnes_gagnes")) voulues = voulues.map((c) => (c === "abonnes_gagnes" ? "reseau_interactions" : c));
  const retenues = voulues.filter((c) => disponibles.has(c));
  for (const cle of CLES_CARTES) {
    if (retenues.length >= 3) break;
    if (disponibles.has(cle) && !retenues.includes(cle)) retenues.push(cle);
  }
  return {
    cartes: retenues.map((c) => disponibles.get(c)!),
    catalogue: Array.from(disponibles.values()).map(({ cle, famille, libelle }) => ({ cle, famille, libelle })),
    favoris,
    choix: { cartes: retenues, favori },
  };
}
