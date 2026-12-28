// La page d'un salon : lire, agir, et garder ses notes même sans réseau (les halls captent mal).
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ResumeSalon, VueSalon } from "@shared/salons";
import { lundiDe } from "@shared/atelier";
import { salonDuJour, type JourDispo } from "@shared/vacances";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

export const CLE_SALONS = ["/api/salons"];
export const cleSalon = (id: number) => [`/api/salons/${id}`];
const REFUS = ["dates", "pas_prete", "occupe", "introuvable"];

/** Les salons à venir ou en cours. Illisible ou éteint : aucun, l'écran reste comme d'habitude. */
export function useSalons(): ResumeSalon[] {
  const { data } = useQuery<{ salons: ResumeSalon[] } | null>({ queryKey: CLE_SALONS, staleTime: 60_000, throwOnError: false });
  return data?.salons ?? [];
}
/** Le salon qui prend cette journée du Planning, s'il y en a un. */
export function salonDe(jour: JourDispo | null | undefined, salons: ResumeSalon[]): { id: number; nom: string } | null {
  const id = jour ? salonDuJour(jour) : null, s = id === null ? undefined : salons.find((x) => x.id === id);
  return s ? { id: s.id, nom: s.nom } : null;
}
export const useSalon = (id: number) => useQuery<VueSalon | null>({
  queryKey: cleSalon(id), staleTime: 0, throwOnError: false,
  // Naya écrit : on relit jusqu'à ce que ce soit fini.
  refetchInterval: (q) => (q.state.data?.enTrain ? 4_000 : false),
});

export const lienSalon = (id: number) => `/salons/${id}`;
export const lienPost = (p: { id: number; jour: string | null }) => `/atelier?${p.jour ? `semaine=${lundiDe(p.jour)}&` : ""}post=${p.id}`;
export const lienMarques = (campagneId: number, ids: number[]) => `/outreach/campaigns/${campagneId}?onglet=prospects&ids=${ids.join(",")}`;
/** Les marques d'une liste, campagne par campagne : la page d'une campagne ne montre que les siennes. */
export function parCampagne(l: { leadId: number; campagneId: number }[]): { campagneId: number; ids: number[] }[] {
  const m = new Map<number, number[]>();
  for (const x of l) m.set(x.campagneId, [...(m.get(x.campagneId) ?? []), x.leadId]);
  return Array.from(m, ([campagneId, ids]) => ({ campagneId, ids }));
}

type Reponse = { ok: true; salon: VueSalon | null; messages?: number; alertes?: string[]; id?: number };
type Demande = {
  methode?: "POST" | "PATCH"; chemin: string; corps?: unknown;
  /** Affiché tout de suite, remis en place si l'enregistrement échoue. */
  avant?: (v: VueSalon) => VueSalon;
  /** Tout l'agenda a bougé : le Planning, l'accueil et l'atelier se relisent. */
  partout?: boolean; muet?: boolean;
};
export function useGeste(id: number) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const cle = cleSalon(id), nom = ["salon", id];
  return useMutation<Reponse, Error, Demande, { ancien?: VueSalon | null }>({
    mutationKey: nom,
    mutationFn: async ({ methode = "POST", chemin, corps }) => (await apiRequest(methode, `/api/salons/${id}${chemin}`, corps ?? {})).json(),
    onMutate: async ({ avant }) => {
      if (!avant) return {};
      await qc.cancelQueries({ queryKey: cle });
      const ancien = qc.getQueryData<VueSalon | null>(cle);
      if (ancien) qc.setQueryData(cle, avant(ancien));
      return { ancien };
    },
    onSuccess: (r, d) => {
      // Un autre geste est en route : sa réponse, plus récente, fera foi.
      if (qc.isMutating({ mutationKey: nom }) <= 1 && r.salon) qc.setQueryData(cle, r.salon);
      if (d.partout) qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== cle[0] });
    },
    onError: (e, d, ctx) => {
      if (ctx?.ancien) qc.setQueryData(cle, ctx.ancien);
      if (d.muet) return;
      const raison = REFUS.find((r) => e.message.includes(`"${r}"`));
      toast({ title: t(`salons.refus.${raison ?? "echec"}`), variant: "destructive" });
    },
  });
}

