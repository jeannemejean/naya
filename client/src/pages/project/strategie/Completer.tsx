// Un plan d'avant les stratégies avance déjà : il lui manque un chiffre à atteindre pour savoir si ça marche.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { arretPropose } from "@shared/strategie/rythme";
import type { VueStrategie } from "@shared/strategie/vue";
import { BOUTON_FORT, CARTE, CHAMP, GRIS } from "@/components/strategies/formes";
import { useGeste } from "@/lib/strategies-gestes";
import { ceQueCaDonne, jourLong } from "@/lib/strategies-textes";
import ChoixMesure from "./ChoixMesure";
import { corpsCompleter, type CorpsCompleter, type FormeCompleter } from "./completer-logique";

const ETIQUETTE = "block font-semibold";
export default function Completer({ vue }: { vue: VueStrategie }) {
  const { t, i18n } = useTranslation();
  const st = vue.strategie!, l = i18n.language, vus = vue.aCompleter?.signesVus ?? null;
  const conseillee = vue.mesures.find((m) => m.conseillee) ?? null;
  const arret = arretPropose(vue.aujourdhui, st.echeance);
  const [f, setF] = useState<FormeCompleter>({ mesure: conseillee?.mesure ?? null, unite: conseillee?.unite ?? "", depuis: "", depart: "", cible: "", arretDate: arret, arretSeuil: "" });
  const [erreur, setErreur] = useState<string | null>(null);
  const envoyer = useGeste<CorpsCompleter>((c) => ["POST", `/api/strategies/${st.id}/completer`, c]);
  const champ = (k: keyof FormeCompleter) => ({ value: f[k] ?? "", onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const valider = () => {
    const r = corpsCompleter(f, vue);
    setErreur("erreur" in r ? r.erreur : null);
    if ("corps" in r) envoyer.mutate(r.corps);
  };
  return (
    <form className={`space-y-5 p-5 sm:p-6 ${CARTE}`} noValidate onSubmit={(e) => { e.preventDefault(); valider(); }}>
      <h3 className="text-[18px] font-semibold">{t("strategies.completer.titre")}</h3>
      <ChoixMesure mesures={vue.mesures} choix={f} onChange={(c) => setF({ ...f, ...c })} erreur={erreur === "mesure_manque" || erreur === "unite_manque" ? t(`strategies.refus.${erreur}`) : null} />
      {f.mesure === "clients" && vus !== null && vus > 0 && (
        <label className={ETIQUETTE}>{t("strategies.completer.signes", { clients: ceQueCaDonne(t, l, "clients", "", vus), jour: jourLong(l, vue.aujourdhui, st.poseeLe), count: vus })}
          <input inputMode="numeric" className={`mt-1 max-w-[180px] font-normal ${CHAMP}`} placeholder={String(vus)} {...champ("depuis")} />
        </label>
      )}
      {f.mesure === "main" && <label className={ETIQUETTE}>{t("strategies.poser.depart")}<input inputMode="decimal" className={`mt-1 max-w-[180px] font-normal ${CHAMP}`} placeholder="0" {...champ("depart")} /></label>}
      <label className={ETIQUETTE}>{t("strategies.completer.cible", { jour: jourLong(l, vue.aujourdhui, st.echeance) })}
        <input inputMode="decimal" className={`mt-1 max-w-[180px] font-normal ${CHAMP}`} aria-invalid={!!erreur?.startsWith("cible")} aria-describedby="aide-cible" {...champ("cible")} />
        <span id="aide-cible" role={erreur?.startsWith("cible") ? "alert" : undefined} className={`mt-1 block font-normal ${erreur?.startsWith("cible") ? "text-destructive" : `text-[14px] ${GRIS}`}`}>{erreur?.startsWith("cible") ? t(`strategies.refus.${erreur}`) : t("strategies.completer.cibleAide")}</span>
      </label>
      <fieldset>
        <legend className="font-semibold">{t("strategies.poser.arret.titre")}</legend>
        <p className={`text-[14px] ${GRIS}`}>{t("strategies.poser.arret.aide")}</p>
        <div className="mt-2 flex flex-wrap gap-4">
          <label className="text-[14px] font-semibold">{t("strategies.poser.arret.date")}<input type="date" min={vue.aujourdhui} max={st.echeance} className={`mt-1 font-normal ${CHAMP}`} {...champ("arretDate")} /></label>
          <label className="text-[14px] font-semibold">{t("strategies.poser.arret.seuil")}<input inputMode="decimal" className={`mt-1 max-w-[180px] font-normal ${CHAMP}`} {...champ("arretSeuil")} /></label>
        </div>
        {erreur?.startsWith("arret") && <p role="alert" className="mt-2 text-destructive">{t(`strategies.refus.${erreur}`)}</p>}
      </fieldset>
      <button type="submit" className={BOUTON_FORT} disabled={envoyer.isPending}>{t("strategies.completer.envoyer")}</button>
    </form>
  );
}
