// « Naya voit venir » : trois choses au plus, la plus urgente d'abord, chacune avec sa raison et son geste.
// Rien à signaler : rien à l'écran.
import { useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowRight, X } from "lucide-react";
import type { Alerte, CodeAlerte } from "@shared/parcours";
import { cn } from "@/lib/utils";
import { lireMasquees, masquer } from "./masquees";
import { phraseDeLAlerte } from "./textes";

export const ALERTES_MAX = 3;

export function alertesAMontrer(alertes: Alerte[], masquees: string[], codes?: readonly CodeAlerte[]): Alerte[] {
  return alertes.filter((a) => !masquees.includes(a.cle) && (!codes || codes.includes(a.code))).slice(0, ALERTES_MAX);
}

export function NayaVoitVenir({ alertes, codes, className }: { alertes: Alerte[]; codes?: readonly CodeAlerte[]; className?: string }) {
  const { t, i18n } = useTranslation();
  const [masquees, setMasquees] = useState(lireMasquees);
  const liste = alertesAMontrer(alertes, masquees, codes);
  if (liste.length === 0) return null;
  return (
    <section aria-labelledby="titre-voit-venir" className={cn("rounded-2xl bg-card p-4 shadow-cocon", className)}>
      <h2 id="titre-voit-venir" className="font-intertitre text-[18px] text-foreground">{t("parcours.alertes.titre")}</h2>
      <ul className="mt-1 divide-y divide-border/60">
        {liste.map((a) => {
          const { phrase, action } = phraseDeLAlerte(t as any, a, i18n.language);
          return (
            <li key={a.cle} className="flex items-start gap-2 py-1.5">
              <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                <p className="pt-2 text-[15px] leading-snug text-foreground sm:flex-1 sm:py-2">{phrase}</p>
                {action && (
                  <Link href={action.lien} className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md text-[14px] font-semibold text-[color:var(--primary)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {action.texte}<ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
              </div>
              <button type="button" onClick={() => setMasquees(masquer(a.cle))} aria-label={t("parcours.alertes.masquer")} title={t("parcours.alertes.masquer")}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
