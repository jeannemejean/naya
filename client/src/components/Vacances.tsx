// « Vacances » dans le Planning : dire du… au…, Naya ne place plus rien ces jours-là et reprend au retour.
// L'encart s'ouvre par le bouton de l'en-tête et reste affiché tant que des vacances sont prévues.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Palmtree, X } from "lucide-react";
import { jourDeRetour, phraseVacances, vacancesEnCours, type Vacances } from "@shared/vacances";
import { useToast } from "@/hooks/use-toast";
import { jourAffiche } from "@/lib/date-affichee";
import { formatLocalDate } from "@/lib/dateUtils";
import { apiRequest } from "@/lib/queryClient";

type Bilan = { periodes: Vacances[]; deplacees: number; avancees: number; rangees: number; posts: number; echeances: string[] };
const CLE = ["/api/vacances"];
const RAISONS = ["dates", "ordre", "passee", "trop_long", "occupe", "introuvable"];

export function useVacances(): Vacances[] {
  // Illisible : l'écran reste comme d'habitude, sans encart.
  const { data } = useQuery<{ periodes: Vacances[] } | null>({ queryKey: CLE, throwOnError: false });
  return data?.periodes ?? [];
}

export function BoutonVacances({ ouvert, onBasculer }: { ouvert: boolean; onBasculer: () => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onBasculer}
      aria-expanded={ouvert}
      className="flex items-center gap-1.5 font-display text-[9px] px-3 py-1.5 rounded-sm border border-naya-olive-18 text-naya-olive-55 hover:text-naya-olive hover:border-naya-olive-35 transition-colors cursor-pointer"
    >
      <Palmtree className="h-3 w-3" aria-hidden />
      {t("vacances.bouton")}
    </button>
  );
}

/** Poser ou retirer des vacances, et dire ce que Naya a fait des tâches. L'encart et le menu d'un jour. */
export function useGestesVacances() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const dire = (b: Bilan, retrait: boolean) => [
    b.deplacees > 0 && t(retrait ? "vacances.revenues" : "vacances.deplacees", { count: b.deplacees }),
    b.avancees > 0 && t("vacances.avancees", { count: b.avancees }),
    b.rangees > 0 && t(retrait ? "vacances.remises" : "vacances.sautees", { count: b.rangees }),
    b.posts > 0 && t("vacances.posts", { count: b.posts }),
    b.echeances.length > 0 && t("vacances.echeances", {
      count: b.echeances.length,
      titres: b.echeances.slice(0, 2).map((titre) => t("planning.suite.citation", { titre })).join(", ") + (b.echeances.length > 2 ? "…" : ""),
    }),
  ].filter(Boolean).join(" ");
  const rate = (e: unknown) => {
    const raison = RAISONS.find((r) => String((e as Error)?.message ?? "").includes(`"${r}"`));
    toast({ title: t(raison ? `vacances.refus.${raison}` : "vacances.echec"), variant: "destructive" });
  };
  const fini = (b: Bilan, retrait: boolean) => {
    queryClient.setQueryData(CLE, { periodes: b.periodes });
    queryClient.invalidateQueries(); // planning, accueil, jours : tout l'agenda a bougé
    toast({ title: t(retrait ? "vacances.retirees" : "vacances.posees"), description: dire(b, retrait) || undefined });
  };
  const poser = useMutation({
    mutationFn: async (p: Vacances): Promise<Bilan> => (await apiRequest("POST", "/api/vacances", { debut: p.debut, fin: p.fin })).json(),
    onSuccess: (b) => fini(b, false),
    onError: rate,
  });
  const retirer = useMutation({
    mutationFn: async (p: Vacances): Promise<Bilan> => (await apiRequest("DELETE", `/api/vacances/${p.debut}`)).json(),
    onSuccess: (b) => fini(b, true),
    onError: rate,
  });
  return { poser, retirer };
}

export function EncartVacances({ ouvert, onFermer, workDays }: { ouvert: boolean; onFermer: () => void; workDays?: string | null }) {
  const { t, i18n } = useTranslation();
  const periodes = useVacances();
  const { poser, retirer } = useGestesVacances();
  const [debut, setDebut] = useState("");
  const [fin, setFin] = useState("");
  const langue = i18n.language?.startsWith("en") ? "en" : "fr";
  const aujourdhui = formatLocalDate(new Date());
  const occupe = poser.isPending || retirer.isPending;

  if (!ouvert && periodes.length === 0) return null;
  const champ = "h-9 rounded-lg border border-naya-olive-18 bg-background px-2.5 text-[13px] text-foreground";
  return (
    <section className="mb-4 rounded-2xl border border-naya-olive-18 bg-card px-4 py-3" aria-label={t("vacances.titre")} data-testid="encart-vacances">
      {periodes.map((p) => {
        const enCours = vacancesEnCours([p], aujourdhui);
        return (
          <div key={p.debut} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-0.5">
            <Palmtree className="h-4 w-4 flex-shrink-0 text-primary" aria-hidden />
            <p className="min-w-0 flex-1 text-[13px] leading-snug text-foreground">
              <span className="font-medium">{t(enCours ? "vacances.enCours" : "vacances.prevues", { periode: phraseVacances(p, langue) })}</span>{" "}
              <span className="text-muted-foreground">{t("vacances.reprise", { jour: jourAffiche(jourDeRetour(p, workDays, periodes), langue, { weekday: "long", day: "numeric", month: "long" }) })}</span>
            </p>
            <button type="button" disabled={occupe} onClick={() => retirer.mutate(p)}
              className="text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50">
              {t(retirer.isPending && retirer.variables?.debut === p.debut ? "vacances.enregistre" : "vacances.retirer")}
            </button>
          </div>
        );
      })}
      {ouvert && (
        <form className={`flex flex-wrap items-end gap-3 ${periodes.length ? "mt-3 border-t border-naya-olive-10 pt-3" : ""}`}
          onSubmit={(e) => { e.preventDefault(); poser.mutate({ debut, fin }, { onSuccess: () => { setDebut(""); setFin(""); onFermer(); } }); }}>
          <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
            {t("vacances.du")}
            <input type="date" required min={aujourdhui} value={debut} className={champ}
              onChange={(e) => { setDebut(e.target.value); if (!fin || fin < e.target.value) setFin(e.target.value); }} />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-muted-foreground">
            {t("vacances.au")}
            <input type="date" required min={debut || aujourdhui} value={fin} className={champ} onChange={(e) => setFin(e.target.value)} />
          </label>
          <button type="submit" disabled={occupe || !debut || !fin}
            className="h-9 rounded-lg bg-primary px-4 text-[13px] text-primary-foreground disabled:opacity-50">
            {t(poser.isPending ? "vacances.enregistre" : "vacances.poser")}
          </button>
          <button type="button" onClick={onFermer} aria-label={t("vacances.fermer")} className="ml-auto self-start p-1 text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
          <p className="basis-full text-[12px] leading-snug text-muted-foreground">{t("vacances.explication")}</p>
        </form>
      )}
    </section>
  );
}
