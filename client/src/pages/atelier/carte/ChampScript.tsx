// Chantier D : le script tourné, collé à tout moment (même après publication).
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest } from "@/lib/queryClient";
import { scriptAEnvoyer } from "../../articles/article-logique";

export function ChampScript({ postId, initial, onFini }: {
  postId: number; initial: string;
  /** Le champ est quitté et son script enregistré : Naya peut écrire la légende d'après lui. */
  onFini?: () => void;
}) {
  const { t } = useTranslation();
  const [script, setScript] = useState(initial);
  const [etat, setEtat] = useState<"" | "ok" | "erreur">("");
  // Le dernier texte envoyé (et non la valeur de départ) : vider le champ après un envoi part bien.
  const envoye = useRef(initial);
  const courant = useRef(initial);
  const depart = useRef(initial);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fini = useRef(onFini);
  fini.current = onFini;
  // La semaine relue pendant la frappe ne remet jamais l'ancien script à la place du nouveau.
  useEffect(() => {
    if (courant.current !== envoye.current) return;
    setScript(initial); envoye.current = initial; courant.current = initial;
  }, [postId, initial]);
  const sauver = useCallback(async () => {
    if (minuterie.current) { clearTimeout(minuterie.current); minuterie.current = null; }
    const a = scriptAEnvoyer(courant.current, envoye.current);
    if (a === null) return true;
    try { await apiRequest("PUT", `/api/atelier/posts/${postId}/script`, { script: a }); envoye.current = a; setEtat("ok"); return true; }
    catch { setEtat("erreur"); return false; }
  }, [postId]);
  // Quitter le champ (ou replier la ligne) n'efface jamais un script collé, et le dit à la carte.
  const quitter = useCallback(async () => {
    if (!(await sauver()) || depart.current === envoye.current) return;
    depart.current = envoye.current;
    fini.current?.();
  }, [sauver]);
  useEffect(() => () => { void quitter(); }, [quitter]);
  const changer = (v: string) => {
    setScript(v); courant.current = v; setEtat("");
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => { void sauver(); }, 1200);
  };
  return (
    <div className="space-y-1.5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">{t("atelier.carte.scriptAide")}</p>
        <span className="flex-shrink-0 text-[12px] text-muted-foreground" aria-live="polite">{etat === "ok" ? t("atelier.enregistre") : etat === "erreur" ? t("atelier.nonEnregistre") : ""}</span>
      </div>
      <Textarea id={`script-${postId}`} aria-label={t("articles.script.titre")} value={script} onChange={(e) => changer(e.target.value)} onBlur={() => { void quitter(); }}
        rows={8} maxLength={20000} className="resize-y text-sm leading-relaxed" />
    </div>
  );
}
