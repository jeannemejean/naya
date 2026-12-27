// Modifier une stratégie : sa fin et le temps qu'elle prend. L'effet sur le planning s'affiche avant
// d'appliquer ; la date de départ reste visible à côté de la nouvelle.
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { jourPlus } from "@shared/strategie/jours";
import type { ApercuModification, VueStrategie } from "@shared/strategie/vue";
import { Fenetre } from "@/components/strategies/Fenetre";
import { ChoixHeures } from "@/components/strategies/ChoixHeures";
import { BOUTON, BOUTON_FORT, CHAMP, GRIS, LIEN } from "@/components/strategies/formes";
import { apiRequest } from "@/lib/queryClient";
import { annoncer, raisonRefus, useGeste } from "@/lib/strategies-gestes";
import { jourLong } from "@/lib/strategies-textes";
import { corpsModification, effetEnPhrases, type CorpsModification } from "./modifier-logique";

type Props = { vue: VueStrategie; proposee?: string | null; onFermer: () => void };
const ATTENTE_MS = 350;

export function FormulaireModifier({ vue, proposee, onFermer }: Props) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const st = vue.strategie!, l = i18n.language, jour = (j: string) => jourLong(l, vue.aujourdhui, j);
  const [echeance, setEcheance] = useState(proposee || st.echeance), [heures, setHeures] = useState(st.heuresSemaine), [raison, setRaison] = useState("");
  const corps = corpsModification(st, { echeance, heures }), cle = JSON.stringify(corps);
  // Une date se tape chiffre par chiffre : l'effet se calcule quand elle ne bouge plus.
  const [pose, setPose] = useState(cle);
  useEffect(() => { const m = setTimeout(() => setPose(cle), ATTENTE_MS); return () => clearTimeout(m); }, [cle]);
  const { data, error, isFetching } = useQuery<ApercuModification>({
    queryKey: ["modifier-apercu", st.id, pose], enabled: pose !== "null", staleTime: 0, gcTime: 0, retry: false, throwOnError: false, placeholderData: keepPreviousData,
    queryFn: async () => (await apiRequest("POST", `/api/strategies/${st.id}/modifier/apercu`, JSON.parse(pose))).json(),
  });
  const pret = !!corps && cle === pose && !isFetching && !!data && !error && !data.tropCourte;
  const appliquer = useGeste<CorpsModification & { raison?: string }, ApercuModification>(
    (c) => ["POST", `/api/strategies/${st.id}/modifier`, c],
    (r) => { onFermer(); annoncer(t, qc, `${t("strategies.modifier.fait")} ${effetEnPhrases(t, l, vue.aujourdhui, { ...r, minutes: null, arret: null }, null)[0]}`, () => apiRequest("POST", `/api/strategies/${st.id}/annuler`, { geste: "modification" })); });

  return (
    <form className="space-y-5" noValidate onSubmit={(e) => { e.preventDefault(); if (corps && pret && !appliquer.isPending) appliquer.mutate({ ...corps, ...(raison.trim() ? { raison: raison.trim() } : {}) }); }}>
      <div>
        <label htmlFor="modifier-date" className="font-semibold">{t("strategies.modifier.date")}</label>
        <p id="modifier-date-aide" className={`text-[14px] ${GRIS}`}>{t("strategies.modifier.dateActuelle", { jour: jour(st.echeance) })}</p>
        <input id="modifier-date" type="date" aria-describedby="modifier-date-aide" className={`mt-1 max-w-[220px] ${CHAMP}`} min={jourPlus(vue.aujourdhui, 1)} value={echeance} onChange={(e) => setEcheance(e.target.value)} />
      </div>
      <fieldset>
        <legend className="font-semibold">{t("strategies.poser.temps.titre")}</legend>
        <ChoixHeures id="modifier-heures" heures={heures} onHeures={setHeures} />
      </fieldset>
      <div>
        <label htmlFor="modifier-raison" className="font-semibold">{t("strategies.modifier.raison")}</label>
        <p id="modifier-raison-aide" className={`text-[14px] ${GRIS}`}>{t("strategies.modifier.raisonAide")}</p>
        <input id="modifier-raison" aria-describedby="modifier-raison-aide" className={`mt-1 ${CHAMP}`} maxLength={300} value={raison} placeholder={t("strategies.modifier.raisonExemple")} onChange={(e) => setRaison(e.target.value)} />
      </div>
      <div role="status" className="rounded-carte bg-accent px-4 py-3 text-foreground">
        <p className="font-semibold">{t("strategies.modifier.effet.titre")}</p>
        {!corps ? <p>{t("strategies.modifier.effet.attente")}</p>
          : error && !isFetching ? <p>{raisonRefus(t, error)}</p>
          : !data || cle !== pose || isFetching ? <p>{t("strategies.modifier.effet.calcul")}</p>
          : data.tropCourte ? (
            <p>{t("strategies.poser.plan.tropCourte", { jour: jour(echeance) })} <button type="button" className={LIEN} onClick={() => setEcheance(data.tropCourte!)}>{t("strategies.poser.plan.repousser", { jour: jour(data.tropCourte) })}</button></p>
          ) : effetEnPhrases(t, l, vue.aujourdhui, data, heures).map((x) => <p key={x}>{x}</p>)}
      </div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" className={BOUTON} onClick={onFermer}>{t("strategies.modifier.rien")}</button>
        <button type="submit" className={BOUTON_FORT} disabled={!pret || appliquer.isPending}>{t("strategies.modifier.appliquer")}</button>
      </div>
    </form>
  );
}

export default function DialogueModifier(p: Props) {
  const { t } = useTranslation();
  return <Fenetre titre={t("strategies.modifier.titre")} aide={t("strategies.modifier.aide")} onFermer={p.onFermer}><FormulaireModifier {...p} /></Fenetre>;
}
