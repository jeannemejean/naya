// « Ajouter des prospects » : Naya en cherche, ou on ajoute quelqu'un soi-même. Les deux arrivent au même endroit.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BOUTON, BOUTON_FORT } from "@/components/strategies/formes";
import AddLeadForm from "../dialogs/AddLeadForm";
import LeadFinderDialog from "../dialogs/LeadFinderDialog";

export default function AjouterProspects({ campagne, campagnes, onFermer }: { campagne: any; campagnes: any[]; onFermer: () => void }) {
  const { t } = useTranslation();
  const [quoi, setQuoi] = useState<"choix" | "trouver" | "quelquun">("choix");
  if (quoi === "trouver") return <LeadFinderDialog campaign={campagne} onClose={onFermer} />;
  return (
    <Dialog open onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="gap-5 p-6 sm:p-7">
        <DialogHeader>
          <DialogTitle className="pr-6 text-[22px] leading-snug">{t(quoi === "choix" ? "prospectionFil.ajouter.titre" : "prospectionFil.ajouter.quelquun")}</DialogTitle>
          <DialogDescription className="text-[16px]">{t("prospectionFil.ajouter.aide")}</DialogDescription>
        </DialogHeader>
        {quoi === "quelquun" ? <AddLeadForm campaigns={campagnes} defaultCampaignId={campagne.id} onClose={onFermer} /> : (
          <div className="flex flex-wrap gap-2.5">
            <button type="button" className={BOUTON_FORT} onClick={() => setQuoi("trouver")}>{t("prospectionFil.ajouter.trouver")}</button>
            <button type="button" className={BOUTON} onClick={() => setQuoi("quelquun")}>{t("prospectionFil.ajouter.quelquun")}</button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
