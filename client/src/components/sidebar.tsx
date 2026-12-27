// Navigation des pages : la pilule des 5 espaces. Contrat gardé avec les pages, qui la posent
// en premier enfant de leur rangée flex : au-dessus de 768 px, une colonne de 76 px avec la
// pilule centrée en hauteur à 16 px du bord ; en dessous, la colonne disparaît et la pilule
// est fixe en bas de l'écran.
import PiluleNavigation from "@/components/navigation/PiluleNavigation";
import BarreLaterale from "@/components/navigation/BarreLaterale";
import BarreTelephone from "@/components/navigation/BarreTelephone";
import { useAccueilV2Actif } from "@/lib/accueil";
import { useStrategiesActif } from "@/lib/strategies";
import { useIsMobile } from "@/hooks/use-mobile";

interface SidebarProps {
  onSearchClick?: () => void;
}

export default function Sidebar({ onSearchClick }: SidebarProps) {
  const v2 = useAccueilV2Actif();
  const strategies = useStrategiesActif();
  const telephone = useIsMobile();
  if (v2 && strategies && telephone) return <BarreTelephone onSearchClick={onSearchClick} />;
  // Accueil v2 : barre pleine hauteur avec libellés au-dessus de 768 px ; la pilule du bas en dessous.
  if (v2 && !telephone) {
    return (
      <div className="hidden shrink-0 md:block md:h-full">
        <BarreLaterale onSearchClick={onSearchClick} />
      </div>
    );
  }
  return (
    <div className="shrink-0 md:flex md:h-full md:w-[76px] md:items-center md:pl-4">
      <PiluleNavigation onSearchClick={onSearchClick} />
    </div>
  );
}
