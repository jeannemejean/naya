// Communauté (chantier 4) : les réglages d'un compte — son projet (voix et règles de réponse),
// « Naya répond seule », pause 24 h, rodage en cours, permissions Instagram manquantes.
import { useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Project } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { communauteApi, type VueCompte } from "@/lib/communaute";

export default function Reglages({ compte, onChange }: { compte: VueCompte; onChange: () => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [occupe, setOccupe] = useState(false);
  const { data: projets = [] } = useQuery<Project[]>({ queryKey: ["/api/projects?limit=200"] });
  const maintenant = new Date();
  const enPause = compte.reglage.pauseJusqua != null && new Date(compte.reglage.pauseJusqua) > maintenant;
  const enRodage = compte.reglage.rodageJusqua != null && new Date(compte.reglage.rodageJusqua) > maintenant;
  const date = (iso: string) => new Date(iso).toLocaleString(i18n.language, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

  const changer = async (patch: Parameters<typeof communauteApi.reglages>[1]) => {
    setOccupe(true);
    try {
      const r = await communauteApi.reglages(compte.id, patch);
      if (!r?.ok) throw new Error();
      onChange();
    } catch {
      toast({ title: t("communaute.erreur"), variant: "destructive" });
    } finally {
      setOccupe(false);
    }
  };

  return (
    <section aria-labelledby={`reglages-${compte.id}`} className="rounded-2xl border border-border bg-card p-4 space-y-3">
      <h2 id={`reglages-${compte.id}`} className="font-accueil text-[17px] text-foreground">@{compte.nom}</h2>
      {(!compte.permissions.commentaires) && (
        <p className="text-[14px] text-foreground">
          {t("communaute.reglages.permissionManquante")}{" "}
          <Link href="/settings" className="font-medium underline underline-offset-2">{t("communaute.reglages.reconnecter")}</Link>
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <label className="space-y-1 text-[14px] text-foreground">
          <span className="block font-medium">{t("communaute.reglages.projet")}</span>
          <select
            className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-[14px]"
            value={compte.projectId ?? ""}
            disabled={occupe}
            onChange={(e) => changer({ projectId: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">{t("communaute.reglages.aucunProjet")}</option>
            {projets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-h-[44px] items-center gap-2 text-[14px] text-foreground">
            <Switch
              checked={compte.reglage.repondSeule && compte.projectId != null}
              disabled={occupe || compte.projectId == null}
              onCheckedChange={(v) => changer({ repondSeule: v })}
            />
            {t("communaute.reglages.repondSeule")}
          </label>
          <Button variant="outline" className="min-h-[44px]" disabled={occupe} onClick={() => changer({ pause24h: !enPause })}>
            {enPause ? t("communaute.reglages.reprendre") : t("communaute.reglages.pause")}
          </Button>
        </div>
      </div>
      {compte.projectId == null && <p className="text-[13px] text-muted-foreground">{t("communaute.reglages.sansProjet")}</p>}
      {enPause && <p className="text-[13px] text-muted-foreground">{t("communaute.reglages.enPause", { date: date(compte.reglage.pauseJusqua!) })}</p>}
      {enRodage && <p className="text-[13px] text-muted-foreground">{t("communaute.reglages.rodage", { date: date(compte.reglage.rodageJusqua!) })}</p>}
    </section>
  );
}
