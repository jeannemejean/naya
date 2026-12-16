// Après la revue : ce qui vient d'être fait, et la campagne où lancer l'envoi. Rien ne part d'ici.
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { phrasesDuBilan, type BilanRevue } from "./revue-logique";

export default function SuiteRevue({ bilan }: { bilan: BilanRevue }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3 rounded-xl bg-muted p-4">
      <p role="status" className="text-[15px] text-foreground">{phrasesDuBilan(bilan, t).join(" ")}</p>
      {bilan.campagnes.map((c) => (
        <Button key={c.id} asChild className="h-auto min-h-[44px] w-full whitespace-normal py-2 text-left sm:w-auto sm:mr-2">
          <Link href={`/outreach/campaigns/${c.id}`}>
            {t("engagement.ouvrirCampagne", { nom: c.nom })}<ArrowRight className="ml-1.5 h-4 w-4 shrink-0" aria-hidden />
          </Link>
        </Button>
      ))}
    </div>
  );
}
