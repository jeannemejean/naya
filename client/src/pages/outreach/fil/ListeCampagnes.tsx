// L'accueil de la prospection : les campagnes qui ont besoin de toi d'abord, celles qui avancent ensuite.
import { useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BOUTON, BOUTON_FORT, CARTE, GRIS, TITRE_PAGE } from "@/components/strategies/formes";
import { useAquarelle } from "@/lib/aquarelle";
import { cn } from "@/lib/utils";
import CampaignForm from "../dialogs/CampaignForm";
import ProspectsSansCampagne from "../ProspectsSansCampagne";
import { useCampaigns } from "../useOutreach";
import { COMPTES_VIDES } from "./EtapesDuFil";
import { aFaire, quiAttend, urlCampagne } from "./fil-affichage";
import { LIGNE } from "./Groupe";
import { OngletsProspection } from "./PageProspection";
import { useFil } from "./useFil";

export default function ListeCampagnes() {
  const { t } = useTranslation();
  const aquarelle = useAquarelle();
  const { data: campagnes, isError, isFetching, refetch } = useCampaigns();
  const { data: fil } = useFil();
  const [creation, setCreation] = useState(false);
  const comptes = (id: number) => fil?.comptes[id] ?? COMPTES_VIDES;
  const attend = (c: any) => comptes(c.id).a_toi > 0;
  const liste = [...(campagnes ?? [])].sort((a, b) => Number(attend(b)) - Number(attend(a)) || Number(b.status === "active") - Number(a.status === "active"));
  const nombre = liste.filter(attend).length, premiere = liste.find(attend)?.id;
  const nouvelle = <button type="button" className={campagnes && !campagnes.length ? BOUTON_FORT : BOUTON} onClick={() => setCreation(true)}>{t("prospectionFil.accueil.nouvelle")}</button>;

  return (
    <div className={aquarelle ? "max-w-[1100px]" : "mx-auto max-w-[1080px]"}>
      <header className={cn("mb-5 flex flex-wrap gap-4", aquarelle ? "flex-col" : "items-start justify-between")}>
        <div>
          <h1 className={aquarelle ? "font-accueil text-[46px] leading-tight text-foreground" : TITRE_PAGE}>{t("outreach.title")}</h1>
          <p className="mt-1 min-h-[26px] text-[17px] font-medium">
            {fil && !!campagnes?.length && (nombre
              ? <>{t("prospectionFil.tete.campagnes", { count: nombre })} <span className="mot-accent">{t("prospectionFil.tete.campagnesBesoin")}</span></>
              : <>{t("prospectionFil.tete.rien")} <span className="mot-accent">{t("prospectionFil.tete.naya")}</span></>)}
          </p>
        </div>
        {!!campagnes?.length && <div>{nouvelle}</div>}
      </header>
      <div className="mb-5"><OngletsProspection actif="campaigns" /></div>

      {!campagnes ? (isError ? (
        <div role="alert" className={cn(CARTE, "flex flex-wrap items-center justify-between gap-4 p-6")}>
          <p>{t("prospectionFil.accueil.echec")}</p>
          <button type="button" className={BOUTON_FORT} disabled={isFetching} onClick={() => refetch()}>{t("prospectionFil.campagne.reessayer")}</button>
        </div>
      ) : (
        <div role="status" className={cn(CARTE, "divide-y divide-border")}>
          <span className="sr-only">{t("common.loading")}</span>
          {[0, 1, 2].map((i) => <div key={i} className="h-[84px] animate-pulse bg-muted/50 motion-reduce:animate-none" />)}
        </div>
      )) : !campagnes.length ? (
        <section className={cn(CARTE, "p-6")}>
          <h2 className="text-[20px] font-semibold">{t("prospectionFil.accueil.vide")}</h2>
          <p className="mb-4 mt-1 max-w-[62ch]">{t("prospectionFil.accueil.videTexte")}</p>
          {nouvelle}
        </section>
      ) : (
        <ul className={cn(CARTE, "px-5 sm:px-6 [&>li:first-child]:border-t-0")}>
          {liste.map((c) => {
            const n = comptes(c.id), quoi = aFaire(t, n);
            return (
              <li key={c.id} className={cn(LIGNE, "grid grid-cols-1 items-center gap-x-5 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto]")}>
                <h2 className="text-[17px] font-semibold"><Link href={urlCampagne(c.id)} className="rounded-sm hover:underline hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{c.name}</Link></h2>
                <div>
                  <p className={quoi ? "font-semibold" : ""}>{fil ? quoi || t("prospectionFil.attend.rien") : " "}</p>
                  <p className={cn("text-[15px]", GRIS)}>{[c.status !== "active" && t("prospectionFil.attend.enPause"), fil && quiAttend(t, n)].filter(Boolean).join(" · ")}</p>
                </div>
                <Link href={urlCampagne(c.id)} aria-label={`${t("prospectionFil.accueil.ouvrir")} : ${c.name}`} className={cn(c.id === premiere ? BOUTON_FORT : BOUTON, "justify-self-start")}>{t("prospectionFil.accueil.ouvrir")}</Link>
              </li>
            );
          })}
        </ul>
      )}
      <ProspectsSansCampagne />
      <Dialog open={creation} onOpenChange={setCreation}>
        <DialogContent className="max-w-lg" aria-describedby={undefined}>
          <DialogHeader><DialogTitle>{t("prospectionFil.accueil.nouvelle")}</DialogTitle></DialogHeader>
          <CampaignForm onClose={() => setCreation(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
