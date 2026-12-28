// Rédaction par Naya de ce qui ne l'est pas encore, à l'ouverture de l'atelier : une seule demande
// par post et par ouverture, 3 en parallèle ; arrêt au premier refus de budget. Partagé par
// l'atelier actuel et l'atelier v2.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/hooks/use-toast";
import { doitRedigerAutomatiquement } from "@shared/atelier";
import { rediger, type PostAtelier } from "./api";

const EN_PARALLELE = 3;

export function useRedactionAuto(posts: PostAtelier[], rafraichir: () => unknown): Set<number> {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [enRedaction, setEnRedaction] = useState<Set<number>>(new Set());
  const demandes = useRef<Set<number>>(new Set());
  useEffect(() => {
    const aFaire = posts.filter((p) => p.etat === "a_rediger" && !p.attendNotes && doitRedigerAutomatiquement(p) && !demandes.current.has(p.id));
    if (!aFaire.length) return;
    aFaire.forEach((p) => demandes.current.add(p.id));
    let arret = false;
    const file = [...aFaire];
    const ouvrier = async () => {
      while (file.length && !arret) {
        const p = file.shift()!;
        setEnRedaction((s) => new Set(s).add(p.id));
        try { await rediger(p.id); }
        catch (e: any) {
          if (e?.message === "budget") { arret = true; toast({ title: t("atelier.erreurs.budget"), variant: "destructive" }); }
        } finally {
          setEnRedaction((s) => { const n = new Set(s); n.delete(p.id); return n; });
          void rafraichir();
        }
      }
    };
    for (let i = 0; i < EN_PARALLELE; i++) void ouvrier();
  }, [posts]); // eslint-disable-line react-hooks/exhaustive-deps
  return enRedaction;
}
