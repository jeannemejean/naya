// Le cadre des écrans de prospection : le même sur l'accueil et dans une campagne, aquarelle comprise.
import type { ReactNode } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import Sidebar from "@/components/sidebar";
import OngletsEspace from "@/components/navigation/OngletsEspace";
import { PaysageSaison } from "@/components/cocon/PaysageSaison";
import { useAquarelle } from "@/lib/aquarelle";
import { cn } from "@/lib/utils";
import { useReponsesCompte } from "../useReponses";

export default function PageProspection({ onSearchClick, children }: { onSearchClick?: () => void; children: ReactNode }) {
  const aquarelle = useAquarelle();
  return (
    <div className="relative flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      {aquarelle ? (
        <div className="page-aquarelle">
          <PaysageSaison variante="discret" />
          <div className="relative">
            <OngletsEspace />
            <main className="px-6 pb-16 pt-4 text-[16px] leading-normal">{children}</main>
          </div>
        </div>
      ) : (
        <div className="min-w-0 flex-1 overflow-y-auto">
          <OngletsEspace />
          <main className="px-4 pb-16 pt-3 text-[16px] leading-normal sm:px-10">{children}</main>
        </div>
      )}
    </div>
  );
}

/** Campagnes / Réponses : deux pages du même accueil. */
export function OngletsProspection({ actif }: { actif: "campaigns" | "reponses" }) {
  const { t } = useTranslation();
  const { data: compte } = useReponsesCompte();
  const aTraiter = compte?.aTraiter ?? 0;
  return (
    <nav aria-label={t("outreach.title")}>
      <ul className="flex flex-wrap gap-x-6">
        {(["campaigns", "reponses"] as const).map((o) => (
          <li key={o}>
            <Link href={o === "campaigns" ? "/outreach" : "/outreach?onglet=reponses"} aria-current={actif === o ? "page" : undefined}
              className={cn("inline-flex min-h-[44px] items-center gap-2 border-b-2 text-[16px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                actif === o ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {t(o === "campaigns" ? "prospectionFil.accueil.campagnes" : "outreach.reponses.onglet")}
              {o === "reponses" && aTraiter > 0 && (
                <span data-testid="pastille-reponses" className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-2 text-[13px] font-semibold text-primary-foreground">{aTraiter}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
