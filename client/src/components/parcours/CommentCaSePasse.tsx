// « Comment ça se passe » : le fil d'un projet, semaine par semaine. Deux semaines derrière, six devant :
// posts, messages, étapes, débuts et fins de campagne sur une seule ligne de temps.
import { useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowRight } from "lucide-react";
import { lundiDe, plusJours } from "@shared/atelier";
import { regrouperSortis, type ReponseParcours } from "@shared/parcours";
import { formatLocalDate } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import { LignePoint } from "./LignePoint";
import { NayaVoitVenir } from "./NayaVoitVenir";
import { jourEnMots, phraseDuVide, resumeDesPosts } from "./textes";
import { useParcours } from "./useParcours";

const DERRIERE = 2;
const DEVANT = 6;
const LIGNES_MAX = 6;

/** Les semaines à afficher : les vides de la fin se taisent, les vides du milieu se voient (c'est un trou). */
export function semainesDuFil(parcours: ReponseParcours) {
  const courante = lundiDe(parcours.aujourdhui);
  const semaines: { lundi: string; points: ReponseParcours["points"]; sujets: ReponseParcours["sujets"]; moment: "passe" | "courante" | "avenir" }[] = [];
  for (let l = parcours.du; l <= parcours.au; l = plusJours(l, 7)) {
    semaines.push({
      lundi: l, moment: l < courante ? "passe" : l === courante ? "courante" : "avenir",
      points: parcours.points.filter((p) => p.jour >= l && p.jour <= plusJours(l, 6)), sujets: parcours.sujets.filter((s) => s.lundi === l),
    });
  }
  const plein = (s: (typeof semaines)[number]) => s.points.length > 0 || s.sujets.length > 0;
  const premiere = semaines.findIndex((s) => plein(s) || s.moment === "courante");
  let derniere = semaines.length - 1;
  while (derniere > premiere && !plein(semaines[derniere]) && semaines[derniere].moment !== "courante") derniere--;
  return semaines.slice(premiere, derniere + 1);
}

export function FilDuProjet({ parcours }: { parcours: ReponseParcours }) {
  const { t, i18n } = useTranslation();
  const [toutes, setToutes] = useState<Set<string>>(new Set());
  const semaines = semainesDuFil(parcours);
  const vide = semaines.every((s) => s.points.length === 0 && s.sujets.length === 0);
  // La vraie cause (« la campagne est prête, mais pas lancée »), et son geste, plutôt qu'un conseil général.
  const raison = vide && parcours.vides[0] ? phraseDuVide(t as any, parcours.vides[0], i18n.language, true) : null;
  return (
    <section aria-labelledby="titre-fil-projet" className="rounded-2xl border border-border bg-card p-4">
      <h2 id="titre-fil-projet" className="font-intertitre text-[21px] text-foreground">{t("parcours.fil.titre")}</h2>
      {vide ? (
        <div className="mt-1">
          <p className="text-[15px] text-[color:var(--chiffre-doux)]">{t("parcours.fil.vide")}{raison?.phrase && ` ${raison.phrase}`}</p>
          <Link href={raison?.action?.lien ?? "/campaigns"} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md text-[14px] font-semibold text-[color:var(--primary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {raison?.action?.texte ?? t("parcours.vide.actions.aucune_campagne")}<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <ol className="mt-3">
          {semaines.map((s, i) => {
            // Les semaines passées tiennent en une ligne : on regarde surtout devant.
            const lignes = regrouperSortis(s.points);
            const replie = s.moment === "passe" && lignes.length > 2 && !toutes.has(s.lundi);
            const visibles = replie ? [] : toutes.has(s.lundi) || lignes.length <= LIGNES_MAX ? lignes : lignes.slice(0, LIGNES_MAX - 1);
            const caches = lignes.length - visibles.length;
            const resume = resumeDesPosts(t as any, s.points);
            return (
              <li key={s.lundi} aria-current={s.moment === "courante" ? "date" : undefined} className="relative flex gap-3 pb-3 last:pb-0">
                {i < semaines.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-[7px] top-6 w-px bg-border" />}
                <span aria-hidden="true" className={cn("mt-[5px] h-[15px] w-[15px] shrink-0 rounded-full border-2", s.moment === "courante" ? "border-[color:var(--primary)] bg-[color:var(--primary)]" : s.moment === "passe" ? "border-[color:var(--fil-doux)] bg-[color:var(--fil-doux)]" : "border-[color:var(--fil-doux)] bg-card")} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <h3 className="text-[15px] font-semibold text-foreground">
                      {s.moment === "courante" ? t("parcours.fil.cetteSemaine") : t("parcours.fil.semaineDu", { jour: new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${s.lundi}T12:00:00Z`)) })}
                    </h3>
                    {resume && <span className="text-[13px] text-muted-foreground">{resume}</span>}
                  </div>
                  {s.points.length === 0 && <p className="text-[14px] text-[color:var(--chiffre-doux)]">{s.sujets.length > 0 ? t("parcours.semaine.sujets", { count: s.sujets.length }) : t("parcours.fil.rienCetteSemaine")}</p>}
                  {visibles.length > 0 && (
                    <ul className="-mx-2 grid gap-x-3 lg:grid-cols-2">
                      {visibles.map((p) => (
                        <li key={p.cle} className="flex min-w-0 items-start">
                          <span className="w-[52px] shrink-0 pl-2 pt-[11px] text-[12px] text-muted-foreground">{jourEnMots(p.jour, i18n.language, true)}</span>
                          <div className="min-w-0 flex-1"><LignePoint point={p} /></div>
                        </li>
                      ))}
                    </ul>
                  )}
                  {s.points.length > 0 && s.sujets.length > 0 && !replie && <p className="text-[13px] text-muted-foreground">{t("parcours.semaine.sujets", { count: s.sujets.length })}</p>}
                  {caches > 0 && (
                    <button type="button" onClick={() => setToutes((x) => new Set(x).add(s.lundi))}
                      className="inline-flex min-h-[44px] items-center rounded-md text-[14px] font-medium text-[color:var(--primary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {replie ? t("parcours.fil.voir", { count: caches }) : t("parcours.fil.voirPlus", { count: caches })}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default function CommentCaSePasse({ projectId }: { projectId: number }) {
  const lundi = lundiDe(formatLocalDate(new Date()));
  const { parcours } = useParcours({ du: plusJours(lundi, -7 * DERRIERE), au: plusJours(lundi, 7 * DEVANT + 6), projet: projectId });
  if (!parcours) return null;
  return (
    <div className="space-y-4">
      {/* Les alertes sans projet (ta journée déborde) ont leur place sur Semaine, pas ici. */}
      <NayaVoitVenir alertes={parcours.alertes.filter((a) => a.projectId === projectId)} />
      <FilDuProjet parcours={parcours} />
    </div>
  );
}
