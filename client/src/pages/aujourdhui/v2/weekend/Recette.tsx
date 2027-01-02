// La recette ouverte : les courses à cocher, trois plans à filmer, les étapes.
import { useId, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import type { Weekend } from "@shared/weekend";
import { dureeDite, lienDepot, useCocherCourse, type VueWeekend } from "@/lib/weekend";
import { BTN, BTN_FORT, GESTES, LIEN_W, Titre, titreDuChoix, valeursQuand } from "./commun";

function Numerotee({ lignes }: { lignes: string[] }) {
  return (
    <ol className="list-outside list-decimal space-y-2.5 pl-6 marker:font-semibold">
      {lignes.map((x, i) => <li key={i} className="pl-1 [overflow-wrap:anywhere]">{x}</li>)}
    </ol>
  );
}

function Courses({ vue, w }: { vue: VueWeekend; w: Weekend }) {
  const { t, i18n } = useTranslation();
  const [echec, setEchec] = useState(false);
  const cocher = useCocherCourse(() => setEchec(true));
  const { recette, coches = [], coursesAilleurs } = w.detail;
  const quand = coursesAilleurs ? t("weekend.recette.avecCourses", valeursQuand(i18n.language, coursesAilleurs))
    : vue.courses ? t("weekend.recette.coursesPrevues", valeursQuand(i18n.language, vue.courses)) : t("weekend.recette.dejaTout");
  return (
    <Bloc titre={t("weekend.recette.courses")}>
      <p className="mb-1">{quand}</p>
      <ul>
        {recette!.ingredients.map((x, index) => (
          <li key={index}>
            <label className="flex min-h-[44px] items-start gap-3 py-2.5 sm:min-h-[36px] sm:py-1.5">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" checked={coches.includes(index)}
                onChange={(e) => { setEchec(false); cocher.mutate({ index, coche: e.target.checked }); }} />
              <span className="min-w-0 [overflow-wrap:anywhere]">{x.article}, {x.quantite}</span>
            </label>
          </li>
        ))}
      </ul>
      <p role="status">{echec ? t("weekend.recette.nonCochee") : ""}</p>
    </Bloc>
  );
}

function Bloc({ titre, children }: { titre: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className="min-w-0"><h3 id={id} className="mb-2 text-[16px] font-semibold">{titre}</h3>{children}</section>;
}

export function Recette({ vue, w, occupe, onFait, onFlemme, onFermer }: { vue: VueWeekend; w: Weekend; occupe: boolean; onFait: () => void; onFlemme: () => void; onFermer: () => void }) {
  const { t } = useTranslation();
  const { recette, preparation, idee, sansIa } = w.detail;
  const jour = vue.carte === "jour";
  return (
    <>
      <div>
        <Titre>{titreDuChoix(t, w)}</Titre>
        {recette && idee && !sansIa && <p>{dureeDite(idee.dureeMin)}</p>}
      </div>
      {recette ? (
        <>
          <div className="grid gap-x-7 gap-y-5 sm:grid-cols-2">
            <Courses vue={vue} w={w} />
            <Bloc titre={t("weekend.recette.filmer")}><Numerotee lignes={recette.plans} /></Bloc>
          </div>
          <div className="border-t border-[rgb(var(--naya-olive-rgb)/0.18)] pt-4"><Bloc titre={t("weekend.recette.etapes")}><Numerotee lignes={recette.etapes} /></Bloc></div>
        </>
      ) : <p role="status">{t(preparation === "en_cours" ? "weekend.recette.enCours" : "weekend.recette.sans")}</p>}
      <div className={GESTES}>
        {jour && <button type="button" className={BTN_FORT} disabled={occupe} onClick={onFait}>{t("weekend.jour.fait")}</button>}
        {jour && <button type="button" className={BTN} disabled={occupe} onClick={onFlemme}>{t("weekend.jour.flemme")}</button>}
        {jour && <Link href={lienDepot(vue.projetCuisine)} className={LIEN_W}>{t("weekend.recette.deposer")}</Link>}
        <button type="button" className={jour ? LIEN_W : BTN_FORT} onClick={onFermer}>{t("weekend.recette.fermer")}</button>
      </div>
    </>
  );
}
