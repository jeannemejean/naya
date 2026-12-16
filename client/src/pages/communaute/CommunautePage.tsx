// Communauté (chantier 4, spec 2026-12-06-communaute) : ce qui t'attend (« À toi »), ce que Naya a
// répondu ou masqué (journal), tout le reste, et les réglages de chaque compte Instagram.
// ?onglet= choisit l'onglet, ?compte= filtre un compte, ?message= met une carte en avant.
import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import type { PropositionVue } from "@shared/agent";
import Sidebar from "@/components/sidebar";
import OngletsEspace from "@/components/navigation/OngletsEspace";
import CarteRetenir from "@/components/regles/CarteRetenir";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { arobase, useCommunaute, useRafraichirCommunaute, type OngletCommunaute } from "@/lib/communaute";
import CarteMessage from "./CarteMessage";
import Reglages from "./Reglages";

const ONGLETS: OngletCommunaute[] = ["a_toi", "journal", "tout"];

export default function CommunautePage({ onSearchClick }: { onSearchClick?: () => void }) {
  const { t } = useTranslation();
  const [location, navigate] = useLocation();
  const recherche = new URLSearchParams(useSearch());
  const ongletUrl = recherche.get("onglet") as OngletCommunaute | null;
  const onglet: OngletCommunaute = ongletUrl && ONGLETS.includes(ongletUrl) ? ongletUrl : "a_toi";
  const compteUrl = recherche.get("compte");
  const compte = compteUrl && /^\d+$/.test(compteUrl) ? Number(compteUrl) : null;
  const messageUrl = recherche.get("message");
  const enAvant = messageUrl && /^\d+$/.test(messageUrl) ? Number(messageUrl) : null;
  const { data, isLoading, isLoadingError: isError } = useCommunaute(onglet, compte);
  const rafraichir = useRafraichirCommunaute();
  const [regle, setRegle] = useState<PropositionVue | null>(null);
  const [reglagesOuverts, setReglagesOuverts] = useState(false);

  const aller = (o: OngletCommunaute, c: number | null) => {
    const p = new URLSearchParams();
    if (o !== "a_toi") p.set("onglet", o);
    if (c != null) p.set("compte", String(c));
    const q = p.toString();
    navigate(q ? `${location}?${q}` : location);
  };

  useEffect(() => {
    if (isLoading || enAvant == null) return;
    document.getElementById(`message-${enAvant}`)?.scrollIntoView({ block: "center" });
  }, [isLoading, enAvant]);

  const comptes = data?.comptes ?? [];
  const nomCompte = new Map(comptes.map((c) => [c.id, c.nom]));
  const messages = data?.messages ?? [];
  const comptesVus = comptes.filter((c) => compte == null || c.id === compte);
  // Un compte à qui il manque l'accès Instagram ou un projet montre ses réglages d'office.
  const reglagesVus = reglagesOuverts ? comptesVus : comptesVus.filter((c) => !c.permissions.commentaires || c.projectId == null);

  return (
    <div className="flex h-screen bg-background">
      <Sidebar onSearchClick={onSearchClick} />
      <div className="flex flex-1 flex-col overflow-hidden">
        <OngletsEspace />
        <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto max-w-[860px] space-y-4">
            <header className="space-y-1">
              <h1 className="font-accueil text-[28px] leading-tight text-foreground">{t("communaute.titre")}</h1>
              <p className="text-[14px] text-muted-foreground">{t("communaute.sousTitre")}</p>
            </header>

            {comptes.length > 1 && (
              <nav aria-label={t("communaute.comptes")} className="flex flex-wrap gap-2">
                {[{ id: null as number | null, nom: t("communaute.tous") }, ...comptes.map((c) => ({ id: c.id as number | null, nom: arobase(c.nom) }))].map((c) => (
                  <button
                    key={String(c.id)} type="button" aria-pressed={compte === c.id} onClick={() => aller(onglet, c.id)}
                    className={cn("min-h-[44px] rounded-full border px-4 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert,var(--primary))]",
                      compte === c.id ? "border-[var(--v2-vert,var(--primary))] bg-[var(--v2-vert,var(--primary))] text-white" : "border-border bg-card text-foreground hover:bg-muted")}
                  >
                    {c.nom}
                  </button>
                ))}
              </nav>
            )}

            {comptesVus.length > 0 && (
              <div className="space-y-3">
                <button
                  type="button" aria-expanded={reglagesOuverts} onClick={() => setReglagesOuverts((v) => !v)}
                  className="min-h-[44px] text-[14px] font-medium text-foreground underline underline-offset-2"
                >
                  {reglagesOuverts ? t("communaute.reglages.masquer") : t("communaute.reglages.afficher")}
                </button>
                {reglagesVus.map((c) => <Reglages key={c.id} compte={c} onChange={rafraichir} />)}
              </div>
            )}

            <div role="tablist" aria-label={t("communaute.titre")} className="flex flex-wrap gap-2 border-b border-border">
              {ONGLETS.map((o) => (
                <button
                  key={o} role="tab" type="button" aria-selected={onglet === o} onClick={() => aller(o, compte)}
                  className={cn("-mb-px min-h-[44px] border-b-2 px-3 text-[15px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert,var(--primary))]",
                    onglet === o ? "border-[var(--v2-vert,var(--primary))] text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
                >
                  {t(`communaute.onglets.${o}`)}
                </button>
              ))}
            </div>

            {regle && <CarteRetenir proposition={regle} onFini={() => setRegle(null)} />}

            <section role="tabpanel" aria-label={t(`communaute.onglets.${onglet}`)} className="space-y-3">
              {isError ? <p className="text-[14px] text-destructive">{t("communaute.chargement")}</p>
                : isLoading ? <div className="space-y-3"><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div>
                : messages.length === 0 ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-[14px] text-muted-foreground">{t(`communaute.vide.${onglet}`)}</p>
                : messages.map((m) => (
                  <CarteMessage
                    key={m.id} message={m} compte={arobase(nomCompte.get(m.socialAccountId) ?? "")} onglet={onglet} enAvant={m.id === enAvant}
                    onChange={rafraichir} onRegle={setRegle}
                  />
                ))}
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
