// Après « C'est décidé » : ce qui est gardé, ce qui est prêt. Et « rien », et la recette qui s'écrit.
import { useTranslation } from "react-i18next";
import type { Weekend } from "@shared/weekend";
import type { VueWeekend } from "@/lib/weekend";
import { BTN, BTN_FORT, GESTES, LIEN_W, momentDe, phraseAvec, Titre, titreDuChoix, valeursQuand } from "./commun";
import { LienAgenda, MessageACopier, PremierGeste } from "./Prepare";

const INFO = "border-t border-[rgb(var(--naya-olive-rgb)/0.18)] pt-3.5";

export function Decide({ vue, w, attente, occupe, onRecette, onChanger }: { vue: VueWeekend; w: Weekend; attente: boolean; occupe: boolean; onRecette: () => void; onChanger: () => void }) {
  const { t, i18n } = useTranslation();
  const phrase = (cle: string) => phraseAvec(t, cle, titreDuChoix(t, w), valeursQuand(i18n.language, momentDe(w)));
  const cuisine = w.choix === "cuisiner", recette = cuisine && !!w.detail.recette;
  return (
    <>
      {attente ? (
        <div>
          <Titre>{t("weekend.attente.titre")}</Titre>
          <p>{t("weekend.attente.texte")}</p>
          <p className="mt-2 [overflow-wrap:anywhere]">{phrase("weekend.attente.garde")}</p>
        </div>
      ) : (
        <div>
          <Titre>{phrase("weekend.decide.titre")}</Titre>
          <p>{t(recette ? "weekend.decide.pret" : cuisine ? "weekend.decide.sansRecette" : "weekend.decide.garde")}</p>
        </div>
      )}
      {vue.courses && <p className={INFO}>{t(recette ? "weekend.decide.courses" : "weekend.decide.coursesSansListe", valeursQuand(i18n.language, vue.courses))}</p>}
      {w.choix === "monde" && <MessageACopier w={w} aujourdhui={vue.aujourdhui} />}
      {w.choix === "autre" && <PremierGeste w={w} />}
      <div className={GESTES}>
        <LienAgenda className={BTN_FORT} />
        {recette && !attente && <button type="button" className={BTN} onClick={onRecette}>{t("weekend.decide.voirRecette")}</button>}
        {vue.peutChanger && <button type="button" className={LIEN_W} disabled={occupe} onClick={onChanger}>{t("weekend.changer")}</button>}
      </div>
    </>
  );
}

export function Rien({ vue, occupe, onChanger }: { vue: VueWeekend; occupe: boolean; onChanger: () => void }) {
  const { t, i18n } = useTranslation();
  return (
    <>
      <div>
        <Titre>{t("weekend.rien.titre")}</Titre>
        <p>{t("weekend.rien.texte")}</p>
      </div>
      {vue.aPublier.length > 0 && (
        <ul className={INFO}>
          {vue.aPublier.map((m, i) => <li key={i}>{t("weekend.rien.post", valeursQuand(i18n.language, m))}</li>)}
        </ul>
      )}
      {vue.peutChanger && <button type="button" className={LIEN_W} disabled={occupe} onClick={onChanger}>{t("weekend.changer")}</button>}
    </>
  );
}
