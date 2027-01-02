// Accueil v2 : une ligne « Répondre à Naya » ou un geste du matin ouvre ici la carte existante.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { LigneNaya } from "@shared/accueil";
import { CLE_ACCUEIL } from "@/lib/accueil";
import { PropositionsFil } from "../PropositionEtapes";
import { BlocMatinFil } from "../BlocMatinFil";
import { QuestionProfilJournee } from "@/components/ProfilJournee";
import CeQueNayaARetenu from "@/components/regles/CeQueNayaARetenu";
import { QuestionProjet } from "./QuestionProjet";
import CarteRetenir from "@/components/regles/CarteRetenir";

const REGLES = ["retenir_regle", "reprendre_regles"];

export function PanneauLigne({ ligne, onFermer }: { ligne: LigneNaya | null; onFermer: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [titre, setTitre] = useState<string | null>(null);
  const fermer = () => { qc.invalidateQueries({ queryKey: CLE_ACCUEIL }); onFermer(); };
  const a = ligne?.action;
  return (
    <Sheet open={!!ligne} onOpenChange={(o) => { if (!o) fermer(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader><SheetTitle className="font-intertitre text-[22px]">{titre ?? ligne?.titre ?? t("accueilV2.naya")}</SheetTitle></SheetHeader>
        <div className="mt-4 space-y-4">
          {a?.kind === "proposition" && a.outil === "alleger_journee" && <BlocMatinFil seulement={["allegement"]} />}
          {/* Une règle proposée : SA carte d'abord (l'encadré ne montre que les règles de contenu de la
              marque choisie ; une règle de réponse aux commentaires n'y apparaît jamais), puis l'encadré
              de sa marque, sans la répéter. */}
          {a?.kind === "proposition" && a.outil === "retenir_regle" && (
            <CarteRetenir proposition={{ id: a.id, changements: a.changements ?? [] }} onFini={fermer} />
          )}
          {a?.kind === "proposition" && REGLES.includes(a.outil) && a.portee !== "communaute" && (
            <CeQueNayaARetenu projetParDefaut={a.outil === "retenir_regle" ? a.projetId ?? "tous" : null} masquer={a.id} />
          )}
          {a?.kind === "proposition" && a.outil !== "alleger_journee" && !REGLES.includes(a.outil) && <PropositionsFil seulementId={a.id} onFini={fermer} />}
          {a?.kind === "repondre" && <QuestionProjet key={ligne!.cle} question={a.question} onFini={fermer} onTitre={setTitre} />}
          {a?.kind === "profil" && <QuestionProfilJournee />}
          {a?.kind === "cloture" && <BlocMatinFil seulement={["cloture"]} />}
          <p className="text-[13px] text-muted-foreground">{t("accueilV2.panneauAide")}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
