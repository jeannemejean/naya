// Une tâche vient d'être cochée : Naya demande ce qu'elle a donné. La tâche est DÉJÀ faite ; cette
// petite carte ne bloque rien, se passe d'un clic, et ne prend pas la main sur ce qu'elle tape ailleurs.
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { ajouterDemande, envoyerResultat, surDemande, type DemandeResultat } from "@/lib/equipe";
import { ChampReponse } from "./ChampReponse";

export default function CarteResultat() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [file, setFile] = useState<DemandeResultat[]>([]);
  useEffect(() => surDemande((d) => setFile((f) => ajouterDemande(f, d))), []);
  const retirer = (id: number) => setFile((f) => f.filter((x) => x.tacheId !== id));
  const envoi = useMutation({
    mutationFn: ({ id, texte }: { id: number; texte: string }) => envoyerResultat(qc, id, texte),
    onSuccess: (_r, { id }) => { retirer(id); toast({ title: t("equipe.range"), description: t("equipe.rangeAide") }); },
    // La carte reste, son texte aussi : rien à retaper.
    onError: () => toast({ title: t("common.error"), description: t("accueilV2.erreur"), variant: "destructive" }),
  });
  const d = file[0];
  if (!d) return null;
  return (
    // Au-dessus des messages « C'est noté » et du bouton de Naya, qui occupent le coin du bas.
    <section role="region" aria-label={t("equipe.carte")} key={d.tacheId}
      className="fixed inset-x-4 bottom-[152px] z-40 rounded-2xl border border-border bg-card p-4 shadow-[0_12px_40px_rgb(var(--ton-encre-rgb)/0.18)] animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none md:inset-x-auto md:bottom-[108px] md:right-6 md:w-[380px]">
      <div className="mb-1 flex items-start justify-between gap-3">
        <p className="truncate text-[12px] text-muted-foreground">{t("equipe.fait", { titre: d.titre })}</p>
        <button type="button" onClick={() => retirer(d.tacheId)} aria-label={t("equipe.passer")} className="-m-2 p-2 text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p className="mb-3 font-intertitre text-[17px] leading-snug text-foreground">{d.question}</p>
      <ChampReponse question={d.question} enCours={envoi.isPending} onEnvoyer={(texte) => envoi.mutate({ id: d.tacheId, texte })}
        secondaire={{ libelle: t("equipe.passer"), onClick: () => retirer(d.tacheId) }} />
    </section>
  );
}
