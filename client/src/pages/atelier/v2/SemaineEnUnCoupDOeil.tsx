// « Ta semaine en un coup d'œil » (spec 2026-12-16) : jour par jour, ce qui est sorti, ce qui va sortir
// et ce qui t'attend ; puis la suite. Quand il n'y a rien, Naya dit pourquoi et quoi faire.
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowRight } from "lucide-react";
import { joursDe, regrouperSortis, type PointParcours, type ReponseParcours } from "@shared/parcours";
import { cn } from "@/lib/utils";
import { LignePoint } from "@/components/parcours/LignePoint";
import { jourEnMots, phraseDuVide, resumeDesPosts } from "@/components/parcours/textes";
import { nomReseau } from "./CarteBoard";

const SUJETS_MAX = 3;

export function SemaineEnUnCoupDOeil({ parcours, filtre, essaisParJour = {}, onOuvrir }: {
  parcours: ReponseParcours; filtre: number | "tout"; essaisParJour?: Record<string, number>; onOuvrir: (id: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const garde = (x: { projectId: number | null }) => filtre === "tout" || x.projectId === filtre;
  const points = parcours.points.filter((p) => p.genre !== "etape" && garde(p));
  const vides = parcours.vides.filter(garde);
  const sujets = parcours.sujets.filter(garde);
  const ensuite = parcours.ensuite.filter(garde);
  const avecProjet = filtre === "tout";
  const parJour = new Map<string, PointParcours[]>(joursDe(parcours.du).map((j) => [j, []]));
  for (const p of points) parJour.get(p.jour)?.push(p);
  const resume = resumeDesPosts(t as any, points);
  const courante = parcours.aujourdhui >= parcours.du && parcours.aujourdhui <= parcours.au;
  const jours = Array.from(parJour).map(([jour, lignes]) => {
    const essais = essaisParJour[jour] ?? 0;
    return { jour, lignes: regrouperSortis(lignes), essais, aujourdhui: jour === parcours.aujourdhui, vide: lignes.length === 0 && essais === 0 };
  });
  const rienDuTout = jours.every((j) => j.vide);
  const nomDuJour = (j: (typeof jours)[number]) => (
    <p className={cn("text-[12px] font-semibold", j.aujourdhui ? "text-[color:var(--salvia-texte)]" : j.jour < parcours.aujourdhui ? "text-muted-foreground" : "text-foreground")}>
      <span className="inline-block first-letter:uppercase">{jourEnMots(j.jour, i18n.language, true)}</span>
      {j.aujourdhui && <span className="font-normal"> · {t("parcours.semaine.aujourdhui")}</span>}
    </p>
  );
  const piedDuJour = (j: (typeof jours)[number]) => j.essais > 0
    ? <p className="py-1 text-[12px] text-muted-foreground">{t("atelierV2.board.essaisDuJour", { count: j.essais })}</p>
    : j.vide && j.aujourdhui ? <p className="pb-2 pt-1 text-[12px] text-[color:var(--chiffre-doux)]">{t("parcours.semaine.rienAujourdhui")}</p> : null;

  return (
    <section aria-labelledby="titre-coup-doeil" className="rounded-2xl border border-border bg-card p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1">
        <h2 id="titre-coup-doeil" className="font-intertitre text-[21px] text-foreground">{t("parcours.semaine.titre")}</h2>
        {resume && <p className="text-[14px] text-muted-foreground">{resume}</p>}
      </div>

      {!rienDuTout && (
        <>
          {/* Grand écran : sept colonnes. En dessous, elles seraient illisibles : une liste de jours. */}
          <ol className="mt-3 hidden gap-2 xl:grid xl:grid-cols-7">
            {jours.map((j) => (
              <li key={j.jour} aria-current={j.aujourdhui ? "date" : undefined} className={cn("min-h-[96px] min-w-0 rounded-xl p-1", j.aujourdhui ? "bg-[color:var(--fond-jour)]" : "bg-background")}>
                <div className="px-2 pb-1 pt-1.5">{nomDuJour(j)}</div>
                {j.lignes.map((p) => <LignePoint key={p.cle} point={p} compact avecProjet={avecProjet} onOuvrir={onOuvrir} />)}
                <div className="px-2">{piedDuJour(j)}</div>
              </li>
            ))}
          </ol>
          <ol className="mt-3 space-y-1 xl:hidden">
            {jours.filter((j) => !j.vide || j.aujourdhui).map((j) => (
              <li key={j.jour} aria-current={j.aujourdhui ? "date" : undefined} className={cn("rounded-xl p-1 sm:flex sm:items-start sm:gap-2", j.aujourdhui && "bg-[color:var(--fond-jour)]")}>
                <div className="px-2 pt-2 sm:w-[92px] sm:shrink-0 sm:pt-[11px]">{nomDuJour(j)}</div>
                <div className="min-w-0 flex-1">
                  {j.lignes.length > 0 && (
                    <ul className="grid gap-x-2 md:grid-cols-2">
                      {j.lignes.map((p) => <li key={p.cle} className="min-w-0"><LignePoint point={p} avecProjet={avecProjet} onOuvrir={onOuvrir} /></li>)}
                    </ul>
                  )}
                  <div className="px-2 sm:pt-1">{piedDuJour(j)}</div>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}

      {vides.length > 0 && (
        <ul className="mt-3 space-y-2">
          {vides.map((v) => {
            const x = phraseDuVide(t as any, v, i18n.language, courante);
            return (
              <li key={v.projectId} className="flex flex-col rounded-xl bg-background px-3 py-2 sm:min-h-[44px] sm:flex-row sm:items-center sm:gap-4">
                <p className="text-[15px] leading-snug text-foreground sm:flex-1">
                  <span className="font-semibold">{x.titre}</span> {x.phrase} {x.suite}
                </p>
                {x.action && (
                  <Link href={x.action.lien} className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 self-start rounded-md text-[14px] font-semibold text-[color:var(--primary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {x.action.texte}<ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {sujets.length > 0 && (
        <div className="mt-3 px-1">
          <h3 className="text-[14px] font-semibold text-foreground">{t("parcours.semaine.sujets", { count: sujets.length })}</h3>
          <ul className="mt-1 space-y-0.5 text-[14px] leading-snug text-muted-foreground">
            {sujets.slice(0, SUJETS_MAX).map((s) => <li key={s.cle}>{s.titre} · {nomReseau(s.reseau)}</li>)}
            {sujets.length > SUJETS_MAX && <li>{t("parcours.semaine.sujetsDePlus", { count: sujets.length - SUJETS_MAX })}</li>}
          </ul>
        </div>
      )}

      {ensuite.length > 0 && (
        <div className="mt-3 border-t border-border/60 pt-3">
          <h3 className="px-1 text-[14px] font-semibold text-foreground">{t("parcours.semaine.ensuite")}</h3>
          <ul className="mt-1 grid gap-1 md:grid-cols-3">
            {ensuite.map((p) => (
              <li key={p.cle} className="min-w-0">
                <p className="px-2 pt-1 text-[12px] font-semibold text-foreground first-letter:uppercase">{jourEnMots(p.jour, i18n.language)}</p>
                <LignePoint point={p} avecProjet={avecProjet} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
