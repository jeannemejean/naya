// Accueil v2 : une ligne « Répondre à Naya » ou un geste du matin ouvre ici la carte existante.
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { LigneNaya } from "@shared/accueil";
import { CLE_ACCUEIL } from "@/lib/accueil";
import { PropositionsFil } from "../PropositionEtapes";
import { BlocMatinFil, ReconciliationFil } from "../BlocMatinFil";
import { QuestionProfilJournee } from "@/components/ProfilJournee";
import CeQueNayaARetenu from "@/components/regles/CeQueNayaARetenu";

const REGLES = ["retenir_regle", "reprendre_regles"];

export function PanneauLigne({ ligne, onFermer }: { ligne: LigneNaya | null; onFermer: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const fermer = () => { qc.invalidateQueries({ queryKey: CLE_ACCUEIL }); onFermer(); };
  const a = ligne?.action;
  return (
    <Sheet open={!!ligne} onOpenChange={(o) => { if (!o) fermer(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader><SheetTitle className="font-intertitre text-[22px]">{ligne?.titre ?? t("accueilV2.naya")}</SheetTitle></SheetHeader>
        <div className="mt-4 space-y-4">
          {a?.kind === "proposition" && a.outil === "alleger_journee" && <BlocMatinFil seulement={["allegement"]} />}
          {/* Une règle proposée s'ouvre sur SA marque : l'encadré ne montre que les propositions de la marque choisie. */}
          {a?.kind === "proposition" && REGLES.includes(a.outil) && <CeQueNayaARetenu projetParDefaut={a.outil === "retenir_regle" ? a.projetId ?? "tous" : null} />}
          {a?.kind === "proposition" && a.outil !== "alleger_journee" && !REGLES.includes(a.outil) && <PropositionsFil seulementId={a.id} />}
          {a?.kind === "profil" && <QuestionProfilJournee />}
          {a?.kind === "cloture" && <BlocMatinFil seulement={["cloture"]} />}
          {a?.kind === "reconciliation" && <ReconciliationFil />}
          <p className="text-[13px] text-muted-foreground">{t("accueilV2.panneauAide")}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
