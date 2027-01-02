// Style aquarelle : sur ordinateur, pour les comptes listés. La classe « aquarelle » est posée sur <html>.
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAquarellePermise } from "./accueil";
import { oublierAquarelle } from "./aquarelle-memoire";

export { MEMOIRE_AQUARELLE, oublierAquarelle } from "./aquarelle-memoire";

/** Les liens envoyés aux clients (rapport, validation) gardent leur style. */
const estPublic = (chemin: string) => chemin.startsWith("/rapport/") || chemin.startsWith("/v/");

export function aquarelleVisible(x: { permis: boolean; connecte: boolean; telephone: boolean; chemin: string }): boolean {
  return x.permis && x.connecte && !x.telephone && !estPublic(x.chemin);
}

/** Pose ou retire la classe. Tant que la session se vérifie, on garde ce qu'index.html a posé : pas d'aller-retour visible.
 *  Session absente ou expirée : on oublie aussi la mémoire, pour que le compte suivant n'en voie rien. */
export function accorderAquarelle(x: { enCours: boolean; connecte: boolean; visible: boolean }, classes: Pick<DOMTokenList, "toggle">): void {
  if (x.enCours) return;
  classes.toggle("aquarelle", x.visible);
  if (!x.connecte) oublierAquarelle();
}

export function useAquarelle(): boolean {
  const { isAuthenticated } = useAuth();
  const permis = useAquarellePermise(isAuthenticated);
  const telephone = useIsMobile();
  const [chemin] = useLocation();
  return aquarelleVisible({ permis, connecte: isAuthenticated, telephone, chemin });
}
