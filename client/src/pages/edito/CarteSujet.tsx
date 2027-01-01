// Un sujet proposé : l'idée, ce que nous affirmons, d'où ça vient. Écarté, il se replie sur une
// ligne, avec de quoi revenir en arrière ou dire pourquoi.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ImageRendue, SujetVue } from "@shared/edition";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { jourAffiche } from "@/lib/date-affichee";
import { editionApi, insecables, nomSujet } from "@/lib/edition";

export const RESUME = "flex min-h-[44px] cursor-pointer items-center text-[15px] font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Ce que Naya a décidé, et ce qui reste à vérifier. */
export function Pourquoi({ sujet: s, avecThese = false }: { sujet: SujetVue; avecThese?: boolean }) {
  const { t } = useTranslation();
  const these = avecThese ? s.these : "";
  if (!these && !s.decision && !s.hypothese) return null;
  return (
    <details className="open:basis-full">
      <summary className={RESUME}>{t("edito.pourquoi")}</summary>
      <div className="space-y-2 pb-2 text-[15px] leading-relaxed text-foreground">
        {these && <p>{insecables(these)}</p>}
        {s.decision && <p>{insecables(s.decision)}</p>}
        {s.hypothese && <p><span className="font-semibold">{t("edito.aSurveiller")} : </span>{insecables(s.hypothese)}</p>}
      </div>
    </details>
  );
}

const LIEN_SOURCE = "block break-words py-2 text-[15px] text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export function Sources({ sujet: s, images = [], className = "min-w-0 flex-1" }: { sujet: SujetVue; images?: ImageRendue[]; className?: string }) {
  const { t, i18n } = useTranslation();
  return (
    <details className={className}>
      <summary className={RESUME}>{t("edito.sources", { count: s.sources.length })}</summary>
      <ul className="space-y-1 pb-1">
        {s.sources.map((x) => (
          <li key={x.url}>
            <a href={x.url} target="_blank" rel="noopener noreferrer" className={LIEN_SOURCE}>
              {x.titre}
              <span className="block text-[14px] text-muted-foreground">{x.magazine}, {jourAffiche(x.date, i18n.language, { day: "numeric", month: "long" }) || t("edito.sansDate")}</span>
            </a>
          </li>
        ))}
        {images.map((x) => (
          <li key={x.url}><a href={x.url} target="_blank" rel="noopener noreferrer" className={LIEN_SOURCE}>{t("edito.reel.image", { page: x.page })}<span className="block text-[14px] text-muted-foreground">{siteDe(x.url)}</span></a></li>
        ))}
      </ul>
    </details>
  );
}
const siteDe = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

export default function CarteSujet({ sujet: s, onChange }: { sujet: SujetVue; onChange: () => unknown }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [occupe, setOccupe] = useState(false);
  const [raison, setRaison] = useState("");
  const agir = async (f: () => Promise<unknown>) => {
    setOccupe(true);
    try {
      await f();
      await onChange();
    } catch {
      toast({ title: t("edito.erreur"), variant: "destructive" });
    } finally {
      setOccupe(false);
    }
  };

  if (s.etat === "ecarte") {
    return (
      <article className="space-y-2 rounded-2xl border border-dashed border-border px-5 py-3">
        <div className="flex items-center justify-between gap-x-3">
          <p className="min-w-0 text-[15px] text-muted-foreground">{t("edito.ecarte")} : {nomSujet(s)}</p>
          <Button variant="ghost" className="min-h-[44px] shrink-0" disabled={occupe} aria-label={t("edito.annulerSujet", { sujet: nomSujet(s) })} onClick={() => agir(() => editionApi.reprendre(s.id))}>{t("edito.annuler")}</Button>
        </div>
        {s.raisonEcart ? <p className="pb-1 text-[15px] text-foreground">{s.raisonEcart}</p> : (
          <form className="flex gap-2 pb-1" onSubmit={(e) => { e.preventDefault(); if (raison.trim()) agir(() => editionApi.ecarter(s.id, raison.trim())); }}>
            <Input value={raison} onChange={(e) => setRaison(e.target.value)} maxLength={500} aria-label={t("edito.raison")} placeholder={t("edito.raison")} className="h-11 text-[16px]" />
            {raison.trim() && <Button type="submit" variant="outline" className="h-11" disabled={occupe}>{t("edito.noter")}</Button>}
          </form>
        )}
      </article>
    );
  }

  return (
    <article className="space-y-3 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <header className="space-y-1.5">
        <p className="text-[14px] text-muted-foreground">
          {[nomSujet(s), s.stade ? t(`edito.stade.${s.stade}`) : null].filter(Boolean).join(" · ")}
        </p>
        <h2 className="text-[20px] font-semibold leading-snug text-foreground sm:text-[22px]">{insecables(s.mecanisme)}</h2>
        {s.dates && <p className="text-[14px] text-muted-foreground">{insecables(s.dates)}</p>}
      </header>
      {s.these && <p className="text-[16px] leading-relaxed text-foreground">{insecables(s.these)}</p>}
      <Pourquoi sujet={s} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Sources sujet={s} />
        <Button variant="outline" className="min-h-[44px] shrink-0" disabled={occupe} aria-label={t("edito.ecarterSujet", { sujet: nomSujet(s) })} onClick={() => agir(() => editionApi.ecarter(s.id))}>
          {t("edito.ecarter")}
        </Button>
      </div>
    </article>
  );
}
