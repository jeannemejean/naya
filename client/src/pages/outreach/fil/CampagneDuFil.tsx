// Une campagne : où en est chacun, et ce que Naya attend. L'étape, la relecture, le tri et les réglages
// sont dans l'adresse : le bouton « retour » du navigateur et les anciens liens tombent juste.
import { useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowLeft, MapPin } from "lucide-react";
import type { ComptesFil, EtapeFil, PersonneFil, VueFil } from "@shared/fil-prospection";
import { phraseJours } from "@shared/salons";
import { lienSalon, useSalons } from "@/pages/salon/api";
import { BOUTON, BOUTON_FORT, CARTE, GRIS, LIEN, TITRE_PAGE } from "@/components/strategies/formes";
import { useAquarelle } from "@/lib/aquarelle";
import { prospectionWidgetModel } from "@/lib/prospection-widget";
import { cn } from "@/lib/utils";
import { urlReponses } from "../reponses-logique";
import { useCampaigns, useProspectionStatus, useUpdateCampaign } from "../useOutreach";
import AjouterProspects from "./AjouterProspects";
import EtapesDuFil, { COMPTES_VIDES } from "./EtapesDuFil";
import FicheDuFil from "./FicheDuFil";
import { demandeDepuisRecherche, jourPrevu, urlCampagne } from "./fil-affichage";
import { Groupe } from "./Groupe";
import ListePersonnes from "./ListePersonnes";
import { Rajouter } from "./Rajouter";
import Reglages from "./Reglages";
import Relire from "./Relire";
import ToutProgrammer from "./ToutProgrammer";
import Trier from "./Trier";
import { useFil } from "./useFil";

const A_RELIRE_MONTREES = 3;
/** Qui peut revenir dans la campagne : ni quelqu'un qui a dit non, ni quelqu'un qui a signé. */
const PEUT_REVENIR = new Set(["ecarte", "jamais_joint", "sans_reponse"]);

export default function CampagneDuFil({ id }: { id: number }) {
  const { t } = useTranslation();
  const demande = demandeDepuisRecherche(useSearch());
  const { data: campagnes, isError, isFetching, refetch } = useCampaigns();
  const campagne = campagnes?.find((c: any) => c.id === id);

  if (!campagne) {
    return (
      <div className="max-w-[1000px]">
        <Link href="/outreach" className={cn(LIEN, "gap-2")}><ArrowLeft className="h-5 w-5" aria-hidden />{t("prospectionFil.campagne.retour")}</Link>
        {campagnes ? <p role="status" className={cn(CARTE, "mt-3 p-6")}>{t("prospectionFil.campagne.introuvable")}</p>
          : isError ? <EchecLecture occupe={isFetching} onReessayer={() => refetch()} /> : <Chargement />}
      </div>
    );
  }
  if (demande.vue === "relire") return <Relire campagne={campagne} personneId={demande.personne} />;
  if (demande.vue === "trier") return <Trier campagne={campagne} />;
  if (demande.vue === "reglages") return <Reglages campagne={campagne} section={demande.section} />;
  return <Campagne campagne={campagne} />;
}

const Chargement = () => {
  const { t } = useTranslation();
  return (
    <div role="status" className={cn(CARTE, "mt-3 divide-y divide-border")}>
      <span className="sr-only">{t("common.loading")}</span>
      {[0, 1, 2].map((i) => <div key={i} className="h-[92px] animate-pulse bg-muted/50 motion-reduce:animate-none" />)}
    </div>
  );
};
const EchecLecture = ({ occupe, onReessayer }: { occupe: boolean; onReessayer: () => void }) => {
  const { t } = useTranslation();
  return (
    <div role="alert" className={cn(CARTE, "mt-3 flex flex-wrap items-center justify-between gap-4 p-6")}>
      <p>{t("prospectionFil.campagne.echec")}</p>
      <button type="button" className={BOUTON_FORT} disabled={occupe} onClick={onReessayer}>{t("prospectionFil.campagne.reessayer")}</button>
    </div>
  );
};

