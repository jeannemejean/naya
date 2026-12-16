// Dans un jour de la Semaine : ce qui sort ce jour-là (posts, messages), à côté des tâches.
import { useTranslation } from "react-i18next";
import { regrouperSortis, type PointParcours } from "@shared/parcours";
import { LignePoint } from "@/components/parcours/LignePoint";

export function CeQuiSort({ points, avecProjet }: { points: PointParcours[]; avecProjet: boolean }) {
  const { t } = useTranslation();
  if (points.length === 0) return null;
  return (
    <div className="mt-3 border-t border-border/60 pt-3">
      <h3 className="text-[14px] font-semibold text-muted-foreground">{t("parcours.semaine.ceQuiSort")}</h3>
      <ul className="-mx-2 grid gap-x-3 md:grid-cols-2">
        {regrouperSortis(points).map((p) => <li key={p.cle} className="min-w-0"><LignePoint point={p} avecProjet={avecProjet} /></li>)}
      </ul>
    </div>
  );
}
