// La question du jour : une seule, sur le projet où la réponse changera le plus de choses.
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { QuestionNaya } from "@shared/equipe";
import { useToast } from "@/hooks/use-toast";
import { plusTard, repondre } from "@/lib/equipe";
import { ChampReponse } from "@/components/equipe/ChampReponse";

export function QuestionProjet({ question, onFini }: { question: QuestionNaya; onFini: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const onError = () => toast({ title: t("common.error"), description: t("accueilV2.erreur"), variant: "destructive" });
  const envoi = useMutation({
    mutationFn: (texte: string) => repondre(question, texte), onError,
    onSuccess: () => { toast({ title: t("equipe.range"), description: t("equipe.rangeAide") }); onFini(); },
  });
  const report = useMutation({ mutationFn: () => plusTard(question), onSuccess: onFini, onError });
  return (
    <div>
      <p className="mb-3 text-[14px] text-muted-foreground">{question.sert}.</p>
      <ChampReponse question={question.question} saisie={question.saisie} autoFocus enCours={envoi.isPending || report.isPending}
        onEnvoyer={(x) => envoi.mutate(x)} secondaire={{ libelle: t("equipe.plusTard"), onClick: () => report.mutate() }} />
    </div>
  );
}
