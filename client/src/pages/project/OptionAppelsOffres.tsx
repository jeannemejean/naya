// « Ce projet répond à des appels d'offres » : l'onglet n'apparaît que là où il sert.
import { useId } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { CARTE, GRIS } from "@/components/strategies/formes";
import { apiRequest } from "@/lib/queryClient";
import { rafraichir } from "@/lib/strategies";

export default function OptionAppelsOffres({ projectId, active }: { projectId: number; active: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  const qc = useQueryClient();
  const changer = useMutation({
    mutationFn: (appelsOffres: boolean) => apiRequest("PATCH", `/api/projects/${projectId}`, { appelsOffres }),
    onSettled: () => rafraichir(qc),
  });
  return (
    <section className={`${CARTE} flex items-center justify-between gap-4 p-5 sm:px-6`}>
      <div>
        <label htmlFor={id} className="font-semibold">{t("strategies.page.appelsOffres.titre")}</label>
        <p id={`${id}-aide`} className={`text-[14px] ${GRIS}`}>{t("strategies.page.appelsOffres.aide")}</p>
      </div>
      <Switch id={id} aria-describedby={`${id}-aide`} checked={changer.isPending ? changer.variables : active} disabled={changer.isPending} onCheckedChange={(v) => changer.mutate(v)} />
    </section>
  );
}
