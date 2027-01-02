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
import { useAquarelle } from "@/lib/aquarelle";
import { PaysageSaison } from "@/components/cocon/PaysageSaison";
import { cn } from "@/lib/utils";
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
  const aquarelle = useAquarelle();
  const fil = useMatinFil();
  const vacances = useVacances();
  const [ligne, setLigne] = useState<LigneNaya | null>(null);
  const [, naviguer] = useLocation();
  // Une question qui se règle ailleurs (bilan d'un essai) mène à sa page au lieu d'ouvrir le panneau.
  const ouvrirLigne = (l: LigneNaya) => (l.action.kind === "lien" ? naviguer(l.action.href) : setLigne(l));
  const brouillon = useState(""); // gardé ici : passer sous 768 px change la mise en page, pas ce qu'on écrivait
  const [repriseOuverte, setRepriseOuverte] = useState(false);
  const [changementsOuverts, setChangementsOuverts] = useState(false);
  const noms = useMemo(() => new Map(projets.map((p) => [p.id, p.name])), [projets]);
  const elements = useMemo(
    () => journeeV2(taches as TacheV2[], donnees.lignes, donnees.publications, (fil?.tachesCles ?? []).map((x) => x.tacheId), noms),
    [taches, donnees.lignes, donnees.publications, fil, noms],
  );

  // Un long prénom : plus petit, pour que la phrase ne descende pas sur les buissons et le sapin.
  const prenomLong = (prenom?.length ?? 0) > 14;
  const phrase = resumeJournee(elements, today, etat, vacancesEnCours(vacances, today));
  // Le week-end décidé le vendredi : une carte quand il y a de quoi, sinon rien.
  const weekend = <CarteWeekend projets={projets} />;
  const chiffres = <CartesChiffres cartes={donnees.cartes} catalogue={donnees.catalogue} favoris={donnees.favoris} choix={donnees.choix} />;
  const journee = <JourneeV2 elements={elements} etat={etat} enAttente={enAttente} onCocher={onCocher} onOuvrir={onOuvrir} estOuvrable={estOuvrable} onLigne={ouvrirLigne} />;
  const suite = (
    <>
      {/* Après une journée allégée : « Annuler » reste 24 h (rien d'autre du matin ici). */}
      <BlocMatinFil seulement={["annulerAllegement"]} />
      <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 px-1", aquarelle ? "text-[15px] text-foreground" : "text-[13px] text-muted-foreground")}>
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
    </>
  );

  return (
    <div className="relative flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      {aquarelle ? (
        // La zone passe sous le menu : la peinture traverse l'écran et part avec la page.
        <div className="page-aquarelle">
          <PaysageSaison variante="grand" />
          <div className="relative max-w-[1400px]">
            <OngletsEspace />
            <main className="px-6 pb-10">
              <header className="min-h-[232px] max-w-[max(632px,43vw)] pt-3">
                <h1 className={cn("font-accueil text-foreground [overflow-wrap:anywhere]", prenomLong ? "text-[36px]" : "text-[46px]")}>
                  {prenom ? t("aquarelle.bonjour", { prenom }) : t("aquarelle.bonjourSansPrenom")}{" "}
                  <span className="mot-accent">{t(new Date().getHours() < 18 ? "aquarelle.journee" : "aquarelle.soiree")}</span>
                </h1>
                <p className={cn("mt-1.5 text-[17px] font-medium text-foreground", prenomLong && "max-w-[490px]")}>{phrase}</p>
              </header>
              <div className={cn("grid items-start gap-4", donnees.cartes.length > 0 && "deux-colonnes")}>
                <div className="min-w-0 space-y-4">{weekend}{journee}{suite}</div>
                <aside className={cn("min-w-0 space-y-4", donnees.cartes.length === 0 && "order-first")}>
                  {chiffres}
                  <div className="rounded-carte bg-card p-5 shadow-cocon">
                    <h2 className="mb-3 text-[16px] font-semibold">{t("aquarelle.idee")}</h2>
                    <QuickCapture variante="pilule" brouillon={brouillon} />
                  </div>
                </aside>
              </div>
            </main>
          </div>
        </div>
      ) : (
        <div className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1000px]">
            <OngletsEspace />
            <main className="space-y-5 px-4 pb-28 pt-2 sm:px-6 md:pb-10">
              <header>
                <h1 className="font-accueil text-[30px] leading-tight text-foreground sm:text-[34px]">
                  {prenom ? t("accueil.bonjour", { prenom }) : t("accueil.bonjourSansPrenom")}
                </h1>
                <p className="mt-1 text-[15px] text-muted-foreground">{phrase}</p>
              </header>
              {weekend}
              {chiffres}
              <QuickCapture variante="pilule" brouillon={brouillon} />
              {journee}
              {suite}
            </main>
          </div>
        </div>
      )}
      <PanneauLigne ligne={ligne} onFermer={() => setLigne(null)} />
      {panneau}
    </div>
  );
}
