// La fiche d'une personne : une phrase vraie, une action au plus, ce qui s'est passé. Le reste est replié.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import { Loader2 } from "lucide-react";
import type { Lead } from "@shared/schema";
import type { PersonneFil } from "@shared/fil-prospection";
import { BOUTON, BOUTON_FORT, GRIS, LIEN } from "@/components/strategies/formes";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { urlReponses } from "../reponses-logique";
import { SuitesProspect } from "../suites/SuitesProspect";
import { messagesManquants, type Suivi } from "../suivi-affichage";
import { usePreparerMessages, useSuivi } from "../useOutreach";
import { annoncer, annoncerRefus } from "./annonce";
import FilDesMessages, { LinkedinAEnvoyer, type Lecture } from "./FilDesMessages";
import { contact, phrase, urlCampagne } from "./fil-affichage";
import MieuxConnaitre from "./MieuxConnaitre";
import { Rajouter } from "./Rajouter";
import { changerEtape, deprogrammer, useTrier } from "./useFil";

// Un essai automatique par personne et par chargement de page : rouvrir la fiche ne relance pas
// l'écriture (coût IA) d'un message qui n'a pas pu être écrit ; le bouton reste là pour réessayer.
const DEJA_TENTES = new Set<number>();

export default function FichePersonne({ lead, onFermer }: { lead: Lead; onFermer: () => void }) {
  const { t, i18n } = useTranslation();
  const { data: suivi, isError, isFetching, refetch } = useSuivi(lead.id);
  const personne = suivi?.personne ?? null;
  // Tout doit être écrit avant de relire : ce qui manque est écrit une fois à l'ouverture (aucun envoi).
  const preparer = usePreparerMessages();
  const manquants = suivi && (!personne || personne.motif === "relire") ? messagesManquants(suivi) : 0;
  useEffect(() => {
    if (manquants > 0 && !DEJA_TENTES.has(lead.id) && !preparer.isPending) { DEJA_TENTES.add(lead.id); preparer.mutate(lead.id); }
  }, [lead.id, manquants]);

  // Relecture ratée : on garde la fiche (et ce qu'on est en train d'y écrire), on le dit, on peut réessayer.
  const panne = isError && (
    <p role="alert" className="text-destructive">
      {t(suivi ? "outreach.suivi.erreurRelecture" : "outreach.suivi.erreurChargement")}{" "}
      <button type="button" className="underline underline-offset-[3px]" disabled={isFetching} onClick={() => refetch()}>{t("outreach.suivi.reessayer")}</button>
    </p>
  );
  if (!suivi) return panne || <p role="status" className={cn("flex items-center gap-2", GRIS)}><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{t("outreach.suivi.chargement")}</p>;

  const lecture: Lecture = { isFetching, isError };
  const aEnvoyer = suivi.fil.find((e) => e.action?.type === "linkedin_a_envoyer") ?? null;
  const recu = personne?.motif === "reponse" ? [...suivi.fil].reverse().find((e) => e.type === "recu") ?? null : null;
  return (
    <div className="space-y-6">
      {personne && <p className={GRIS}>{contact(t, personne)}</p>}
      {panne}
      <div className="space-y-3">
        <p className="text-[18px] font-semibold leading-snug">{personne ? phrase(t, i18n.language, personne) : suivi.etat.phrase}</p>
        {personne?.raison && ["relire", "pause"].includes(personne.motif) && <p>{personne.raison}</p>}
        {aEnvoyer && <LinkedinAEnvoyer lead={lead} e={aEnvoyer} lecture={lecture} />}
        {personne && <Gestes lead={lead} p={personne} suivi={suivi} onFermer={onFermer} />}
      </div>
      <SuitesProspect lead={lead} decider={!personne || personne.motif === "sans_reponse"} />
      {(preparer.isPending || manquants > 0) && (
        <p role="status" className={cn("flex flex-wrap items-center gap-2", GRIS)}>
          {preparer.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {t(preparer.isPending ? "outreach.suivi.preparation.enCours" : preparer.data?.briefIncomplet ? "outreach.suivi.preparation.briefIncomplet" : "outreach.suivi.preparation.manquants", { count: manquants })}
          {!preparer.isPending && (
            <button type="button" className={LIEN} onClick={() => preparer.mutate(lead.id, { onError: () => toast({ title: t("common.gesteRate"), variant: "destructive" }) })}>{t("outreach.suivi.preparation.ecrire")}</button>
          )}
        </p>
      )}
      <FilDesMessages lead={lead} fil={suivi.fil.filter((e) => e !== aEnvoyer)} lecture={lecture} ouvert={recu} />
      <MieuxConnaitre lead={lead} personne={personne} langue={suivi.langue} onReecrire={() => preparer.mutate(lead.id)} onSupprime={onFermer} />
    </div>
  );
}

/** Ce qu'on peut faire de cette personne, là où elle en est. */
function Gestes({ lead, p, suivi, onFermer }: { lead: Lead; p: PersonneFil; suivi: Suivi; onFermer: () => void }) {
  const { t } = useTranslation();
  const [, naviguer] = useLocation();
  const trier = useTrier(p.campagneId);
  const [revient, setRevient] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const faire = async (geste: () => Promise<unknown>) => {
    setOccupe(true);
    try { await geste(); } catch { toast({ title: t("common.gesteRate"), variant: "destructive" }); } finally { setOccupe(false); }
  };
  const ecarter = () => faire(async () => {
    const avant = lead.stage || "identified";
    await changerEtape(p.id, "no_follow");
    annoncer(t, t("prospectionFil.relire.ecarte", { nom: p.nom }), () => changerEtape(p.id, avant));
    onFermer();
  });
  // Une suite commencée ne reprend pas d'un clic : « Rajouter » la relance, avec des messages neufs.
  const arreter = () => faire(async () => { await changerEtape(p.id, "no_follow"); annoncer(t, t("prospectionFil.personne.arrete", { nom: p.nom })); onFermer(); });
  const retenir = () => faire(async () => {
    const { partis } = await deprogrammer(p.campagneId, [p.id]);
    annoncer(t, partis.length ? t("prospectionFil.dejaParti") : t("prospectionFil.personne.retenu", { nom: p.nom }));
  });
  const lienEcarter = <button type="button" className={cn(LIEN, "px-2")} disabled={occupe} onClick={() => void ecarter()}>{t("prospectionFil.relire.ecarter")}</button>;

  switch (p.motif) {
    case "profil": case "recherche_email": case "redaction":
      return <div>{lienEcarter}</div>;
    case "relire":
      return (
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className={BOUTON_FORT} onClick={() => naviguer(urlCampagne(p.campagneId, { vue: "relire", personne: p.id }))}>{t("prospectionFil.personne.relire")}</button>
          {lienEcarter}
        </div>
      );
    case "trier":
      return (
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className={BOUTON_FORT} disabled={occupe || trier.isPending} onClick={() => trier.mutate({ garder: [p.id], ecarter: [] }, { onError: (e) => annoncerRefus(t, e) })}>{t("prospectionFil.tri.unGarder")}</button>
          <button type="button" className={BOUTON} disabled={occupe || trier.isPending} onClick={() => void ecarter()}>{t("prospectionFil.tri.unEcarter")}</button>
        </div>
      );
    case "reponse": {
      const a = suivi.action?.type === "repondre" ? suivi.action : null;
      return <button type="button" className={BOUTON_FORT} onClick={() => naviguer(urlReponses(a ? { conversation: a.conversationId } : { campagne: p.campagneId }))}>{t("prospectionFil.personne.repondre")}</button>;
    }
    case "programme":
      return <button type="button" className={BOUTON} disabled={occupe} onClick={() => void retenir()}>{t("prospectionFil.personne.nePasEnvoyer")}</button>;
    case "linkedin": case "envoye": case "invitation": case "pause": case "conversation":
      return <button type="button" className={p.motif === "linkedin" ? LIEN : BOUTON} disabled={occupe} onClick={() => void arreter()}>{t("prospectionFil.personne.arreter")}</button>;
    case "ecarte": case "jamais_joint": case "sans_reponse":
      return (
        <>
          <button type="button" className={BOUTON} onClick={() => setRevient(true)}>{t("prospectionFil.rajouter.bouton")}</button>
          {revient && <Rajouter personne={p} avecAdresse={p.motif === "jamais_joint" && !p.linkedin} onFermer={() => setRevient(false)} onFait={onFermer} />}
        </>
      );
    default:
      return null;
  }
}
