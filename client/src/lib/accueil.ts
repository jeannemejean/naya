// Accueil v2 (spec 2026-12-06-accueil-nouveau-look) : données de l'accueil et entrées de la barre.
import { useQuery } from "@tanstack/react-query";
import type { Carte, ChoixAccueil, EntreeCatalogue, FavoriAccueil, LigneNaya } from "@shared/accueil";
import type { Espace } from "./espaces";
import { aquarelleEnMemoire, retenirAquarelle } from "./aquarelle-memoire";

export type PublicationAuto = { id: number; titre: string; heure: string; reseau: string };
export type DonneesAccueil =
  | { actif: false }
  | { actif: true; cartes: Carte[]; catalogue: EntreeCatalogue[]; favoris: FavoriAccueil[]; choix: ChoixAccueil | null;
      lignes: LigneNaya[]; publications: PublicationAuto[]; repris: number };

export const CLE_ACCUEIL = ["/api/accueil"];

/** Lève sur une réponse en erreur : un rechargement raté garde les dernières données (pas de rebascule). */
export async function lireAccueil(): Promise<DonneesAccueil> {
  const r = await fetch("/api/accueil", { credentials: "include" });
  if (!r.ok) throw new Error(`accueil_${r.status}`);
  return r.json();
}

/** Les données de l'accueil v2, lues seulement sous interrupteur. */
export function useAccueil(actif: boolean) {
  return useQuery<DonneesAccueil>({
    queryKey: CLE_ACCUEIL, queryFn: lireAccueil, enabled: actif, staleTime: 60_000, refetchInterval: actif ? 120_000 : false,
    retry: 1, throwOnError: false,
  });
}

// Le dernier état connu, gardé par le navigateur : sans lui, chaque ouverture montrait l'accueil
// d'avant (et lançait toutes ses lectures) le temps que le serveur réponde, puis sautait au nouveau.
const MEMOIRE_ACTIF = "naya_accueil_v2";
function actifEnMemoire(): boolean {
  try { return localStorage.getItem(MEMOIRE_ACTIF) === "1"; } catch { return false; }
}

export type EtatAccueil = { actif: boolean; aquarelle?: boolean };

/** Lève sur une réponse en erreur : un 502 n'est pas « désactivé » (retenu jusqu'au rechargement). */
export async function lireActif(): Promise<EtatAccueil> {
  const r = await fetch("/api/accueil/actif", { credentials: "include" });
  if (!r.ok) throw new Error(`${r.status}: accueil/actif`);
  const etat = await r.json() as EtatAccueil;
  retenirAquarelle(etat.aquarelle === true);
  try { localStorage.setItem(MEMOIRE_ACTIF, etat.actif ? "1" : "0"); } catch { /* stockage bloqué : on s'en passe */ }
  return etat;
}

function useEtatAccueil(enabled = true): EtatAccueil | undefined {
  return useQuery<EtatAccueil>({
    queryKey: ["/api/accueil/actif"], queryFn: lireActif, enabled, staleTime: Infinity, throwOnError: false,
    // Tant qu'aucune réponse n'est arrivée, on redemande ; ensuite, plus jamais.
    refetchInterval: (q) => (q.state.data === undefined ? 30_000 : false),
  }).data;
}

/** L'accès au style aquarelle ; sans réponse du serveur, le dernier état connu. */
export function useAquarellePermise(connecte: boolean): boolean {
  const data = useEtatAccueil(connecte); // hors connexion : la route répond 401, on ne la relance pas pour rien
  return data ? data.aquarelle === true : aquarelleEnMemoire();
}

/** Léger (sans données) : pour la barre latérale et le thème, sur toutes les pages. */
export function useAccueilV2Actif(): boolean {
  const data = useEtatAccueil();
  return data ? data.actif === true : actifEnMemoire();
}

export type EntreeBarre = { id: string; cle: string; href: string };

/** Les entrées de la barre latérale ; en v2, « Bilan » juste après l'accueil, sauf avec les stratégies. */
export function entreesBarre(espaces: Pick<Espace, "id" | "cle" | "href">[], v2: boolean, strategies = false): EntreeBarre[] {
  const e: EntreeBarre[] = espaces.map(({ id, cle, href }) => ({ id, cle, href }));
  if (v2 && !strategies) e.splice(1, 0, { id: "bilan", cle: "navigation.bilan", href: "/bilan" });
  return e;
}
