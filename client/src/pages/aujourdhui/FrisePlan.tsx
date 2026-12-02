// La frise du plan à rebours (spec 2026-12-02, choix A) : les phases d'aujourd'hui à l'échéance,
// la phase critique en rouge, et, en touchant une phase, ses leviers avec leur rythme. En
// proposition, l'utilisatrice peut éteindre un levier, changer un rythme ou l'échéance, puis
// valider ou appliquer ses modifications. En lecture, la phase du jour et l'état des étapes.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  dateCourte, leviersDeLaFrise, libelleCadence, phaseDuJour, reglagesDepuis,
  type EtatLevier, type FriseVue, type LevierVue, type Reglage,
} from "./frise-logique";

type Props = {
  frise: FriseVue;
  mode: "proposition" | "lecture";
  echeanceProposee?: boolean;
  provisoire?: boolean;
  jalons?: { phase: number; status: string | null }[];
  aujourdhui?: string;
  occupe?: boolean;
  onValider?: () => void;
  onAppliquer?: (corps: { echeance?: string; reglages: Reglage[] }) => void;
  onRefaire?: () => void;
};

const boutonPrincipal =
  "inline-flex min-h-[44px] items-center rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50";
const boutonSecondaire =
  "inline-flex min-h-[44px] items-center rounded-full px-4 text-[15px] font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

