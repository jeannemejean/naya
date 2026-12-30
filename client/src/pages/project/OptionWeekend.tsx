// « Ce projet se fait le week-end » : Naya n'invente plus rien pour lui en semaine. Montré seulement
// si l'option est ouverte au compte ; l'état affiché est toujours celui que le serveur a relu.
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { CARTE, GRIS } from "@/components/strategies/formes";
import { useProjetWeekend, useWeekend } from "@/lib/weekend";
import { ListeRangement } from "@/pages/aujourdhui/v2/weekend/PropositionProjet";

export default function OptionWeekend({ projectId }: { projectId: number }) {
  const { t } = useTranslation();
  const id = useId();
  const actif = useWeekend().data?.actif === true;
  const { etat, regler } = useProjetWeekend(projectId, actif);
  if (!actif || !etat) return null;
  return (
    <section className={`${CARTE} space-y-3 p-5 text-[16px] sm:px-6`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <label htmlFor={id} className="flex min-h-[44px] items-center font-semibold sm:min-h-0">{t("weekend.reglage.titre")}</label>
          <p id={`${id}-aide`} className={GRIS}>{t("weekend.reglage.aide")} {t("weekend.reglage.reversible")}</p>
        </div>
        {/* 24 px à l'œil, 44 px pour le doigt ; un contour, éteint, sur la carte crème. */}
        <Switch id={id} aria-describedby={`${id}-aide`} checked={etat.seFaitLeWeekend} disabled={regler.isPending}
          onCheckedChange={(v) => regler.mutate(v ? "allumer" : "eteindre")}
          className="relative mt-2.5 before:absolute before:-inset-2.5 before:content-[''] sm:mt-0 data-[state=unchecked]:border-[var(--contour)] data-[state=unchecked]:bg-[var(--contour)]" />
      </div>
      <p role="status" className="empty:hidden">{regler.isError ? t("weekend.reglage.rate") : ""}</p>
      {!etat.seFaitLeWeekend && <ListeRangement etat={etat} />}
    </section>
  );
}
