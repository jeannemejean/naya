// Atelier v2 : les posts sans date. Aucune semaine ne peut les montrer (brouillon créé depuis un modèle,
// post que Naya a retiré du calendrier) : ils attendent ici. Leur donner un jour les remet dans l'atelier.
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronDown, Trash2 } from "lucide-react";
import { lundiDe } from "@shared/atelier";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { jourAffiche } from "@/lib/date-affichee";
import { formatLocalDate } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import { CLE_SANS_DATE, devalider, enregistrer, estCleAtelier, supprimerPost, type PostSansDate } from "../api";
import { nomReseau } from "./CarteBoard";

/** Une heure de départ raisonnable ; elle se change ensuite dans le post. */
const HEURE = "09:00";

export function SansDate({ filtre, onPose, ouvertDabord = false }: { filtre: number | "tout"; onPose: (lundi: string) => void; ouvertDabord?: boolean }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data } = useQuery<{ posts: PostSansDate[]; plus: boolean }>({ queryKey: CLE_SANS_DATE });
  const [ouvert, setOuvert] = useState(ouvertDabord);
  // Arrivée par la recherche (?sansDate=1) : ouvert, et à l'écran.
  const bac = useRef<HTMLElement>(null);
  const charge = data != null;
  useEffect(() => { if (ouvertDabord && charge) { setOuvert(true); bac.current?.scrollIntoView({ block: "center" }); } }, [ouvertDabord, charge]);
  const [jours, setJours] = useState<Record<number, string>>({});
  const [occupe, setOccupe] = useState<number | null>(null);
  const posts = (data?.posts ?? []).filter((p) => filtre === "tout" || p.projectId === filtre);
  if (posts.length === 0) return null;

  const agir = async (id: number, action: () => Promise<void>) => {
    setOccupe(id);
    try { await action(); }
    catch { toast({ title: t("atelierV2.sansDate.erreur"), variant: "destructive" }); }
    finally {
      setOccupe(null);
      void qc.invalidateQueries({ predicate: (q) => estCleAtelier(q.queryKey) });
      void qc.invalidateQueries({ queryKey: ["/api/content"] });
    }
  };
  const poser = (p: PostSansDate, jour: string) => agir(p.id, async () => {
    const quand = new Date(`${jour}T${HEURE}`);
    const dater = () => enregistrer(p.id, { scheduledFor: quand.toISOString() });
    // Déjà validé : changer sa date le rend à relire, comme partout dans l'atelier.
    await dater().catch(async (e) => {
      if ((e as Error)?.message !== "post_valide") throw e;
      await devalider(p.id);
      await dater();
    });
    toast({ title: t("atelierV2.sansDate.pose", { jour: jourAffiche(quand, i18n.language, { weekday: "long", day: "numeric", month: "long" }) }) });
    onPose(lundiDe(jour));
  });
  const retirer = (p: PostSansDate) => agir(p.id, async () => {
    await supprimerPost(p.id);
    toast({ title: t("atelierV2.sansDate.corbeille") });
  });

  return (
    <section ref={bac} aria-labelledby="titre-sans-date" className="rounded-2xl border border-border bg-card p-3 sm:p-4">
      <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}
        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
        <span id="titre-sans-date" className="text-[14px] font-medium text-foreground">{t("atelierV2.sansDate.titre", { count: posts.length })}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", ouvert && "rotate-180")} aria-hidden="true" />
      </button>
      {ouvert && (
        <>
          <p className="text-[12px] text-muted-foreground">{t("atelierV2.sansDate.aide")}</p>
          <ul className="mt-2 divide-y divide-border">
            {posts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                <div className="min-w-0 flex-1 basis-[220px]">
                  <p className="line-clamp-2 text-[14px] leading-snug text-foreground">{p.titre}</p>
                  <p className="text-[12px] text-muted-foreground">{[nomReseau(p.platform), p.projet].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Input type="date" min={formatLocalDate(new Date())} value={jours[p.id] ?? ""} aria-label={t("atelierV2.sansDate.jourDe", { titre: p.titre })}
                    onChange={(e) => setJours((j) => ({ ...j, [p.id]: e.target.value }))} className="h-11 w-[150px] text-[13px]" />
                  <Button size="sm" disabled={!jours[p.id] || occupe != null} onClick={() => poser(p, jours[p.id])} className="min-h-[44px]">{t("atelierV2.sansDate.poser")}</Button>
                  <Button size="icon" variant="ghost" disabled={occupe != null} onClick={() => retirer(p)} aria-label={t("atelierV2.sansDate.retirer", { titre: p.titre })} className="h-11 w-11 text-muted-foreground">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {data?.plus && <p className="pt-2 text-[12px] text-muted-foreground">{t("atelierV2.sansDate.plus")}</p>}
        </>
      )}
    </section>
  );
}
