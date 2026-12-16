// Dans une tâche ouverte : ce que les tâches d'avant ont déjà donné, et la question à laquelle celle-ci
// répond. Rien à afficher : rien du tout.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { resultatAttendu } from "@shared/equipe";
import { useToast } from "@/hooks/use-toast";
import { cleRelais, envoyerResultat, type Relais } from "@/lib/equipe";
import { cleLivrablesTache, type LivrableClient } from "@/lib/livrables-api";
import { ChampReponse } from "./ChampReponse";

export function EquipeDansTache({ tache }: { tache: { id: number; title: string; actionData?: unknown } }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const attendu = resultatAttendu(tache);
  const { data: relais = [] } = useQuery<Relais[]>({
    queryKey: cleRelais(tache.id), throwOnError: false,
    queryFn: async () => {
      const r = await fetch(`/api/tasks/${tache.id}/relais`, { credentials: "include" });
      if (!r.ok) throw new Error(`relais_${r.status}`);
      return r.json();
    },
  });
  // Observe la liste que la section « Ce que tu as produit » charge, sans la redemander.
  const { data: livrables } = useQuery<LivrableClient[]>({ queryKey: cleLivrablesTache(tache.id), enabled: false, throwOnError: false });
  const envoi = useMutation({
    mutationFn: (texte: string) => envoyerResultat(qc, tache.id, texte),
    onSuccess: () => toast({ title: t("equipe.range"), description: t("equipe.rangeAide") }),
    onError: () => toast({ title: t("common.error"), description: t("accueilV2.erreur"), variant: "destructive" }),
  });
  const demander = attendu && !(livrables?.length) && !envoi.isSuccess;
  if (!relais.length && !demander) return null;
  return (
    <div className="space-y-4 px-5 pt-4">
      {relais.length > 0 && (
        <section aria-label={t("equipe.relais")}>
          <p className="mb-1.5 text-[12px] text-muted-foreground">{t("equipe.relais")}</p>
          <ul className="space-y-2">
            {relais.map((r, i) => (
              <li key={i} className="rounded-xl border border-border bg-card px-3 py-2.5">
                <p className="text-[12px] text-muted-foreground">{r.titre}</p>
                <p className="mt-0.5 whitespace-pre-wrap text-[14px] leading-relaxed text-foreground">{r.texte}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {demander && (
        <section aria-label={t("equipe.carte")}>
          <p className="mb-2 font-intertitre text-[16px] leading-snug text-foreground">{attendu.question}</p>
          <ChampReponse question={attendu.question} enCours={envoi.isPending} onEnvoyer={(x) => envoi.mutate(x)} />
        </section>
      )}
    </div>
  );
}
