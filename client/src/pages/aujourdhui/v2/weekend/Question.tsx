// Le vendredi : « Ce week-end, tu as envie de quoi ? » Un seul choix.
import { useTranslation } from "react-i18next";
import type { Choix } from "@shared/weekend";
import type { VueWeekend } from "@/lib/weekend";
import { BTN, LIEN_W, TEXTE_LIBRE, Titre } from "./commun";

const CHOIX: Choix[] = ["cuisiner", "monde", "bouger", "rien", "autre"];

export function Question({ vue, occupe, onChoisir, onPasMaintenant }: { vue: VueWeekend; occupe: boolean; onChoisir: (c: Choix) => void; onPasMaintenant: () => void }) {
  const { t } = useTranslation();
  const { rappel } = vue;
  return (
    <>
      <div>
        <Titre>{t("weekend.question.titre")}</Titre>
        {/* Une version flemme n'a pas cuisiné le plat prévu : il n'est pas nommé. */}
        <p className={TEXTE_LIBRE}>
          {!rappel ? t("weekend.question.aide") : rappel.reponse === "flemme" ? t("weekend.question.rappelFlemme") : t("weekend.question.rappelFait", { titre: rappel.titre })}
        </p>
      </div>
      <div className="flex flex-wrap gap-2.5">
        {CHOIX.map((c) => <button key={c} type="button" className={BTN} disabled={occupe} onClick={() => onChoisir(c)}>{t(`weekend.choix.${c}`)}</button>)}
      </div>
      <button type="button" className={LIEN_W} disabled={occupe} onClick={onPasMaintenant}>{t("weekend.question.pasMaintenant")}</button>
    </>
  );
}
