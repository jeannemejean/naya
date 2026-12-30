// Accueil v2 (spec 2026-12-06-accueil-nouveau-look) : le bonjour et sa phrase, trois cartes de
// chiffres choisies, la journée. La capture rapide reste ; « Naya a repris N tâches » tient en une ligne.
import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import Sidebar from "@/components/sidebar";
import OngletsEspace from "@/components/navigation/OngletsEspace";
import QuickCapture from "@/components/quick-capture";
import { useVacances } from "@/components/Vacances";
import { vacancesEnCours } from "@shared/vacances";
import type { LigneNaya } from "@shared/accueil";
import type { DonneesAccueil } from "@/lib/accueil";
import { CarteReprise } from "../CarteReprise";
import { BlocMatinFil, useMatinFil } from "../BlocMatinFil";
import type { TacheJour } from "../useActionsTaches";
import { CartesChiffres } from "./CartesChiffres";
import { ChangementsClaude, LienChangements } from "./ChangementsClaude";
import { JourneeV2 } from "./JourneeV2";
import { PanneauLigne } from "./PanneauLigne";
import { CarteWeekend } from "./weekend/CarteWeekend";
import { journeeV2, resumeJournee, type TacheV2 } from "./journee";

type Actif = Extract<DonneesAccueil, { actif: true }>;

export function AccueilV2({ donnees, taches, etat = "pret", today, prenom, enAttente, projets, onCocher, onOuvrir, estOuvrable, panneau, onSearchClick }: {
  donnees: Actif; taches: TacheJour[]; etat?: "chargement" | "erreur" | "pret"; today: string; prenom: string | undefined; enAttente: number;
  projets: Array<{ id: number; name: string }>;
  onCocher: (t: TacheJour) => void; onOuvrir: (t: TacheJour) => void; estOuvrable: (t: TacheJour) => boolean;
  panneau: React.ReactNode; onSearchClick?: () => void;
}) {
  const { t } = useTranslation();
  const fil = useMatinFil();
  const vacances = useVacances();
  const [ligne, setLigne] = useState<LigneNaya | null>(null);
  const [, naviguer] = useLocation();
  // Une question qui se règle ailleurs (bilan d'un essai) mène à sa page au lieu d'ouvrir le panneau.
  const ouvrirLigne = (l: LigneNaya) => (l.action.kind === "lien" ? naviguer(l.action.href) : setLigne(l));
  const [repriseOuverte, setRepriseOuverte] = useState(false);
  const [changementsOuverts, setChangementsOuverts] = useState(false);
  const noms = useMemo(() => new Map(projets.map((p) => [p.id, p.name])), [projets]);
  const elements = useMemo(
    () => journeeV2(taches as TacheV2[], donnees.lignes, donnees.publications, (fil?.tachesCles ?? []).map((x) => x.tacheId), noms),
    [taches, donnees.lignes, donnees.publications, fil, noms],
  );

  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1000px]">
          <OngletsEspace />
          <main className="space-y-5 px-4 pb-28 pt-2 sm:px-6 md:pb-10">
            <header>
              <h1 className="font-accueil text-[30px] leading-tight text-foreground sm:text-[34px]">
                {prenom ? t("accueil.bonjour", { prenom }) : t("accueil.bonjourSansPrenom")}
              </h1>
              <p className="mt-1 text-[15px] text-muted-foreground">{resumeJournee(elements, today, etat, vacancesEnCours(vacances, today))}</p>
            </header>
            {/* Le week-end décidé le vendredi : une carte quand il y a de quoi, sinon rien. */}
            <CarteWeekend projets={projets} />
            <CartesChiffres cartes={donnees.cartes} catalogue={donnees.catalogue} favoris={donnees.favoris} choix={donnees.choix} />
            <QuickCapture variante="pilule" />
            <JourneeV2 elements={elements} etat={etat} enAttente={enAttente} onCocher={onCocher} onOuvrir={onOuvrir} estOuvrable={estOuvrable} onLigne={ouvrirLigne} />
            {/* Après une journée allégée : « Annuler » reste 24 h (rien d'autre du matin ici). */}
            <BlocMatinFil seulement={["annulerAllegement"]} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[13px] text-muted-foreground">
              {donnees.repris > 0 && (
                <button type="button" className="underline underline-offset-4 hover:text-foreground" onClick={() => setRepriseOuverte((o) => !o)} aria-expanded={repriseOuverte}>
                  {t("accueilV2.repris", { count: donnees.repris })}
                </button>
              )}
              {/* Ce que Naya et Claude ont changé, « Annuler » 24 h : une ligne, ouverte à la demande. */}
              <LienChangements ouvert={changementsOuverts} onBasculer={() => setChangementsOuverts((o) => !o)} />
              <Link href="/bilan" className="underline underline-offset-4 hover:text-foreground">{t("accueilV2.voirBilan")}</Link>
            </div>
            {repriseOuverte && <CarteReprise />}
            {changementsOuverts && <ChangementsClaude />}
          </main>
        </div>
      </div>
      <PanneauLigne ligne={ligne} onFermer={() => setLigne(null)} />
      {panneau}
    </div>
  );
}
