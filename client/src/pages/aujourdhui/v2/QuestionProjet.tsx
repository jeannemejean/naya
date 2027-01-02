// La question du jour : une seule, sur le projet où la réponse changera le plus de choses.
import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { QuestionNaya } from "@shared/equipe";
import { useToast } from "@/hooks/use-toast";
import { plusTard, repondre } from "@/lib/equipe";
import { ChampReponse } from "@/components/equipe/ChampReponse";
import { ObjectifChange } from "./ObjectifChange";

export function QuestionProjet({ question, onFini, onTitre }: {
  question: QuestionNaya; onFini: () => void; /** Le titre de la fenêtre quand elle parle d'autre chose que de la question. */ onTitre?: (titre: string | null) => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [change, setChange] = useState(false);
  useEffect(() => { onTitre?.(change ? t("equipe.objectif.bouton") : null); return () => onTitre?.(null); }, [change]);
  const onError = () => toast({ title: t("common.error"), description: t("accueilV2.erreur"), variant: "destructive" });
  const envoi = useMutation({
    mutationFn: (texte: string) => repondre(question, texte), onError,
    onSuccess: () => { toast({ title: t("equipe.range"), description: t("equipe.rangeAide") }); onFini(); },
  });
  const report = useMutation({ mutationFn: () => plusTard(question), onSuccess: onFini, onError });
  if (change) return <ObjectifChange question={question} onFini={onFini} onRevenir={() => setChange(false)} />;
  return (
    <div>
      <p className="mb-3 text-[14px] text-muted-foreground">{question.sert}.</p>
      <ChampReponse question={question.question} saisie={question.saisie} autoFocus enCours={envoi.isPending || report.isPending}
        onEnvoyer={(x) => envoi.mutate(x)} secondaire={{ libelle: t("equipe.plusTard"), onClick: () => report.mutate() }} />
      {question.objectifId != null && question.objectif && (
        <button type="button" onClick={() => setChange(true)} disabled={envoi.isPending || report.isPending}
          className="mt-4 min-h-[44px] w-full rounded-full border border-border px-4 text-[14px] text-foreground hover:bg-muted">
          {t("equipe.objectif.bouton")}
        </button>
      )}
    </div>
  );
}