export function FrisePlan(p: Props) {
  const { t, i18n } = useTranslation();
  const d = (j: string) => dateCourte(j, i18n.language || "fr");
  const [ouverte, setOuverte] = useState<number | null>(null);
  const [etat, setEtat] = useState<Record<string, EtatLevier>>({});
  const [echeance, setEcheance] = useState(p.frise.echeance);
  const jour = p.aujourdhui ?? p.frise.aujourdhui;
  const duJour = p.mode === "lecture" ? phaseDuJour(p.frise, jour) : null;
  const tous = leviersDeLaFrise(p.frise);
  const reglages = reglagesDepuis(tous, etat);
  const modifie = reglages.length > 0 || echeance !== p.frise.echeance;
  const phase = p.frise.phases.find((x) => x.numero === ouverte) ?? null;

  const etatDe = (l: LevierVue): EtatLevier => etat[l.id] ?? { actif: true, cadenceMin: l.cadence?.min };
  const regler = (l: LevierVue, e: Partial<EtatLevier>) => setEtat((s) => ({ ...s, [l.id]: { ...etatDe(l), ...e } }));

  return (
    <div className="mt-4 space-y-4">
      <ul className="space-y-1 text-[14px] leading-[1.5] text-muted-foreground">
        <li>
          {t("plan.echeance")} : <span className="font-semibold text-foreground">{d(p.frise.echeance)}</span>
          {p.echeanceProposee && <span> · {t("plan.echeanceProposee")}</span>}
        </li>
        {p.frise.serree && <li>{t("plan.serree")}</li>}
        {p.frise.tropCourte && <li className="text-destructive">{t("plan.tropCourte", { date: d(p.frise.echeanceMinimale) })}</li>}
        {p.provisoire && <li>{t("plan.provisoire")}</li>}
      </ul>

      <ol className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2" aria-label={t("plan.titreSansObjectif")}>
        {p.frise.phases.map((ph) => {
          const statut = p.jalons?.find((j) => j.phase === ph.numero)?.status;
          return (
            <li key={ph.numero} className="w-[220px] shrink-0 snap-start">
              <button
                type="button"
                aria-expanded={ouverte === ph.numero}
                onClick={() => setOuverte((o) => (o === ph.numero ? null : ph.numero))}
                className={cn(
                  "flex h-full w-full flex-col gap-2 rounded-carte border bg-card p-4 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  ph.critique ? "border-2 border-destructive" : "border-border",
                  ouverte === ph.numero && "bg-muted",
                )}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-semibold text-foreground">{t("plan.phase", { n: ph.numero })}</span>
                  {ph.critique && <span className="rounded-full bg-destructive px-2 py-0.5 text-[12px] font-semibold text-destructive-foreground">{t("plan.critique")}</span>}
                  {duJour === ph.numero && <span className="rounded-full bg-primary px-2 py-0.5 text-[12px] font-semibold text-primary-foreground">{t("plan.aujourdhui")}</span>}
                </span>
                <span className="text-[13px] tabular-nums text-muted-foreground">{t("plan.dates", { debut: d(ph.debut), fin: d(ph.fin) })}</span>
                {statut && <span className="text-[13px] text-muted-foreground">{t(`plan.etat.${statut}`)}</span>}
                <ul className="space-y-1">
                  {ph.etapes.map((e) => (
                    <li key={e.id} className={cn("flex gap-1.5 break-words text-[14px] leading-[1.4] text-foreground", e.critique && "font-semibold")}>
                      {e.critique && <span aria-hidden="true" className="mt-[6px] h-2 w-2 shrink-0 rounded-full bg-destructive" />}
                      <span className="min-w-0">{e.titre}</span>
                    </li>
                  ))}
                </ul>
              </button>
            </li>
          );
        })}
      </ol>

      {phase && (
        <section aria-label={t("plan.leviers")} className="rounded-carte bg-muted/50 p-4">
          <h3 className="text-[15px] font-semibold text-foreground">{t("plan.leviers")} · {t("plan.phase", { n: phase.numero })}</h3>
          {phase.leviers.length === 0 && <p className="mt-2 text-[14px] text-muted-foreground">{t("plan.aucunLevier")}</p>}
          <ul className="mt-2 divide-y divide-border">
            {phase.leviers.map((l) => {
              const e = etatDe(l);
              return (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className={cn("break-words text-[14px] text-foreground", l.critique && "font-semibold", !e.actif && "line-through opacity-60")}>
                      {l.nom}{l.critique && <span className="ml-2 text-[12px]">· {t("plan.critique")}</span>}
                    </p>
                    <p className="text-[13px] text-muted-foreground">
                      {libelleCadence(l.cadence, t)}
                      {l.module && <> · {t("plan.pilotePar", { module: t(`plan.module.${l.module}`) })}</>}
                      {l.nonSource && <> · {t("plan.nonSource")}</>}
                    </p>
                  </div>
                  {p.mode === "proposition" && (
                    <div className="flex items-center gap-3">
                      {l.cadence && e.actif && (
                        <label className="flex items-center gap-1 text-[13px] text-muted-foreground">
                          <span className="sr-only">{t("plan.rythme")}</span>
                          <select
                            className="min-h-[36px] rounded-md border border-border bg-background px-2 text-[14px] text-foreground"
                            value={e.cadenceMin ?? l.cadence.min}
                            onChange={(ev) => regler(l, { cadenceMin: Number(ev.target.value) })}
                          >
                            {Array.from({ length: l.cadence.max + 2 }, (_, i) => i + 1).map((n) => (
                              <option key={n} value={n}>{n}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
                        <span>{t("plan.actif")}</span>
                        <Switch checked={e.actif} onCheckedChange={(v) => regler(l, { actif: v })} />
                      </label>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {p.frise.ecartes.length > 0 && (
        <div className="text-[13px] leading-[1.5] text-muted-foreground">
          <p className="font-semibold">{t("plan.ecartes")}</p>
          <ul className="list-disc pl-5">{p.frise.ecartes.map((x) => <li key={x.id} className="break-words">{x.raison}</li>)}</ul>
        </div>
      )}

      {p.mode === "proposition" && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[14px] text-muted-foreground">
            {t("plan.echeance")}
            <input type="date" value={echeance} onChange={(ev) => setEcheance(ev.target.value)}
              className="min-h-[40px] rounded-md border border-border bg-background px-2 text-[14px] text-foreground" />
          </label>
          {modifie ? (
            <button type="button" className={boutonPrincipal} disabled={p.occupe}
              onClick={() => p.onAppliquer?.({ ...(echeance !== p.frise.echeance ? { echeance } : {}), reglages })}>
              {t("plan.appliquer")}
            </button>
          ) : (
            <button type="button" className={boutonPrincipal} disabled={p.occupe} onClick={() => p.onValider?.()}>{t("plan.valider")}</button>
          )}
          <button type="button" className={boutonSecondaire} disabled={p.occupe} onClick={() => p.onRefaire?.()}>{t("plan.refaire")}</button>
        </div>
      )}
    </div>
  );
}
