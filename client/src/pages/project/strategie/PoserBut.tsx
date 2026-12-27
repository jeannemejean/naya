// Étape 1 : ce que la personne veut obtenir, à quoi elle verra que ça marche, combien et pour quand.
import { useTranslation } from "react-i18next";
import type { Brouillon } from "@shared/strategie/types";
import type { VueStrategie } from "@shared/strategie/vue";
import { ChampNombre } from "@/components/strategies/ChampNombre";
import { BOUTON_FORT, CHAMP, GRIS } from "@/components/strategies/formes";
import ChoixMesure from "./ChoixMesure";
import { changerMesure, phraseRythme, type CodePose } from "./poser-logique";

type Props = { b: Brouillon; vue: VueStrategie; probleme: CodePose | null; changer: (c: Partial<Brouillon>, toutDeSuite?: boolean) => void; changerObjectif: (id: number | null) => void; suivant: () => void };
export default function PoserBut({ b, vue, probleme, changer, changerObjectif, suivant }: Props) {
  const { t, i18n } = useTranslation();
  const rythme = phraseRythme(t, i18n.language, b, vue), repris = vue.attente.find((g) => g.id === b.goalId);
  const faux = (...codes: CodePose[]) => (probleme && codes.includes(probleme) ? { "aria-invalid": true, "aria-describedby": "erreur-pose" } : {});
  const erreur = (...codes: CodePose[]) => probleme && codes.includes(probleme) && <p id="erreur-pose" role="alert" className="mt-2 text-destructive">{t(`strategies.refus.${probleme}`)}</p>;
  return (
    <form className="space-y-7" noValidate onSubmit={(e) => { e.preventDefault(); suivant(); }}>
      {vue.attente.length > 0 && (
        <label className="block font-semibold">{t("strategies.poser.but.objectif")}
          <select className={`mt-1 font-normal ${CHAMP}`} value={b.goalId ?? ""} onChange={(e) => changerObjectif(e.target.value ? Number(e.target.value) : null)}>
            {b.goalId !== null && !repris && <option value={b.goalId}>{b.but}</option>}
            {vue.attente.map((g) => <option key={g.id} value={g.id}>{g.titre}</option>)}
            <option value="">{t("strategies.poser.but.autre")}</option>
          </select>
        </label>
      )}
      <div>
        <label className="block font-semibold" htmlFor="poser-but">{t("strategies.poser.but.mots")}</label>
        <input id="poser-but" className={`mt-1 ${CHAMP}`} maxLength={200} value={b.but} placeholder={t("strategies.poser.but.exemple")} {...faux("but_vide")} onChange={(e) => changer({ but: e.target.value })} />
        {erreur("but_vide")}
      </div>
      <div id="poser-mesure" tabIndex={-1} className="focus:outline-none">
        <ChoixMesure detail mesures={vue.mesures} choix={b} onChange={(c) => changer(changerMesure(b, c), c.mesure !== b.mesure)} erreur={probleme === "mesure_manque" || probleme === "unite_manque" ? t(`strategies.refus.${probleme}`) : null} />
        {b.mesure === "main" && (
          <label className="mt-4 block font-semibold">{t("strategies.poser.depart")}
            <ChampNombre className="mt-1 max-w-[180px]" valeur={b.depart} onValeur={(depart) => changer({ depart })} />
          </label>
        )}
      </div>
      <fieldset>
        <legend className="font-semibold">{t("strategies.poser.but.combien")}</legend>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <ChampNombre key={b.mesure} id="poser-cible" aria-label={t("strategies.poser.but.cible")} className="max-w-[130px]" valeur={b.cible} onValeur={(cible) => changer({ cible, arret: null })} {...faux("cible_manque", "cible_atteinte")} />
          <span>{t("strategies.poser.but.avantLe")}</span>
          <input id="poser-date" type="date" aria-label={t("strategies.poser.but.date")} min={vue.aujourdhui} className={`max-w-[190px] ${CHAMP}`} value={b.echeance ?? ""} {...faux("date_manque", "date_passee")} onChange={(e) => changer({ echeance: e.target.value || null, arret: null })} />
        </div>
        {erreur("cible_manque", "cible_atteinte", "date_manque", "date_passee")}
        <p className={`mt-2 min-h-[22px] text-[14px] ${GRIS}`}>{rythme}</p>
      </fieldset>
      <div className="flex justify-end"><button type="submit" className={`w-full sm:w-auto ${BOUTON_FORT}`}>{t("strategies.poser.continuer")}</button></div>
    </form>
  );
}
