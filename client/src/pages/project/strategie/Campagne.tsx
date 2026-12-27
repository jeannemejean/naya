// Une façon par messages a besoin d'une campagne. Naya la prépare après la pose ; la page le dit, et la
// propose à nouveau si rien n'est venu. Rien ne se crée ni ne part sans l'accord de la personne.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { BOUTON, CARTE, GRIS } from "@/components/strategies/formes";
import { toast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { codeErreur } from "@/pages/aujourdhui/fil-logique";
import { CLE_PROPOSITIONS_FIL, usePropositionsFil } from "@/pages/aujourdhui/PropositionEtapes";

/** Quand la pose a demandé une campagne (Poser.tsx). */
export const cleCampagne = (projectId: number) => ["campagne-en-preparation", projectId];
const PATIENCE = 150_000, RELECTURE = 5000;

export function CampagneAPreparer({ projectId, goalId }: { projectId: number; goalId: number }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { actif, propositions } = usePropositionsFil();
  const [, battre] = useState(0);
  // Lu dans le cache, jamais demandé au serveur : la carte change dès que l'essai échoue.
  const { data: demandee = 0 } = useQuery<number>({ queryKey: cleCampagne(projectId), queryFn: () => 0, enabled: false });
  const deja = (e: unknown) => codeErreur(e) === "deja_en_attente";
  const preparer = useMutation({
    // Quitter l'onglet et revenir ne propose pas de la préparer une deuxième fois.
    onMutate: () => { qc.setQueryData(cleCampagne(projectId), Date.now()); },
    mutationFn: () => apiRequest("POST", `/api/fil/objectifs/${goalId}/proposer-couche`, {}),
    onSettled: () => qc.invalidateQueries({ queryKey: CLE_PROPOSITIONS_FIL }),
    onError: (e) => {
      if (deja(e)) return;
      qc.setQueryData(cleCampagne(projectId), 0);
      toast({ title: t(codeErreur(e) === "couche_vide" ? "strategies.campagne.aucune" : "strategies.campagne.echec"), variant: "destructive" });
    },
  });
  const proposee = propositions.some((p) => p.outil === "proposer_couche" && p.objectif?.projetId === projectId);
  const attendue = !proposee && Date.now() - demandee < PATIENCE;
  useEffect(() => {
    if (!attendue) return;
    const h = setInterval(() => { void qc.invalidateQueries({ queryKey: CLE_PROPOSITIONS_FIL }); battre((n) => n + 1); }, RELECTURE);
    return () => clearInterval(h);
  }, [attendue, qc]);

  if (!actif || proposee) return null;
  const prepare = attendue || preparer.isPending;
  return (
    <section aria-label={t("strategies.campagne.titre")} className={`${CARTE} flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6`}>
      <div className="min-w-0 max-w-[62ch]" aria-live="polite">
        <p className="font-semibold">{t(prepare ? "strategies.campagne.prepare" : "strategies.campagne.manque")}</p>
        <p className={`mt-1 ${GRIS}`}>{t(prepare ? "strategies.campagne.prepareSuite" : "strategies.campagne.manqueSuite")}</p>
      </div>
      {!prepare && <button type="button" className={BOUTON} onClick={() => preparer.mutate()}>{t("strategies.campagne.preparer")}</button>}
    </section>
  );
}
