// Les titres que Naya parcourt chaque matin : en couper un, en ajouter un, voir qui n'a pas répondu.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { EditionVue } from "@shared/edition";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { editionApi, erreurMagazine } from "@/lib/edition";
import { RESUME } from "./CarteSujet";

export default function TesMagazines({ magazines, onChange }: { magazines: EditionVue["magazines"]; onChange: () => unknown }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [occupe, setOccupe] = useState<string | null>(null);
  const [adresse, setAdresse] = useState("");
  const [nom, setNom] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const muets = magazines.filter((m) => m.muet).length;
  const actifs = magazines.filter((m) => m.actif).length;

  const activer = async (url: string, actif: boolean) => {
    setOccupe(url);
    try {
      await editionApi.activerMagazine(url, actif);
      await onChange();
    } catch {
      toast({ title: t("edito.erreur"), variant: "destructive" });
    } finally {
      setOccupe(null);
    }
  };
  const ajouter = async () => {
    setOccupe("ajout");
    setErreur(null);
    try {
      await editionApi.ajouterMagazine(adresse, nom);
      setAdresse("");
      setNom("");
      toast({ title: t("edito.magazines.ajoute") });
      await onChange();
    } catch (e) {
      const code = erreurMagazine(e);
      setErreur(code ? t(`edito.magazines.erreurs.${code}`) : t("edito.erreur"));
    } finally {
      setOccupe(null);
    }
  };

  return (
    <details className="rounded-2xl border border-border bg-card px-5 py-2 sm:px-6">
      <summary className="flex min-h-[44px] cursor-pointer flex-wrap items-center gap-x-3 text-[16px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="font-semibold underline underline-offset-4">{t("edito.magazines.titre")}</span>
        <span className="text-[14px] text-muted-foreground">
          {[t("edito.magazines.resume", { count: actifs }), muets ? t("edito.magazines.muets", { count: muets }) : null].filter(Boolean).join(", ")}
        </span>
      </summary>
      <form className="grid gap-2 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); if (adresse.trim()) ajouter(); }}>
        <Input value={adresse} onChange={(e) => setAdresse(e.target.value)} aria-label={t("edito.magazines.adresse")} placeholder={t("edito.magazines.adresse")} inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={500} className="h-11 text-[16px]" />
        <Input value={nom} onChange={(e) => setNom(e.target.value)} aria-label={t("edito.magazines.nom")} placeholder={t("edito.magazines.nom")} maxLength={80} className="h-11 text-[16px]" />
        <Button type="submit" variant="outline" className="h-11" disabled={occupe !== null || !adresse.trim()}>{t("edito.magazines.ajouter")}</Button>
      </form>
      {erreur && <p role="alert" className="pb-2 text-[15px] text-destructive">{erreur}</p>}
      <ul className="divide-y divide-border">
        {magazines.map((m) => (
          <li key={m.url} className="flex min-h-[52px] items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <a href={m.url} target="_blank" rel="noopener noreferrer" className="break-words text-[15px] text-foreground hover:underline">{m.nom}</a>
              {(m.muet || m.type === "recherche") && <span className="block text-[14px] text-muted-foreground">{t(m.muet ? "edito.magazines.muet" : "edito.magazines.recherche")}</span>}
            </span>
            <Switch checked={m.actif} disabled={occupe !== null} aria-label={t("edito.magazines.lire", { nom: m.nom })} onCheckedChange={(v) => activer(m.url, v)} />
          </li>
        ))}
      </ul>
    </details>
  );
}
