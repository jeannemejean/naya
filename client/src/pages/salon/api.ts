// La page d'un salon : lire, agir, et garder ses notes même sans réseau (les halls captent mal).
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ResumeSalon, VueRencontre, VueSalon } from "@shared/salons";
import { lundiDe } from "@shared/atelier";
import { salonDuJour, type JourDispo } from "@shared/vacances";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { ajouter, basculer, brouillonLu, cleMarque, cochesLues, demandeDe, fusionner, restantes, type Coche } from "./gardees";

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
  /** Tout l'agenda a bougé : le Planning, l'accueil et l'atelier se relisent. */
  partout?: boolean;
  /** L'écran dit lui-même ce qui se passe, et n'attend pas un réseau qui traîne. */
  muet?: boolean;
};
const PATIENCE_MS = 15_000;
/** Les salons dont deux gestes se sont croisés : à relire quand tout est fini. */
const croises = new Set<number>();
export function useGeste(id: number) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const cle = cleSalon(id), nom = ["salon", id];
  return useMutation<Reponse, Error, Demande>({
    mutationKey: nom,
    // Sans réseau, échouer tout de suite : le texte est gardé, l'écran le dit.
    networkMode: "always",
    mutationFn: async ({ methode = "POST", chemin, corps, muet }) => (await apiRequest(methode, `/api/salons/${id}${chemin}`, corps ?? {}, muet ? { timeoutMs: PATIENCE_MS } : undefined)).json(),
    onMutate: () => {
      if (qc.isMutating({ mutationKey: nom }) > 1) croises.add(id);
      // Une lecture partie avant ce geste reviendrait avec l'ancien état.
      return qc.cancelQueries({ queryKey: cle });
    },
    onSuccess: (r, d) => {
      // Deux gestes en même temps : la dernière réponse arrivée peut être la plus ancienne, on relit.
      if (!croises.has(id) && r.salon) qc.setQueryData(cle, r.salon);
      if (d.partout) qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== cle[0] });
    },
    onError: (e, d) => {
      if (d.muet) return;
      const raison = REFUS.find((r) => e.message.includes(`"${r}"`));
      toast({ title: t(`salons.refus.${raison ?? "echec"}`), variant: "destructive" });
    },
    onSettled: () => {
      if (qc.isMutating({ mutationKey: nom }) > 1 || !croises.delete(id)) return;
      void qc.invalidateQueries({ queryKey: cle });
    },
  });
}
export type Geste = ReturnType<typeof useGeste>;

const lire = (cle: string) => { try { return localStorage.getItem(cle); } catch { return null; } };
const garder = (cle: string, v: string | null) => { try { v === null ? localStorage.removeItem(cle) : localStorage.setItem(cle, v); } catch { /* stockage bloqué */ } };
const cleNote = (cle: string) => `naya_salon_${cle}`;
/** Le serveur a compris et dit non : inutile de renvoyer. Une session à rouvrir (401) se retente. */
const refuse = (e: unknown) => /^4(?!01|08|29)\d\d/.test(String((e as Error | null)?.message));
const REESSAI_MS = 10_000;
/** Tant que ça n'est pas parti : on réessaie toutes les dix secondes, et dès que le réseau revient. */
function useReessai(actif: boolean, essai: number, encore: () => void) {
  useEffect(() => {
    if (!actif) return;
    const m = setTimeout(encore, REESSAI_MS);
    window.addEventListener("online", encore);
    return () => { clearTimeout(m); window.removeEventListener("online", encore); };
  }, [actif, essai]); // eslint-disable-line react-hooks/exhaustive-deps
}

export type EtatNote = "vide" | "enregistre" | "en_cours" | "hors_ligne" | "refuse";
/**
 * Un texte qui s'enregistre seul. Pas de réseau : il reste sur le téléphone et repart dès que possible.
 * `enregistrer` reçoit le texte et celui d'où elle partait ; il rend le texte gardé (complété ailleurs
 * entre-temps, il en dit plus), ou `false` s'il n'y a rien à enregistrer.
 */
