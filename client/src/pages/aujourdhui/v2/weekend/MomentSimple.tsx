// « Voir du monde », « Bouger » et « Autre chose » : deux champs au plus, un jour, une heure.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { BTN, CHAMP_W, Titre, type PropsChoix } from "./commun";
import { FormulaireChoix } from "./Moment";

export function MomentSimple({ choix, ...p }: PropsChoix & { choix: "monde" | "bouger" | "autre" }) {
  const { t } = useTranslation();
  const [qui, setQui] = useState("");
  const [quoi, setQuoi] = useState("");
  const preparer = () => {
    if (choix === "autre" && !quoi.trim()) return t("weekend.form.manquePhrase");
    return { choix, ...(quoi.trim() ? { quoi: quoi.trim() } : {}), ...(choix === "monde" && qui.trim() ? { qui: qui.trim() } : {}) };
  };
  const { derniersBouger } = p.vue;
  return (
    <>
      <div>
        <Titre>{t(`weekend.choix.${choix}`)}</Titre>
        {choix !== "bouger" && <p>{t(`weekend.${choix}.aide`)}</p>}
      </div>
      <FormulaireChoix {...p} heureDefaut="15:00" preparer={preparer}>
        <div className={choix === "monde" ? "grid gap-3 sm:grid-cols-2" : ""}>
          {choix === "monde" && (
            <label className="block font-semibold">{t("weekend.monde.qui")}
              <input value={qui} maxLength={80} autoCapitalize="words" autoComplete="off" onChange={(e) => setQui(e.target.value)} placeholder={t("weekend.monde.exempleQui")} className={CHAMP_W} />
            </label>
          )}
          <label className="block font-semibold">{t(`weekend.${choix}.quoi`)}
            <input value={quoi} maxLength={200} autoComplete="off" onChange={(e) => setQuoi(e.target.value)} placeholder={t(choix === "monde" ? "weekend.monde.exempleQuoi" : `weekend.${choix}.exemple`)} className={CHAMP_W} />
          </label>
        </div>
        {choix === "bouger" && derniersBouger.length > 0 && (
          <div role="group" aria-label={t("weekend.bouger.derniers")}>
            <p className="mb-2">{t("weekend.bouger.derniers")}</p>
            <div className="flex flex-wrap gap-2.5">
              {derniersBouger.map((d) => <button key={d} type="button" aria-pressed={quoi === d} className={`${BTN} [overflow-wrap:anywhere] aria-pressed:border-primary aria-pressed:bg-white`} onClick={() => setQuoi(d)}>{d}</button>)}
            </div>
          </div>
        )}
      </FormulaireChoix>
    </>
  );
}
