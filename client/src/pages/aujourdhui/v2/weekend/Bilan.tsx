// Dimanche soir : une question en un appui, puis ce qui suit la réponse. Aucun compte, aucun reproche.
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import type { Raison, Reponse, Weekend } from "@shared/weekend";
import { lienDepot } from "@/lib/weekend";
import { BTN, BTN_FORT, GESTES, LIEN_W, Titre, titreDuChoix } from "./commun";

export function Bilan({ w, occupe, onRepondre }: { w: Weekend; occupe: boolean; onRepondre: (r: Reponse) => void }) {
  const { t } = useTranslation();
  const cuisine = w.choix === "cuisiner";
  return (
    <>
      <Titre>{cuisine ? t("weekend.bilan.titre", { titre: titreDuChoix(t, w) }) : t("weekend.bilan.titreAutre")}</Titre>
      <div className={GESTES}>
        <button type="button" className={BTN} disabled={occupe} onClick={() => onRepondre("fait")}>{t("weekend.bilan.fait")}</button>
        {cuisine && <button type="button" className={BTN} disabled={occupe} onClick={() => onRepondre("flemme")}>{t("weekend.jour.flemme")}</button>}
        <button type="button" className={BTN} disabled={occupe} onClick={() => onRepondre("pas_fait")}>{t("weekend.bilan.pasFait")}</button>
      </div>
    </>
  );
}

const RAISONS: Raison[] = ["pas_envie", "pas_le_temps", "trop_gros", "mieux_a_faire"];

export function ApresReponse({ etape, w, projet, occupe, onRaison, onAnnuler, onFermer }: {
  etape: "bravo" | "pourquoi" | "note"; w: Weekend; projet: number | null; occupe: boolean;
  onRaison: (r: Raison) => void; onAnnuler: () => void; onFermer: () => void;
}) {
  const { t } = useTranslation();
  const cuisine = w.choix === "cuisiner";
  return (
    <>
      <div>
        <Titre>{t(`weekend.bilan.${etape}`)}</Titre>
        <p>{t(etape === "bravo" ? (cuisine ? "weekend.bilan.bravoCuisine" : "weekend.bilan.bravoAutre") : `weekend.bilan.${etape}Aide`)}</p>
      </div>
      {etape === "pourquoi" && (
        <div className={GESTES}>
          {RAISONS.map((r) => <button key={r} type="button" className={BTN} disabled={occupe} onClick={() => onRaison(r)}>{t(`weekend.raisons.${r}`)}</button>)}
        </div>
      )}
      <div className={GESTES}>
        {etape === "bravo" && cuisine && <Link href={lienDepot(projet)} className={BTN_FORT}>{t("weekend.recette.deposer")}</Link>}
        <button type="button" className={LIEN_W} disabled={occupe} onClick={onFermer}>{t("weekend.fermer")}</button>
        <button type="button" className={LIEN_W} disabled={occupe} onClick={onAnnuler}>{t("weekend.annuler")}</button>
      </div>
    </>
  );
}
