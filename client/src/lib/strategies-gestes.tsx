// Les gestes sur une stratégie : l'appel, la relecture, et la raison d'un refus en une phrase.
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/hooks/use-toast";
import { apiRequest } from "./queryClient";
import { rafraichir } from "./strategies";
import { jourLong } from "./strategies-textes";

/** apiRequest lève « 409: {json} » : le serveur y joint un code, traduit ici. */
export function codeRefus(erreur: unknown): string | null {
  const brut = erreur instanceof Error ? erreur.message : "";
  try { return JSON.parse(brut.slice(brut.indexOf("{"))).code ?? null; } catch { return null; }
}
export function raisonRefus(t: TFunction, erreur: unknown): string {
  const code = codeRefus(erreur), secours = t("common.gesteRate");
  return code ? t(`strategies.refus.${code}`, { defaultValue: secours }) : secours;
}

type Appel = [methode: "POST" | "PATCH", url: string, corps?: unknown];
export function useGeste<V = void, R = unknown>(appel: (v: V) => Appel, fait?: (r: R, v: V) => void) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  return useMutation<R, Error, V>({
    mutationFn: async (v) => { const [m, url, corps] = appel(v); return (await apiRequest(m, url, corps ?? {})).json(); },
    onSuccess: (r, v) => { rafraichir(qc); fait?.(r, v); },
    onError: (e) => { rafraichir(qc); toast({ title: raisonRefus(t, e), variant: "destructive" }); },
  });
}

/** Un message qui reste dix secondes, avec de quoi revenir en arrière. */
export function annoncer(t: TFunction, qc: QueryClient, titre: string, annuler?: () => Promise<unknown>) {
  const revenir = async () => {
    try { await annuler!(); toast({ title: t("strategies.gestes.annule") }); }
    catch (e) { toast({ title: raisonRefus(t, e), variant: "destructive" }); }
    finally { rafraichir(qc); }
  };
  toast({
    description: <span className="font-sans text-[15px] font-normal leading-snug text-foreground">{titre}</span>, duration: 10_000,
    ...(annuler ? { action: <ToastAction altText={t("strategies.gestes.annuler")} className="h-11 px-2 font-sans text-[15px] text-primary" onClick={() => void revenir()}>{t("strategies.gestes.annuler")}</ToastAction> } : {}),
  });
}
const annulerReprise = (id: number) => () => apiRequest("POST", `/api/reprises/${id}/annuler`, {});

/** « Replacer » : depuis le tableau comme depuis la page du projet. */
export function useReplacer(aujourdhui: string) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  return useGeste<number, { replacees: number; debordent: number; jusquau: string; reprise: number }>(
    (id) => ["POST", `/api/strategies/${id}/replacer`],
    (r) => annoncer(t, qc, t("strategies.suivre.replacees", { count: r.replacees + r.debordent, jour: jourLong(i18n.language, aujourdhui, r.jusquau, true) }), annulerReprise(r.reprise)));
}
export function useSuite(id: number) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  return useGeste<number, { suivante: string | null; reprise: number }>(
    (etape) => ["POST", `/api/strategies/${id}/suite`, { etape }],
    (r) => annoncer(t, qc, r.suivante ? t("strategies.suivre.suiteFaite", { titre: r.suivante }) : t("strategies.suivre.toutFait"), annulerReprise(r.reprise)));
}
