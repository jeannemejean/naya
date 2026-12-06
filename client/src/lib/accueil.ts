// Accueil v2 (spec 2026-12-06-accueil-nouveau-look) : données de l'accueil et entrées de la barre.
import { useQuery } from "@tanstack/react-query";
import type { Carte, ChoixAccueil, EntreeCatalogue, FavoriAccueil, LigneNaya } from "@shared/accueil";
import type { Espace } from "./espaces";

export type PublicationAuto = { id: number; titre: string; heure: string; reseau: string };
export type DonneesAccueil =
  | { actif: false }
  | { actif: true; cartes: Carte[]; catalogue: EntreeCatalogue[]; favoris: FavoriAccueil[]; choix: ChoixAccueil | null;
      lignes: LigneNaya[]; publications: PublicationAuto[]; repris: number };

export const CLE_ACCUEIL = ["/api/accueil"];

async function lireAccueil(): Promise<DonneesAccueil> {
  const r = await fetch("/api/accueil", { credentials: "include" });
  if (!r.ok) return { actif: false };
  return r.json();
}

export function useAccueil() {
  return useQuery<DonneesAccueil>({ queryKey: CLE_ACCUEIL, queryFn: lireAccueil, staleTime: 60_000, refetchInterval: 120_000 });
}

/** Léger (sans données) : pour la barre latérale et le thème, sur toutes les pages. */
export function useAccueilV2Actif(): boolean {
  const { data } = useQuery<{ actif: boolean }>({
    queryKey: ["/api/accueil/actif"],
    queryFn: async () => { const r = await fetch("/api/accueil/actif", { credentials: "include" }); return r.ok ? r.json() : { actif: false }; },
    staleTime: Infinity,
  });
  return data?.actif === true;
}

export type EntreeBarre = { id: string; cle: string; href: string };

/** Les entrées de la barre latérale ; en v2, « Bilan » juste après l'accueil. */
export function entreesBarre(espaces: Pick<Espace, "id" | "cle" | "href">[], v2: boolean): EntreeBarre[] {
  const e: EntreeBarre[] = espaces.map(({ id, cle, href }) => ({ id, cle, href }));
  if (v2) e.splice(1, 0, { id: "bilan", cle: "navigation.bilan", href: "/bilan" });
  return e;
}
