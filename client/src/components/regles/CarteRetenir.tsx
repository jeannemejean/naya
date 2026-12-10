// « Je retiens ça pour la suite ? » (spec 2026-12-06) : après une note ou un refus, la règle que
// Naya propose de retenir. Oui = la règle devient active ; Juste ce post = rien n'est retenu.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { PropositionVue } from "@shared/agent";
import { annulerProposition, CLE_REGLES, texteProposition, validerProposition } from "@/lib/regles";

export default function CarteRetenir({ proposition, onFini }: { proposition: Pick<PropositionVue, "id" | "changements">; onFini: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // La carte part dès le clic (la validation prend quelques secondes côté serveur) ; elle revient
  // avec un message si la réponse échoue.
  const [partie, setPartie] = useState(false);
  const [erreur, setErreur] = useState(false);
  const { texte, remplace } = texteProposition(proposition);
  const repondre = async (oui: boolean) => {
    setPartie(true);
    setErreur(false);
    try {
      await (oui ? validerProposition(proposition.id) : annulerProposition(proposition.id));
      qc.invalidateQueries({ queryKey: [CLE_REGLES] });
      onFini();
    } catch {
      setPartie(false);
      setErreur(true);
    }
  };
  if (partie) return null;
  return (
    <div role="group" aria-label={t("regles.carte.question")} className="rounded-lg border border-naya-olive-18 bg-naya-olive-06 p-3 text-[14px] text-foreground space-y-2">
      <p className="font-medium">{t("regles.carte.question")}</p>
      <p className="leading-[1.5]">« {texte} »</p>
      {remplace && <p className="text-[13px] text-muted-foreground">{t("regles.carte.remplace", { texte: remplace })}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => repondre(true)}>{t("regles.carte.oui")}</Button>
        <Button size="sm" variant="outline" onClick={() => repondre(false)}>{t("regles.carte.justeCePost")}</Button>
      </div>
      {erreur && <p className="text-[13px] text-destructive">{t("regles.erreur")}</p>}
    </div>
  );
}
