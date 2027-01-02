// « Trier » : Naya propose qui garder et qui écarter, on change ce qui ne va pas, on valide une fois.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import { ArrowLeft, Loader2 } from "lucide-react";
import type { PersonneFil } from "@shared/fil-prospection";
import { BOUTON, BOUTON_FORT, CARTE, GRIS, LIEN, TITRE_PAGE } from "@/components/strategies/formes";
import { cn } from "@/lib/utils";
import { annoncer, annoncerRefus } from "./annonce";
import { ligne, urlCampagne } from "./fil-affichage";
import FicheDuFil from "./FicheDuFil";
import { Chargement, EchecLecture, Groupe, LIGNE, qui } from "./Groupe";
import { useFil, useTrier } from "./useFil";

export default function Trier({ campagne }: { campagne: any }) {
  const { t, i18n } = useTranslation();
  const [, naviguer] = useLocation();
  const { data, isError, isFetching, refetch } = useFil(campagne.id);
  const trier = useTrier(campagne.id);
  /** Seulement ce qu'elle a changé : une personne arrivée entre-temps garde l'avis de Naya. */
  const [change, setChange] = useState<Record<number, boolean>>({});
  const [ouverte, setOuverte] = useState<number | null>(null);
  const aTrier = (data?.personnes ?? []).filter((p) => p.motif === "trier");
  const garde = (p: PersonneFil) => change[p.id] ?? p.avis === "garder";
  const garder = aTrier.filter(garde), ecarter = aTrier.filter((p) => !garde(p));
  const retour = () => naviguer(urlCampagne(campagne.id));
  const valider = () => trier.mutate({ garder: garder.map((p) => p.id), ecarter: ecarter.map((p) => p.id) }, {
    onSuccess: (r) => { annoncer(t, t("prospectionFil.tri.fait", { garder: r.gardes.length, ecarter: r.ecartes.length })); retour(); },
    onError: (e) => annoncerRefus(t, e),
  });
  const rangee = (p: PersonneFil) => (
    <li key={p.id} className={cn(LIGNE, "grid grid-cols-1 items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto]")}>
      <div className="min-w-0">
        <button type="button" className="rounded-sm text-left font-semibold hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setOuverte(p.id)}>{p.nom}</button>
        <p className={cn("text-[14.5px]", GRIS)}>{qui(p)}</p>
        <p>{ligne(t, i18n.language, p)}</p>
      </div>
      <button type="button" className={cn(BOUTON, "justify-self-start sm:justify-self-end")} onClick={() => setChange((c) => ({ ...c, [p.id]: !garde(p) }))}>
        {t(garde(p) ? "prospectionFil.tri.plutotEcarter" : "prospectionFil.tri.plutotGarder")}<span className="sr-only"> : {p.nom}</span>
      </button>
    </li>
  );
  return (
    <div className="max-w-[800px]">
      <button type="button" className={cn(LIEN, "mb-3 gap-2 no-underline hover:underline")} onClick={retour}><ArrowLeft className="h-5 w-5" aria-hidden />{campagne.name}</button>
      {!data ? (isError ? <EchecLecture occupe={isFetching} onReessayer={() => refetch()} /> : <Chargement />) : !aTrier.length ? (
        <section className={cn(CARTE, "p-6")}><p className="mb-4">{t("prospectionFil.tri.vide")}</p><button type="button" className={BOUTON_FORT} onClick={retour}>{campagne.name}</button></section>
      ) : (
        <>
          <h1 className={TITRE_PAGE}>{t("prospectionFil.aToi.trier", { count: aTrier.length })}</h1>
          <p className="mb-6 mt-1 text-[17px] font-medium">{t("prospectionFil.tri.chapo")} <span className="mot-accent">{t("prospectionFil.tri.chapoAccent")}</span></p>
          {garder.length > 0 && <Groupe titre={t("prospectionFil.tri.garder", { count: garder.length })} texte={t("prospectionFil.tri.garderTexte")}><ul>{garder.map(rangee)}</ul></Groupe>}
          {ecarter.length > 0 && <Groupe titre={t("prospectionFil.tri.ecarter", { count: ecarter.length })} texte={t("prospectionFil.tri.ecarterTexte")}><ul>{ecarter.map(rangee)}</ul></Groupe>}
          <div className={cn(CARTE, "z-10 flex flex-wrap items-center gap-3 px-5 py-3.5 shadow-cocon md:sticky md:bottom-3")}>
            <p role="status" className={cn("flex-[1_1_200px]", GRIS)}>{t("prospectionFil.tri.bilan", { garder: garder.length, ecarter: ecarter.length })}</p>
            <button type="button" className={BOUTON_FORT} disabled={trier.isPending} onClick={valider}>{trier.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t("prospectionFil.tri.valider")}</button>
          </div>
        </>
      )}
      <FicheDuFil id={ouverte} onFermer={() => setOuverte(null)} />
    </div>
  );
}