function Campagne({ campagne }: { campagne: any }) {
  const { t, i18n } = useTranslation();
  const [, naviguer] = useLocation();
  const aquarelle = useAquarelle();
  const id: number = campagne.id;
  const demande = demandeDepuisRecherche(useSearch());
  const { data: campagnes = [] } = useCampaigns();
  const { data: fil, isError, isFetching, refetch } = useFil(id);
  const majCampagne = useUpdateCampaign(id);
  const salons = useSalons().filter((s) => s.campagnes.includes(id));
  const [fiche, setFiche] = useState<number | null>(null);
  const [ajout, setAjout] = useState(false);

  const personnes = fil?.personnes ?? [];
  const comptes: ComptesFil = fil?.comptes[id] ?? COMPTES_VIDES;
  // Une seule personne demandée (recherche, tâche) : sa fiche, à son étape. Plusieurs : elles seules.
  const seule = demande.ids.length === 1 ? demande.ids[0] : null;
  const demandees = demande.ids.length > 1 ? personnes.filter((p) => demande.ids.includes(p.id)) : [];
  const etape: EtapeFil = (seule && personnes.find((p) => p.id === seule)?.etape) || demande.etape;
  const choisir = (e: EtapeFil) => naviguer(urlCampagne(id, { etape: e }), { replace: true });
  const fermerFiche = () => { setFiche(null); if (seule) choisir(etape); };

  return (
    <div className={aquarelle ? "max-w-[1100px]" : "mx-auto max-w-[1080px]"}>
      <Link href="/outreach" className={cn(LIEN, "gap-2")}><ArrowLeft className="h-5 w-5" aria-hidden />{t("prospectionFil.campagne.retour")}</Link>
      <header className={cn("mb-6 flex flex-wrap gap-x-5 gap-y-4", aquarelle ? "flex-col" : "items-start justify-between")}>
        <div className="min-w-0">
          <h1 className={aquarelle ? "font-accueil text-[40px] leading-tight text-foreground" : TITRE_PAGE}>{campagne.name}</h1>
          <p className="mt-1 min-h-[26px] text-[17px] font-medium">
            {fil && (comptes.a_toi > 0
              ? <>{t("prospectionFil.tete.besoin")} <span className="mot-accent">{t("prospectionFil.tete.personnes", { count: comptes.a_toi })}</span></>
              : <>{t("prospectionFil.tete.rien")} <span className="mot-accent">{t("prospectionFil.tete.naya")}</span></>)}
          </p>
          {salons.map((s) => (
            <Link key={s.id} href={lienSalon(s.id)} className={cn(LIEN, "mr-5 gap-1.5")}>
              <MapPin className="h-4 w-4 shrink-0" aria-hidden />
              {[s.nom, phraseJours(s.jours, i18n.language?.startsWith("en") ? "en" : "fr"), s.moment === "a_valider" || s.moment === "a_dater" ? t(`salons.campagne.${s.moment}`) : ""].filter(Boolean).join(" · ")}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className={BOUTON} onClick={() => naviguer(urlCampagne(id, { vue: "reglages" }))}>{t("prospectionFil.campagne.reglages")}</button>
          <button type="button" className={BOUTON} onClick={() => setAjout(true)}>{t("prospectionFil.campagne.ajouter")}</button>
        </div>
      </header>

      {campagne.status !== "active" && (
        <div className={cn(CARTE, "mb-5 flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6")}>
          <p className="font-semibold">{t("prospectionFil.campagne.enPause")}</p>
          <button type="button" className={BOUTON} disabled={majCampagne.isPending} onClick={() => majCampagne.mutate({ status: "active" })}>{t("prospectionFil.campagne.reprendre")}</button>
        </div>
      )}

      {!fil ? (isError ? <EchecLecture occupe={isFetching} onReessayer={() => refetch()} /> : <Chargement />) : (
        <>
          <EtapesDuFil comptes={comptes} choisie={etape} onChoisir={choisir} />
          <div id="etape-contenu" role="tabpanel" aria-labelledby={`etape-${etape}`}>
            {demandees.length > 0 ? (
              <Groupe titre={t("prospectionFil.campagne.demandees", { count: demandees.length })}
                gestes={<button type="button" className={LIEN} onClick={() => choisir("a_toi")}>{t("prospectionFil.campagne.toutVoir")}</button>}>
                <ListePersonnes personnes={demandees} campagneId={id} plusieurs={false} onOuvrir={setFiche} />
              </Groupe>
            ) : etape === "a_toi" ? <AToi campagneId={id} fil={fil} comptes={comptes} onOuvrir={setFiche} />
              : <Etape key={etape} etape={etape} personnes={personnes.filter((p) => p.etape === etape)} campagneId={id} onOuvrir={setFiche} />}
          </div>
        </>
      )}
      <FicheDuFil id={fiche ?? seule} onFermer={fermerFiche} />
      {ajout && <AjouterProspects campagne={campagne} campagnes={campagnes} onFermer={() => setAjout(false)} />}
    </div>
  );
}

function AToi({ campagneId, fil, comptes, onOuvrir }: { campagneId: number; fil: VueFil; comptes: ComptesFil; onOuvrir: (id: number) => void }) {
  const { t, i18n } = useTranslation();
  const [, naviguer] = useLocation();
  const [tout, setTout] = useState(false);
  const par = (motif: PersonneFil["motif"]) => fil.personnes.filter((p) => p.motif === motif);
  const aller = (vue: "relire" | "trier") => naviguer(urlCampagne(campagneId, { vue }));

  if (!comptes.a_toi) {
    const maintenant = new Date().toISOString();
    const prochain = fil.personnes.filter((p) => p.motif === "programme" && p.le && p.le > maintenant).map((p) => p.le!).sort()[0];
    return <Groupe titre={t("prospectionFil.aToi.fait")} texte={prochain ? t("prospectionFil.aToi.faitDepart", { jour: jourPrevu(i18n.language, prochain) }) : t("prospectionFil.aToi.faitSansDepart")} />;
  }
  // Un seul bouton principal, pour ce qui presse le plus : une réponse, puis relire, puis trier.
  const fort = comptes.reponse ? "reponse" : comptes.relire ? "relire" : "trier";
  const bouton = (pour: string) => (pour === fort ? BOUTON_FORT : BOUTON);
  const { parJour = 5, creneaux = [] } = fil.depart ?? {};
  return (
    <>
      {comptes.reponse > 0 && (
        <Groupe titre={t("prospectionFil.aToi.reponse", { count: comptes.reponse })} texte={t("prospectionFil.aToi.reponseTexte")}
          gestes={<button type="button" className={bouton("reponse")} onClick={() => naviguer(urlReponses({ campagne: campagneId }))}>{t("prospectionFil.personne.repondre")}</button>}>
          <ListePersonnes personnes={par("reponse")} campagneId={campagneId} plusieurs={false} onOuvrir={onOuvrir} />
        </Groupe>
      )}
      {comptes.linkedin > 0 && (
        <Groupe titre={t("prospectionFil.aToi.linkedin", { count: comptes.linkedin })} texte={t("prospectionFil.aToi.linkedinTexte")}>
          <ListePersonnes personnes={par("linkedin")} campagneId={campagneId} plusieurs={false} onOuvrir={onOuvrir} />
        </Groupe>
      )}
      {comptes.relire > 0 && (
        <Groupe titre={t("prospectionFil.aToi.relire", { count: comptes.relire })}
          texte={creneaux[0] ? t("prospectionFil.aToi.relireTexte", { count: parJour, jour: jourPrevu(i18n.language, creneaux[0]) }) : t("prospectionFil.aToi.relireSansJour")}
          gestes={<>
            {comptes.relire > 1 && <button type="button" className={cn(LIEN, "px-2")} onClick={() => setTout(true)}>{t("prospectionFil.aToi.toutProgrammer")}</button>}
            <button type="button" className={bouton("relire")} onClick={() => aller("relire")}>{t("prospectionFil.aToi.boutonRelire")}</button>
          </>}>
          <ListePersonnes personnes={par("relire")} campagneId={campagneId} max={A_RELIRE_MONTREES} onOuvrir={onOuvrir} />
        </Groupe>
      )}
      {comptes.trier > 0 && (
        <Groupe titre={t("prospectionFil.aToi.trier", { count: comptes.trier })} texte={t("prospectionFil.aToi.trierTexte")}
          gestes={<button type="button" className={bouton("trier")} onClick={() => aller("trier")}>{t("prospectionFil.aToi.boutonTrier")}</button>} />
      )}
      {tout && <ToutProgrammer campagneId={campagneId} onFermer={() => setTout(false)} onRelire={() => aller("relire")} onFait={() => setTout(false)} />}
    </>
  );
}

function Etape({ etape, personnes, campagneId, onOuvrir }: { etape: Exclude<EtapeFil, "a_toi">; personnes: PersonneFil[]; campagneId: number; onOuvrir: (id: number) => void }) {
  const { t } = useTranslation();
  const { data: statut } = useProspectionStatus();
  const [revient, setRevient] = useState<PersonneFil | null>(null);
  const lecture = prospectionWidgetModel(statut);
  const phrase = etape === "prepare" && lecture.mode === "enrichment"
    ? <>{t("prospectionFil.liste.prepare")} {t("prospectionFil.liste.prepareRythme", { max: lecture.limit, lus: lecture.used })}</> : t(`prospectionFil.liste.${etape}`);
  return (
    <Groupe titre={t(`prospectionFil.etapes.${etape}.nom`)} texte={phrase}>
      {personnes.length === 0 ? <p className={cn("border-t border-border py-4", GRIS)}>{t("prospectionFil.campagne.personneIci")}</p> : (
        <ListePersonnes personnes={personnes} campagneId={campagneId} onOuvrir={onOuvrir}
          geste={etape === "termine" ? (p) => PEUT_REVENIR.has(p.motif) && (
            <button type="button" aria-label={`${t("prospectionFil.rajouter.bouton")} : ${p.nom}`} className={cn(BOUTON, "shrink-0")} onClick={() => setRevient(p)}>{t("prospectionFil.rajouter.bouton")}</button>
          ) : undefined} />
      )}
      {revient && <Rajouter personne={revient} avecAdresse={revient.motif === "jamais_joint" && !revient.linkedin} onFermer={() => setRevient(null)} />}
    </Groupe>
  );
}
