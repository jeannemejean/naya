// Un projet en pause : la page le dit d'abord, et le seul geste utile est de le reprendre.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { VueStrategie } from "@shared/strategie/vue";
import { BOUTON_FORT } from "@/components/strategies/formes";
import { jourLong } from "@/lib/strategies-textes";
import { DialogueReprise, useReprendre } from "@/pages/projets/Dialogues";

export default function EnPause({ projet, vue }: { projet: { id: number; name: string }; vue: VueStrategie }) {
  const { t, i18n } = useTranslation();
  const [demander, setDemander] = useState(false);
  const reprendre = useReprendre();
  const { depuis, campagnes } = vue.pause!, qui = { id: projet.id, nom: projet.name };
  return (
    <section aria-label={t("strategies.pause.etat")} className="flex flex-wrap items-center justify-between gap-4 rounded-carte bg-accent p-5 text-foreground sm:p-6">
      <div className="min-w-0 max-w-[62ch]">
        <p className="font-semibold">{depuis ? t("strategies.pause.depuis", { jour: jourLong(i18n.language, vue.aujourdhui, depuis) }) : t("strategies.pause.sansDate")}</p>
        <p className="mt-1">{t("strategies.pause.explique")}</p>
      </div>
      <button type="button" className={BOUTON_FORT} disabled={reprendre.isPending} onClick={() => (campagnes ? setDemander(true) : reprendre.mutate({ projet: qui, campagnes: false }))}>{t("strategies.reprise.confirmer")}</button>
      {demander && <DialogueReprise projet={{ ...qui, campagnes }} onFermer={() => setDemander(false)} />}
    </section>
  );
}
