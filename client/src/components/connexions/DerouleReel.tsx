// Connecteur Naya (spec 2026-12-09) : sous le Script d'un Reel, le déroulé rangé depuis Claude ou
// ChatGPT (d'où il vient, la demande, les corrections, les refus). Rien si rien n'a été rangé.
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";

interface Echange { id: number; source: string; genre: string | null; demande: string | null; corrections: string[]; refus: string[]; resume: string | null; le: string }

export default function DerouleReel({ postId }: { postId: number }) {
  const { t, i18n } = useTranslation();
  const { data } = useQuery<Echange[]>({ queryKey: [`/api/connecteur/echanges/${postId}`], throwOnError: false });
  const e = data?.[0];
  if (!e) return null;
  const date = new Date(e.le).toLocaleDateString(i18n.language, { day: "numeric", month: "short" });
  return (
    <details className="rounded-md border bg-muted/30 px-3 py-2 text-[13px]" data-testid={`deroule-${postId}`}>
      <summary className="cursor-pointer text-muted-foreground">
        {t("connecteur.deroule.titre", { source: t(`connecteur.sources.${e.source}`, { defaultValue: e.source }), date })}
        {e.corrections.length > 0 && ` · ${t("connecteur.deroule.nCorrections", { count: e.corrections.length })}`}
      </summary>
      <div className="mt-2 space-y-2">
        {e.demande && <p><span className="font-medium">{t("connecteur.deroule.demande")}</span> {e.demande}</p>}
        {e.resume && <p className="text-muted-foreground">{e.resume}</p>}
        {e.corrections.length > 0 && (
          <div><p className="font-medium">{t("connecteur.deroule.corrections")}</p>
            <ul className="list-disc pl-5">{e.corrections.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
        )}
        {e.refus.length > 0 && (
          <div><p className="font-medium">{t("connecteur.deroule.refus")}</p>
            <ul className="list-disc pl-5">{e.refus.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
        )}
      </div>
    </details>
  );
}
