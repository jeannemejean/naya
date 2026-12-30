// Le jour venu : le premier geste, et une version flemme qui compte autant.
import { useTranslation } from "react-i18next";
import type { Weekend } from "@shared/weekend";
import { majuscule } from "@/lib/strategies-textes";
import { BTN, BTN_FORT, GESTES, LIEN_W, momentDe, Titre, titreDuChoix, valeursQuand } from "./commun";
import { LienAgenda, MessageACopier, PremierGeste } from "./Prepare";

export function Jour({ w, aujourdhui, principale, occupe, onRecette, onFlemme, onFait, onPasCetteFois }: {
  w: Weekend; aujourdhui: string; principale: "recette" | "flemme" | "fait"; occupe: boolean;
  onRecette: () => void; onFlemme: () => void; onFait: () => void; onPasCetteFois: () => void;
}) {
  const { t, i18n } = useTranslation();
  const y = <button key="y" type="button" className={principale === "recette" ? BTN_FORT : BTN} onClick={onRecette}>{t("weekend.jour.yAller")}</button>;
  const flemme = <button key="f" type="button" className={principale === "flemme" ? BTN_FORT : BTN} disabled={occupe} onClick={onFlemme}>{t("weekend.jour.flemme")}</button>;
  return (
    <>
      <div>
        <p>{majuscule(t("weekend.quand", valeursQuand(i18n.language, momentDe(w))))}</p>
        <Titre>{titreDuChoix(t, w)}</Titre>
      </div>
      <PremierGeste w={w} />
      {/* Décidé le jour même, l'écran « décidé » ne s'est jamais affiché : le message est ici aussi. */}
      {w.choix === "monde" && <MessageACopier w={w} aujourdhui={aujourdhui} />}
      <div className={GESTES}>
        {principale === "fait" ? <button type="button" className={BTN_FORT} disabled={occupe} onClick={onFait}>{t("weekend.jour.fait")}</button>
          : principale === "flemme" ? [flemme, y] : [y, flemme]}
        <button type="button" className={LIEN_W} disabled={occupe} onClick={onPasCetteFois}>{t("weekend.jour.pasCetteFois")}</button>
        <LienAgenda className={LIEN_W} />
      </div>
    </>
  );
}

export function Flemme({ occupe, onFait, onRevenir }: { occupe: boolean; onFait: () => void; onRevenir: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <div>
        <p>{t("weekend.jour.flemme")}</p>
        <Titre>{t("weekend.flemme.titre")}</Titre>
      </div>
      <p>{t("weekend.flemme.texte")}</p>
      <div className={GESTES}>
        <button type="button" className={BTN_FORT} disabled={occupe} onClick={onFait}>{t("weekend.jour.fait")}</button>
        <button type="button" className={LIEN_W} disabled={occupe} onClick={onRevenir}>{t("weekend.flemme.revenir")}</button>
      </div>
    </>
  );
}