const lire = (cle: string) => { try { return localStorage.getItem(cle); } catch { return null; } };
const garder = (cle: string, v: string | null) => { try { v === null ? localStorage.removeItem(cle) : localStorage.setItem(cle, v); } catch { /* stockage bloqué */ } };

export type EtatNote = "vide" | "enregistre" | "en_cours" | "hors_ligne" | "refuse";
/** Un texte qui s'enregistre seul. Pas de réseau : il reste sur le téléphone et repart dès que possible. */
export function useNote(cle: string, valeur: string, enregistrer: ((texte: string) => Promise<unknown>) | null) {
  const memoire = `naya_salon_${cle}`;
  const [texte, setTexte] = useState(() => lire(memoire) ?? valeur);
  const [etat, setEtat] = useState<EtatNote>("vide");
  const sale = useRef(lire(memoire) !== null);
  const [essai, setEssai] = useState(0);
  const envoi = useRef(enregistrer), dernier = useRef(texte);
  envoi.current = enregistrer;
  dernier.current = texte;
  // Écrit ailleurs (dictée sur le téléphone, puis lecture sur l'ordinateur) : on le suit, sauf si elle écrit ici.
  useEffect(() => { if (!sale.current) setTexte(valeur); }, [valeur]);
  const pret = enregistrer !== null;
  useEffect(() => {
    if (!sale.current || !pret) return;
    const m = setTimeout(async () => {
      // Sans réseau, le geste resterait en suspens et l'écran dirait « J'enregistre… » sans fin.
      if (navigator.onLine === false) { setEtat("hors_ligne"); return; }
      setEtat("en_cours");
      try {
        await envoi.current!(texte);
        if (dernier.current === texte) { sale.current = false; garder(memoire, null); }
        setEtat("enregistre");
      } catch (e: any) { setEtat(/^4\d\d/.test(String(e?.message)) ? "refuse" : "hors_ligne"); }
    }, essai ? 0 : 800);
    return () => clearTimeout(m);
  }, [texte, pret, essai]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (etat !== "hors_ligne") return;
    const encore = () => setEssai((n) => n + 1);
    const m = setTimeout(encore, 10_000);
    window.addEventListener("online", encore);
    return () => { clearTimeout(m); window.removeEventListener("online", encore); };
  }, [etat]);
  // Écran éteint ou page quittée juste après avoir écrit : on n'attend pas.
  useEffect(() => {
    const cache = () => { if (document.visibilityState === "hidden" && sale.current) setEssai((n) => n + 1); };
    document.addEventListener("visibilitychange", cache);
    return () => {
      document.removeEventListener("visibilitychange", cache);
      if (sale.current && envoi.current) void envoi.current(dernier.current).then(() => garder(memoire, null), () => {});
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ecrire = (v: string) => { sale.current = true; garder(memoire, v); setEssai(0); setTexte(v); };
  return { texte, ecrire, etat };
}

/** Une photo : envoyée au stockage, puis rangée dans ses médias. */
export async function envoyerPhoto(fichier: File): Promise<{ id: number; url: string }> {
  const { uploadUrl, publicUrl } = await (await apiRequest("POST", "/api/media/upload-url", { filename: fichier.name || "photo.jpg", contentType: fichier.type })).json();
  const mis = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": fichier.type }, body: fichier });
  if (!mis.ok) throw new Error("upload_failed");
  const m = await (await apiRequest("POST", "/api/media-library", { filename: fichier.name || "photo.jpg", originalName: fichier.name || "photo.jpg", mimeType: fichier.type, size: fichier.size, url: publicUrl })).json();
  return { id: m.id, url: publicUrl };
}
