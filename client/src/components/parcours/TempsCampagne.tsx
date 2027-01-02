// Le parcours de la cible d'une campagne, en quatre temps : elle te découvre, elle réagit, tu lui écris,
// elle répond. Puis ce qui arrive, posts et messages mêlés, dans l'ordre où la cible les verra.
import type { ReactNode } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowRight } from "lucide-react";
import { lundiDe, plusJours } from "@shared/atelier";
import { jourDe, regrouperSortis, type ReponseParcours } from "@shared/parcours";
import { formatLocalDate } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import { LignePoint } from "./LignePoint";
import { jourEnMots, type T } from "./textes";
import { useParcours } from "./useParcours";

const SEMAINES_DEVANT = 4;
const POINTS_MAX = 6;

function Temps({ n, titre, vif, lien, action, dernier, children }: {
  n: number; titre: string; /** Il s'y passe déjà quelque chose. */ vif: boolean; lien?: string | null; action?: string; dernier?: boolean; children: ReactNode;
}) {
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      {!dernier && <span aria-hidden="true" className="absolute bottom-0 left-[15px] top-8 w-px bg-border" />}
      <span aria-hidden="true" className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold tabular-nums", vif ? "bg-[color:var(--primary)] text-white" : "bg-muted text-muted-foreground")}>{n}</span>
      <div className="min-w-0 flex-1 sm:flex sm:items-start sm:gap-4">
        <div className="min-w-0 flex-1 pt-1">
          <h4 className="text-[15px] font-semibold leading-snug text-foreground">{titre}</h4>
          <div className="mt-0.5 space-y-0.5 text-[14px] leading-snug text-[color:var(--chiffre-doux)]">{children}</div>
        </div>
        {lien && action && (
          <Link href={lien} className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md text-[14px] font-semibold text-[color:var(--primary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {action}<ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>
    </li>
  );
}

export function TempsCampagneVue({ parcours, enPause = false }: { parcours: ReponseParcours; enPause?: boolean }) {
  const { t, i18n } = useTranslation();
  const temps = parcours.temps;
  if (!temps) return null;
  const { decouvre, reagit, ecris, repond } = temps;
  const jour = (iso: string) => jourEnMots(iso, i18n.language);
  const posts = [
    decouvre.sortis > 0 && t("parcours.resume.fait", { count: decouvre.sortis }),
    decouvre.aVenir > 0 && t("parcours.resume.prevu", { count: decouvre.aVenir }),
    decouvre.aFinir > 0 && t("parcours.resume.a_toi", { count: decouvre.aFinir }),
  ].filter(Boolean).join(" · ");
  const aVenir = regrouperSortis(parcours.points.filter((p) => p.genre !== "etape" && p.etat !== "fait" && p.jour >= parcours.aujourdhui)).slice(0, POINTS_MAX);

  return (
    <section aria-labelledby="titre-temps-campagne" className="rounded-2xl border border-border bg-card p-4">
      <h3 id="titre-temps-campagne" className="font-intertitre text-[19px] text-foreground">{t("parcours.temps.titre")}</h3>
      <ol className="mt-3">
        <Temps n={1} titre={t("parcours.temps.decouvre.titre")} vif={decouvre.sortis > 0} lien={decouvre.prochain?.lien ?? null} action={t("parcours.temps.decouvre.action")}>
          <p>{posts || t(enPause ? "parcours.temps.decouvre.enPause" : "parcours.temps.decouvre.rien")}</p>
          {decouvre.prochain && <p>{t("parcours.temps.decouvre.prochain", { jour: jour(decouvre.prochain.jour), titre: decouvre.prochain.titre })}</p>}
          {decouvre.sujets > 0 && <p>{t("parcours.temps.decouvre.sujets", { count: decouvre.sujets })}</p>}
        </Temps>
        <Temps n={2} titre={t("parcours.temps.reagit.titre")} vif={reagit.personnes > 0} lien={reagit.personnes > 0 ? "/engagement/revue" : null} action={t("parcours.temps.reagit.action")}>
          <p>
            {!reagit.suivi ? t("parcours.temps.reagit.sansSuivi") : reagit.personnes === 0 ? t("parcours.temps.reagit.rien") : t("parcours.temps.reagit.personnes", { count: reagit.personnes })}
          </p>
          {reagit.prospects > 0 && <p>{t("parcours.temps.reagit.prospects", { count: reagit.prospects })}</p>}
        </Temps>
        <Temps n={3} titre={t("parcours.temps.ecris.titre")} vif={(ecris?.enCours ?? 0) > 0}
          lien={ecris ? `/outreach/campaigns/${ecris.prospectionId}${ecris.aValider > 0 ? "?onglet=prospects&filtre=a_valider" : ""}` : "/outreach"}
          action={ecris && ecris.aValider > 0 ? t("parcours.temps.ecris.relire") : t("parcours.temps.ecris.action")}>
          {!ecris ? <p>{t("parcours.temps.ecris.rien")}</p> : (
            <>
              <p>{t(ecris.reliee ? "parcours.temps.ecris.enCours" : "parcours.temps.ecris.enCoursProjet", { count: ecris.enCours, nom: ecris.nom })}</p>
              {ecris.aValider > 0 && <p>{t("parcours.temps.ecris.aValider", { count: ecris.aValider })}</p>}
              {ecris.prochain && <p>{t("parcours.temps.ecris.prochain", { jour: jour(jourDe(ecris.prochain)) })}</p>}
            </>
          )}
        </Temps>
        <Temps n={4} dernier titre={t("parcours.temps.repond.titre")} vif={repond.repondu > 0} lien={repond.repondu > 0 || repond.aTraiter > 0 ? "/outreach?onglet=reponses" : null} action={t("parcours.temps.repond.action")}>
          <p>{repond.repondu > 0 ? t("parcours.temps.repond.repondu", { count: repond.repondu }) : t("parcours.temps.repond.rien")}</p>
          {repond.aTraiter > 0 && <p className="font-medium text-foreground">{t("parcours.temps.repond.aTraiter", { count: repond.aTraiter })}</p>}
        </Temps>
      </ol>
      {aVenir.length > 0 && (
        <div className="mt-4 border-t border-border/60 pt-3">
          <h4 className="text-[14px] font-semibold text-foreground">{t("parcours.temps.ensuite")}</h4>
          <ul className="mt-1">
            {aVenir.map((p, i) => (
              <li key={p.cle} className="sm:flex sm:items-start">
                <p className="px-2 pt-2 text-[13px] font-medium text-foreground first-letter:uppercase sm:w-[150px] sm:shrink-0 sm:pt-2.5">{p.jour === aVenir[i - 1]?.jour ? "" : jourEnMots(p.jour, i18n.language)}</p>
                <div className="min-w-0 flex-1"><LignePoint point={p} /></div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function TempsCampagne({ projectId, campagneId, enPause }: { projectId: number; campagneId: number; enPause?: boolean }) {
  const lundi = lundiDe(formatLocalDate(new Date()));
  const { parcours } = useParcours({ du: lundi, au: plusJours(lundi, 7 * SEMAINES_DEVANT - 1), projet: projectId, campagne: campagneId });
  return parcours ? <TempsCampagneVue parcours={parcours} enPause={enPause} /> : null;
}
