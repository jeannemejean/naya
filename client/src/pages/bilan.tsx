// Bilan (spec 2026-12-06-accueil-nouveau-look, objectif 7) : ce qui a quitté l'accueil sans geste à
// faire aujourd'hui — pannes, chantiers à l'arrêt, objectifs oubliés, création, indicateurs — et le
// coup d'œil de la semaine. Rien de nouveau : les blocs d'avant, rangés ici.
import { useTranslation } from "react-i18next";
import Sidebar from "@/components/sidebar";
import { useProject } from "@/lib/project-context";
import { formatLocalDate } from "@/lib/dateUtils";
import { BlocMatinFil } from "./aujourdhui/BlocMatinFil";
import { Capsules } from "./aujourdhui/Capsules";

function semaine(d: Date) {
  const lundi = new Date(d);
  lundi.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const dimanche = new Date(lundi);
  dimanche.setDate(lundi.getDate() + 6);
  return { lundi: formatLocalDate(lundi), dimanche: formatLocalDate(dimanche) };
}

export default function Bilan({ onSearchClick }: { onSearchClick?: () => void }) {
  const { t } = useTranslation();
  const { activeProjectId } = useProject();
  const maintenant = new Date();
  const { lundi, dimanche } = semaine(maintenant);
  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <div className="min-w-0 flex-1 overflow-y-auto">
        <main className="mx-auto w-full max-w-[900px] space-y-5 px-4 pb-28 pt-6 sm:px-6 md:pb-10">
          <header>
            <h1 className="font-accueil text-[30px] leading-tight text-foreground">{t("bilan.titre")}</h1>
            <p className="mt-1 text-[15px] text-muted-foreground">{t("bilan.intro")}</p>
          </header>
          <BlocMatinFil seulement={["pannes", "chantiersBloques", "oublis", "creationAlertes", "aValider", "indicateurs"]} />
          <Capsules aujourdhui={formatLocalDate(maintenant)} lundi={lundi} dimanche={dimanche} activeProjectId={activeProjectId} />
        </main>
      </div>
    </div>
  );
}