export function useNote(cle: string, valeur: string, enregistrer: ((texte: string, de: string) => Promise<string | undefined> | false) | null) {
  const memoire = cleNote(cle);
  const [depart] = useState(() => brouillonLu(lire(memoire), valeur));
  const [texte, setTexte] = useState(depart?.v ?? valeur);
  const [etat, setEtat] = useState<EtatNote>(depart ? "en_cours" : "vide");
  const sale = useRef(depart !== null), de = useRef(depart?.de ?? valeur);
  const [essai, setEssai] = useState(0);
  const envoi = useRef(enregistrer), dernier = useRef(texte);
  envoi.current = enregistrer;
  dernier.current = texte;
  // Écrit ailleurs (dictée sur le téléphone, puis lecture sur l'ordinateur) : on le suit, sauf si elle écrit ici.
  useEffect(() => { if (!sale.current) { setTexte(valeur); de.current = valeur; } }, [valeur]);
  const pret = enregistrer !== null;
  useEffect(() => {
    if (!sale.current || !pret) return;
    const m = setTimeout(async () => {
      if (navigator.onLine === false) { setEtat("hors_ligne"); return; }
      setEtat("en_cours");
      try {
        const parti = envoi.current!(texte, de.current);
        if (parti === false) { garder(memoire, null); setEtat("vide"); return; }
        const gardeLa = await parti;
        de.current = texte;
        if (dernier.current !== texte) { garder(memoire, JSON.stringify({ v: dernier.current, de: texte })); return; }
        sale.current = false;
        garder(memoire, null);
        if (gardeLa !== undefined) { de.current = gardeLa; setTexte(gardeLa); }
        setEtat("enregistre");
      } catch (e) { setEtat(refuse(e) ? "refuse" : "hors_ligne"); }
    }, essai ? 0 : 800);
    return () => clearTimeout(m);
  }, [texte, pret, essai]); // eslint-disable-line react-hooks/exhaustive-deps
  useReessai(etat === "hors_ligne", essai, () => setEssai((n) => n + 1));
  // Écran éteint ou page quittée juste après avoir écrit : on n'attend pas.
  useEffect(() => {
    const cache = () => { if (document.visibilityState === "hidden" && sale.current) setEssai((n) => n + 1); };
    document.addEventListener("visibilitychange", cache);
    return () => {
      document.removeEventListener("visibilitychange", cache);
      if (!sale.current || !envoi.current) return;
      const garde = lire(memoire), parti = envoi.current(dernier.current, de.current);
      // Rouverte et reprise entre-temps : ce qu'elle vient d'écrire reste.
      if (parti) parti.then(() => { if (lire(memoire) === garde) garder(memoire, null); }, () => {});
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ecrire = (v: string) => {
    sale.current = true;
    garder(memoire, JSON.stringify({ v, de: de.current }));
    setEtat((e) => (e === "hors_ligne" ? e : "en_cours"));
    setEssai(0);
    setTexte(v);
  };
  // Une marque pas encore enregistrée : sa note attend avec elle.
  return { texte, ecrire, etat: !pret && sale.current ? ("hors_ligne" as const) : etat };
}

/** Les marques cochées ou ajoutées : elles se voient tout de suite, partent une par une, et attendent le réseau s'il manque. */
export function useCoches(salon: VueSalon, geste: Geste) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const memoire = cleNote(`${salon.id}_coches`);
  const [attente, setAttente] = useState<Coche[]>(() => cochesLues(lire(memoire)));
  const [horsLigne, setHorsLigne] = useState(false);
  const [essai, setEssai] = useState(0);
  const file = useRef(attente), enRoute = useRef(false);
  const poser = (l: Coche[]) => { file.current = l; garder(memoire, l.length ? JSON.stringify(l) : null); setAttente(l); };
  const encore = () => setEssai((n) => n + 1);
  useReessai(horsLigne, essai, encore);
  useEffect(() => {
    if (enRoute.current) return;
    const reste = restantes(salon.rencontres, file.current);
    if (reste.length !== file.current.length) { poser(reste); return; }
    const c = reste.find((x) => !x.envoyee);
    if (!c) { setHorsLigne(false); return; }
    if (navigator.onLine === false) { setHorsLigne(true); return; }
    enRoute.current = true;
    void (async () => {
      try {
        const r = await geste.mutateAsync({ ...demandeDe(c), muet: true });
        const id = c.id ?? r.id, elle = r.salon?.rencontres.find((x) => x.id === id);
        // Reconnue sous un autre nom (un prospect) : la note commencée ici la suit.
        if (elle && cleMarque(elle) !== c.cle) {
          const [avant, apres] = [c.cle, cleMarque(elle)].map((x) => cleNote(`${salon.id}_${x}`)), note = lire(avant);
          if (note !== null && lire(apres) === null) { garder(apres, note); garder(avant, null); }
        }
        setHorsLigne(false);
        poser(file.current.map((x) => (x.cle !== c.cle ? x : x.vue === c.vue ? { ...x, id, envoyee: true as const } : { ...x, id: x.leadId != null ? x.id : id })));
        if (!elle) void qc.invalidateQueries({ queryKey: cleSalon(salon.id) });
      } catch (e) {
        if (refuse(e)) {
          poser(file.current.filter((x) => x.cle !== c.cle));
          toast({ title: t("salons.refus.introuvable"), variant: "destructive" });
        } else setHorsLigne(true);
      } finally { enRoute.current = false; }
    })();
  }, [salon.rencontres, attente, essai]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    rencontres: fusionner(salon.rencontres, attente), horsLigne: horsLigne && attente.length > 0,
    cocher: (r: VueRencontre) => poser(basculer(file.current, r)), ajouter: (nom: string) => poser(ajouter(file.current, nom)),
  };
}

/** Une photo : envoyée au stockage, puis rangée dans ses médias. */
export async function envoyerPhoto(fichier: File): Promise<{ id: number; url: string }> {
  const { uploadUrl, publicUrl } = await (await apiRequest("POST", "/api/media/upload-url", { filename: fichier.name || "photo.jpg", contentType: fichier.type })).json();
  const mis = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": fichier.type }, body: fichier });
  if (!mis.ok) throw new Error("upload_failed");
  const m = await (await apiRequest("POST", "/api/media-library", { filename: fichier.name || "photo.jpg", originalName: fichier.name || "photo.jpg", mimeType: fichier.type, size: fichier.size, url: publicUrl })).json();
  return { id: m.id, url: publicUrl };
}
