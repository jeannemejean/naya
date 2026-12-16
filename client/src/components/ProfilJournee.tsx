// Profil de journée (spec 2026-12-02 §4, lot d) : à quel moment chaque nature de travail.
// Utilisé dans Réglages et dans la question unique de l'accueil.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { NATURES, MOMENTS, type ProfilJournee as Profil } from "@shared/profil-journee";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { changerMoment, doitDemanderProfil } from "./profil-journee-logique";

export function ProfilJournee({ profil, onChange }: { profil: Profil; onChange: (p: Profil) => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      {NATURES.map((n) => {
        const actuel = profil[n] ?? "indifferent";
        return (
          <div key={n} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[15px] font-medium text-foreground">{t(`profilJournee.natures.${n}`)}</span>
            <div role="group" aria-label={t(`profilJournee.natures.${n}`)} className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1 sm:w-[340px]">
              {MOMENTS.map((m) => (
                <button
                  key={m}
                  type="button"
                  data-moment={m}
                  aria-pressed={actuel === m}
                  onClick={() => onChange(changerMoment(profil, n, m))}
                  className={cn(
                    "min-h-[40px] rounded-full px-2 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    actuel === m ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t(`profilJournee.moments.${m}`)}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

type Prefs = { placementActif?: boolean; profilJournee?: Profil | null };

/** Enregistre le profil dans les préférences. */
function useEnregistrerProfil() {
  const qc = useQueryClient();
  return useMutation({
    meta: { erreurGeree: true }, // écrite sous la question
    mutationFn: (profilJournee: Profil) => apiRequest("PATCH", "/api/preferences", { profilJournee }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/preferences"] }),
  });
}

/** La question unique de l'accueil : « Quand travailles-tu le mieux ? ». */
export function QuestionProfilJournee() {
  const { t } = useTranslation();
  const { data } = useQuery<Prefs>({ queryKey: ["/api/preferences"], retry: false, throwOnError: false });
  const [profil, setProfil] = useState<Profil>({});
  const enregistrer = useEnregistrerProfil();
  if (!doitDemanderProfil(data)) return null;
  return (
    <section aria-labelledby="profil-journee-titre" className="mb-6 rounded-carte bg-card p-5 shadow-cocon sm:p-6">
      <h2 id="profil-journee-titre" className="text-[22px] font-semibold leading-tight text-foreground">{t("profilJournee.question")}</h2>
      <p className="mb-4 mt-1 text-[16px] leading-[1.5] text-muted-foreground">{t("profilJournee.aide")}</p>
      <ProfilJournee profil={profil} onChange={setProfil} />
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={enregistrer.isPending}
          onClick={() => enregistrer.mutate(profil)}
          className="min-h-[44px] rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {t("profilJournee.enregistrer")}
        </button>
        <button
          type="button"
          disabled={enregistrer.isPending}
          onClick={() => enregistrer.mutate({})}
          className="min-h-[44px] rounded-full px-5 text-[14px] font-semibold text-muted-foreground hover:text-foreground"
        >
          {t("profilJournee.plusTard")}
        </button>
      </div>
      {enregistrer.isError && <p role="alert" className="mt-2 text-[14px] text-destructive">{t("profilJournee.erreur")}</p>}
    </section>
  );
}

/** La carte des Réglages : le profil, modifiable à tout moment. */
export function ReglageProfilJournee() {
  const { t } = useTranslation();
  const { data } = useQuery<Prefs>({ queryKey: ["/api/preferences"], retry: false, throwOnError: false });
  const enregistrer = useEnregistrerProfil();
  const [brouillon, setBrouillon] = useState<Profil | null>(null);
  const profil = brouillon ?? data?.profilJournee ?? {};
  return (
    <div>
      <h3 className="text-[17px] font-semibold text-foreground">{t("profilJournee.titre")}</h3>
      <p className="mb-4 mt-1 text-[14px] text-muted-foreground">{t("profilJournee.aide")}</p>
      <ProfilJournee profil={profil} onChange={setBrouillon} />
      <button
        type="button"
        disabled={!brouillon || enregistrer.isPending}
        onClick={() => brouillon && enregistrer.mutate(brouillon, { onSuccess: () => setBrouillon(null) })}
        className="mt-4 min-h-[44px] rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {t("profilJournee.enregistrer")}
      </button>
      {enregistrer.isError && <p role="alert" className="mt-2 text-[14px] text-destructive">{t("profilJournee.erreur")}</p>}
    </div>
  );
}
