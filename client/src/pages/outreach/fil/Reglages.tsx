// « Réglages » d'une campagne : tout ce qui se règle une fois, à l'écart de ce qui se fait chaque jour.
import { useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { RYTHME_MAX } from "@shared/fil-prospection";
import type { Lead } from "@shared/schema";
import { BOUTON, CARTE, CHAMP, GRIS, LIEN, TITRE_PAGE } from "@/components/strategies/formes";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import ApprentissagePanel from "../ApprentissagePanel";
import EnvoiTestDialog from "../dialogs/EnvoiTestDialog";
import SupprimerCampagneDialog from "../dialogs/SupprimerCampagneDialog";
import { estLeadTest } from "../mode-test";
import ResultsTab from "../ResultsTab";
import SequenceTab from "../SequenceTab";
import SourcingAutoCard from "../SourcingAutoCard";
import { useLeads, useUpdateCampaign } from "../useOutreach";
import FicheDuFil from "./FicheDuFil";
import { urlCampagne, type SectionReglages } from "./fil-affichage";
import { useFil, useRythme } from "./useFil";

/** Une partie repliée : son contenu n'est lu qu'une fois ouverte. */
function Partie({ titre, texte, ouverte = false, children }: { titre: string; texte: string; ouverte?: boolean; children: ReactNode }) {
  const [vue, setVue] = useState(ouverte);
  return (
    <details open={ouverte} onToggle={(e) => e.currentTarget.open && setVue(true)} className={cn(CARTE, "mb-4 px-5 sm:px-6")}>
      <summary className="cursor-pointer rounded-sm py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="text-[18px] font-semibold">{titre}</span>
        <span className={cn("block", GRIS)}>{texte}</span>
      </summary>
      {vue && <div className="-mx-1 pb-5">{children}</div>}
    </details>
  );
}

function Rythme({ campagneId }: { campagneId: number }) {
  const { t } = useTranslation();
  const { data } = useFil(campagneId);
  const enregistrer = useRythme(campagneId);
  const [saisi, setSaisi] = useState<string | null>(null);
  const actuel = data?.depart?.parJour;
  const n = Number(saisi ?? actuel), valide = Number.isInteger(n) && n >= 1 && n <= RYTHME_MAX;
  return (
    <section className={cn(CARTE, "mb-4 px-5 py-5 sm:px-6")}>
      <h2 className="text-[18px] font-semibold">{t("prospectionFil.reglages.rythme")}</h2>
      <p className={cn("mb-3", GRIS)}>{t("prospectionFil.reglages.rythmeTexte")}</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
        e.preventDefault();
        if (valide) enregistrer.mutate(n, { onSuccess: (r) => { setSaisi(null); toast({ title: t("prospectionFil.reglages.rythmeFait", { count: r.parJour }) }); } });
      }}>
        <label className="block"><span className="mb-1.5 block font-semibold">{t("prospectionFil.reglages.rythmeChamp")}</span>
          <input type="number" inputMode="numeric" min={1} max={RYTHME_MAX} className={cn(CHAMP, "w-28 tabular-nums")} value={saisi ?? actuel ?? ""} disabled={actuel === undefined} onChange={(e) => setSaisi(e.target.value)} />
        </label>
        <button type="submit" className={BOUTON} disabled={!valide || saisi === null || n === actuel || enregistrer.isPending}>{t("prospectionFil.reglages.rythmeEnregistrer")}</button>
      </form>
      <p className={cn("mt-2 text-[15px]", GRIS)}>{t("prospectionFil.reglages.rythmeAide")}</p>
    </section>
  );
}

export default function Reglages({ campagne, section }: { campagne: any; section: SectionReglages | null }) {
  const { t } = useTranslation();
  const [, naviguer] = useLocation();
  const id: number = campagne.id;
  const { data: fiches = [] } = useLeads();
  const maj = useUpdateCampaign(id);
  const [test, setTest] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [fiche, setFiche] = useState<number | null>(null);
  // Hors du fil, les prospects test restent lisibles et supprimables ici.
  const tests = fiches.filter((l: Lead) => l.prospectionCampaignId === id && !l.archivedAt && estLeadTest(l));
  const active = campagne.status === "active";
  return (
    <div className="max-w-[900px]">
      <button type="button" className={cn(LIEN, "mb-1 gap-2")} onClick={() => naviguer(urlCampagne(id))}><ArrowLeft className="h-5 w-5" aria-hidden />{campagne.name}</button>
      <h1 className={cn(TITRE_PAGE, "mb-5")}>{t("prospectionFil.reglages.titre")}</h1>
      <Rythme campagneId={id} />
      <Partie titre={t("prospectionFil.reglages.messages")} texte={t("prospectionFil.reglages.messagesTexte")} ouverte={section === "messages"}>
        <SequenceTab campaignId={id} />
        <ApprentissagePanel projectId={campagne.projectId ?? null} />
      </Partie>
      <Partie titre={t("prospectionFil.reglages.recherche")} texte={t("prospectionFil.reglages.rechercheTexte")}><SourcingAutoCard campaignId={id} /></Partie>
      <Partie titre={t("prospectionFil.reglages.resultats")} texte={t("prospectionFil.reglages.resultatsTexte")} ouverte={section === "resultats"}><ResultsTab campaignId={id} /></Partie>
      <section className={cn(CARTE, "px-5 py-5 sm:px-6")}>
        <h2 className="text-[18px] font-semibold">{t("prospectionFil.reglages.campagne")}</h2>
        <p className={cn("mb-3", GRIS)}>{active ? t("prospectionFil.reglages.campagneTexte") : t("prospectionFil.campagne.enPause")}</p>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" className={BOUTON} disabled={maj.isPending} onClick={() => maj.mutate({ status: active ? "paused" : "active" }, { onSuccess: () => toast({ title: t(active ? "outreach.statutCampagne.pauseOk" : "outreach.statutCampagne.repriseOk") }) })}>
            {t(active ? "prospectionFil.reglages.pause" : "prospectionFil.campagne.reprendre")}
          </button>
          <button type="button" className={BOUTON} onClick={() => setTest(true)}>{t("prospectionFil.reglages.test")}</button>
          <button type="button" className={cn(LIEN, "px-2 text-destructive hover:text-destructive")} onClick={() => setSuppression(true)}>{t("prospectionFil.reglages.supprimer")}</button>
        </div>
        {tests.length > 0 && (
          <div className="mt-4">
            <p className={GRIS}>{t("prospectionFil.reglages.tests", { count: tests.length })}</p>
            <ul>{tests.map((l: Lead) => <li key={l.id}><button type="button" className={LIEN} onClick={() => setFiche(l.id)}>{[l.name, l.email].filter(Boolean).join(" · ")}</button></li>)}</ul>
          </div>
        )}
      </section>
      <EnvoiTestDialog campaignId={id} open={test} onOpenChange={setTest} />
      <SupprimerCampagneDialog campagne={{ id, name: campagne.name }} open={suppression} onOpenChange={setSuppression} onDone={() => naviguer("/outreach")} />
      <FicheDuFil id={fiche} onFermer={() => setFiche(null)} />
    </div>
  );
}
