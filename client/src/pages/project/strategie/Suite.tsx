// Après une conclusion : ce qui vient d'être appris, et trois suites possibles.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { StrategiePassee, VueStrategie } from "@shared/strategie/vue";
import { BOUTON, BOUTON_FORT, CARTE, GRIS } from "@/components/strategies/formes";
import { Repli } from "@/components/strategies/Repli";
import { useGeste } from "@/lib/strategies-gestes";
import { DialoguePause } from "@/pages/projets/Dialogues";
import LivrablesPanel from "../LivrablesPanel";
import CeQuiAttend from "./CeQuiAttend";
import EtapesEnPlace from "./EtapesEnPlace";
import Passees from "./Passees";

export default function Suite({ projet, vue, derniere, poser }: { projet: { id: number; name: string }; vue: VueStrategie; derniere: StrategiePassee; poser: () => void }) {
  const { t } = useTranslation();
  const [pause, setPause] = useState(false);
  const suivre = useGeste<boolean>((meme) => ["POST", `/api/projects/${projet.id}/strategie/suite`, { de: derniere.id, meme }], poser);
  const changer = derniere.verdict === "echouee", occupe = suivre.isPending || suivre.isSuccess;
  const continuer = <button key="meme" type="button" className={changer ? BOUTON : BOUTON_FORT} disabled={occupe} onClick={() => suivre.mutate(true)}>{t("strategies.suite.continuer")}</button>;
  const autre = <button key="autre" type="button" className={changer ? BOUTON_FORT : BOUTON} disabled={occupe} onClick={() => suivre.mutate(false)}>{t("strategies.suite.autre")}</button>;
  return (
    <div className="space-y-5">
      <section className={`p-5 sm:p-7 ${CARTE}`}>
        <h2 id="titre-suite" tabIndex={-1} className="text-[22px] font-semibold leading-snug focus:outline-none">{t("strategies.suite.titre")}</h2>
        <p className="mt-1.5 max-w-[62ch]">{t("strategies.suite.aucune")}{derniere.lecon ? ` ${t("strategies.suite.appris")}` : ""}</p>
        {derniere.lecon && <p className="mt-3 max-w-[62ch] whitespace-pre-line rounded-champ bg-accent px-4 py-3 [overflow-wrap:anywhere]">{derniere.lecon}</p>}
        <div className="mt-5 flex flex-wrap gap-2.5">
          {changer ? [autre, continuer] : [continuer, autre]}
          <button type="button" className={BOUTON} onClick={() => setPause(true)}>{t("strategies.suite.pause")}</button>
        </div>
        <p className={`mt-3 max-w-[62ch] text-[15px] ${GRIS}`}>{t("strategies.suite.aide")}</p>
      </section>
      {pause && <DialoguePause projet={{ id: projet.id, nom: projet.name }} onFermer={() => setPause(false)} />}
      <div className={`px-5 sm:px-6 ${CARTE}`}>
        <Passees passees={vue.passees} ouvert />
        <Repli titre={t("strategies.attente.tous", { n: vue.attente.length })} ouvert={vue.attente.length > 0}><CeQuiAttend projectId={projet.id} vue={vue} /></Repli>
        <EtapesEnPlace projectId={projet.id} objectifs={vue.attente} saufObjectif={null} />
        <Repli titre={t("strategies.suivre.fichiers")}><LivrablesPanel projectId={projet.id} /></Repli>
      </div>
    </div>
  );
}
