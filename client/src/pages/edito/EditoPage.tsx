// L'édito (spec 2026-12-23-edition-du-matin), première partie : les sujets que Naya propose chaque
// matin de semaine, d'où ils viennent, et les magazines qu'elle parcourt.
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import type { EditionVue, SujetVue } from "@shared/edition";
import Sidebar from "@/components/sidebar";
import OngletsEspace from "@/components/navigation/OngletsEspace";
import { Skeleton } from "@/components/ui/skeleton";
import { jourAffiche } from "@/lib/date-affichee";
import { insecables, nomSujet, sujetsAffiches, useEdition, useRafraichirEdition } from "@/lib/edition";
import { cartesEdito, momentDit, resumeReels } from "@/lib/reels-edito";
import CarteReel from "./CarteReel";
import CarteSujet, { RESUME } from "./CarteSujet";
import TesMagazines from "./TesMagazines";

const PRECEDENTS_VISIBLES = 10;

function Etat({ titre, texte }: { titre: string; texte?: string | null }) {
  return (
    <div className="space-y-1 rounded-2xl border border-dashed border-border p-6">
      <p className="text-[18px] font-semibold text-foreground">{titre}</p>
      {texte && <p className="text-[15px] leading-relaxed text-muted-foreground">{texte}</p>}
    </div>
  );
}

export function Edition({ edition: e, passee, onChange }: { edition: EditionVue; passee: boolean; onChange: () => unknown }) {
  const { t, i18n } = useTranslation();
  const reels = e.reels;
  const prete = e.reglee && e.statut === "prete";
  // Un matin sans édition (week-end, lecture en cours) montre quand même les Reels des jours d'avant.
  const affiches = reels ? cartesEdito(prete ? e : { ...e, sujets: [], ecartes: [] }) : prete ? sujetsAffiches(e) : [];
  const resume = reels && resumeReels(e, t, i18n.language);
  const carte = (s: SujetVue) => (reels && s.reel && s.etat !== "ecarte"
    ? <CarteReel key={s.id} sujet={s} reel={s.reel} reels={reels} jour={e.jour} onChange={onChange} /> : <CarteSujet key={s.id} sujet={s} onChange={onChange} />);
  return (
    <>
      {resume && <p role="status" className="text-[16px] text-foreground">{resume}</p>}
      {reels?.pasCommence && <Etat titre={t("edito.reel.pasCommence.titre")} texte={insecables(t("edito.reel.pasCommence.texte", { quand: momentDit(reels.prochainPassage, t, i18n.language) }))} />}
      {!prete && affiches.map(carte)}
      {!e.reglee ? <Etat titre={t("edito.sansReglage.titre")} texte={t("edito.sansReglage.texte")} />
        : e.statut === "absente" ? <Etat titre={t(passee ? "edito.absente.titre" : "edito.avant.titre")} texte={t(passee ? "edito.absente.texte" : "edito.avant.texte")} />
        : e.statut === "en_preparation" ? <Etat titre={t("edito.enPreparation.titre")} texte={t("edito.enPreparation.texte")} />
        : e.statut === "arretee" ? <Etat titre={t("edito.arretee")} texte={e.raison} />
        : affiches.length === 0 ? <Etat titre={t("edito.aucun")} texte={e.raison} />
        : (
          <>
            {!resume && <p className="text-[15px] leading-relaxed text-muted-foreground">{t("edito.lus", { count: e.lus })} {t(reels ? "edito.lusReels" : "edito.pourLInstant")}</p>}
            {affiches.map(carte)}
            {e.sujets.length === 0 && <p className="text-[15px] text-muted-foreground">{t("edito.tousEcartes")}</p>}
            {reels?.cedes.map((c) => <p key={c.id} className="text-[15px] leading-relaxed text-muted-foreground">{insecables(t("edito.reel.cede", { nom: c.nom, raison: c.raison ?? "" }))}</p>)}
            {e.raison && <p className="text-[15px] leading-relaxed text-muted-foreground">{e.raison}</p>}
            {e.remplacants.length > 0 && (
              <details>
                <summary className={RESUME}>{t("edito.reserve", { count: e.remplacants.length })}</summary>
                <p className="text-[14px] text-muted-foreground">{t(reels ? "edito.reserveAideReels" : "edito.reserveAide")}</p>
                <ul className="space-y-3 py-2">
                  {e.remplacants.map((s) => (
                    <li key={s.id} className="text-[15px] text-foreground">{s.mecanisme}<span className="block text-[14px] text-muted-foreground">{nomSujet(s)}</span></li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      {e.reglee && <TesMagazines magazines={e.magazines} onChange={onChange} />}
    </>
  );
}

export default function EditoPage({ jour, onSearchClick }: { jour?: string; onSearchClick?: () => void }) {
  const { t, i18n } = useTranslation();
  const { data, isLoading, isLoadingError } = useEdition(jour);
  const rafraichir = useRafraichirEdition();
  const date = (j: string, o?: Intl.DateTimeFormatOptions) => jourAffiche(j, i18n.language, o ?? { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <div className="flex flex-1 flex-col overflow-hidden">
        <OngletsEspace />
        <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-[860px] space-y-4">
            <header className="space-y-1">
              {data && !jour && <p className="text-[14px] text-muted-foreground first-letter:uppercase">{date(data.jour)}</p>}
              <h1 className="font-accueil text-[28px] leading-tight text-foreground">{jour ? t("edito.titreJour", { date: date(jour) || jour }) : t("edito.titre")}</h1>
              {jour && <Link href="/edito" className="inline-flex min-h-[44px] items-center text-[15px] text-foreground underline underline-offset-4">{t("edito.aujourdhui")}</Link>}
            </header>
            {isLoadingError ? <p className="text-[15px] text-destructive">{t("edito.chargement")}</p>
              : isLoading || !data ? <div className="space-y-4"><Skeleton className="h-48 w-full rounded-2xl" /><Skeleton className="h-48 w-full rounded-2xl" /></div>
              : <Edition edition={data} passee={!!jour} onChange={rafraichir} />}
            {!!data?.precedents.length && (
              <nav aria-label={t("edito.precedents")} className="space-y-1 pb-6">
                <h2 className="text-[16px] font-semibold text-foreground">{t("edito.precedents")}</h2>
                <ul className="flex flex-wrap gap-x-5">
                  {data.precedents.slice(0, PRECEDENTS_VISIBLES).map((j) => (
                    <li key={j}><Link href={`/edito/${j}`} className="inline-flex min-h-[44px] items-center text-[15px] text-foreground underline underline-offset-4">{date(j, { weekday: "short", day: "numeric", month: "short" })}</Link></li>
                  ))}
                </ul>
              </nav>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
