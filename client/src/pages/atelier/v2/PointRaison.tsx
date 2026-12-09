// Cerveau (spec 2026-12-08) : le petit point d'une carte de l'atelier. Survol (ordinateur) ou
// toucher (téléphone) → la raison du post, en une phrase. Le clic ne doit jamais ouvrir le post.
import { useEffect, useReducer, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Info } from "lucide-react";
import { BULLE_FERMEE, bulle, raisonAffichee } from "./point-raison";

export function PointRaison({ raison }: { raison: string | null | undefined }) {
  const { t } = useTranslation();
  const [etat, envoyer] = useReducer(bulle, BULLE_FERMEE);
  const ref = useRef<HTMLSpanElement>(null);
  // Échap ferme la bulle (clavier, lecteur d'écran).
  useEffect(() => {
    if (!etat.visible) return;
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") envoyer({ type: "echap" }); };
    document.addEventListener("keydown", touche);
    return () => document.removeEventListener("keydown", touche);
  }, [etat.visible]);
  useEffect(() => {
    if (!etat.epingle) return;
    const dehors = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) envoyer({ type: "ailleurs" }); };
    document.addEventListener("pointerdown", dehors);
    return () => document.removeEventListener("pointerdown", dehors);
  }, [etat.epingle]);
  const texte = raisonAffichee(raison);
  if (!texte) return null;
  return (
    <span ref={ref} className="absolute right-2 top-2 z-10" onMouseEnter={() => envoyer({ type: "entre" })} onMouseLeave={() => envoyer({ type: "sort" })}>
      <button type="button" aria-label={t("atelier.raison.voir")} aria-expanded={etat.visible}
        onClick={(e) => envoyer({ type: "clic", e })}
        className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[var(--v2-sauge)] text-[var(--v2-vert)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
        <Info className="h-3.5 w-3.5" aria-hidden />
      </button>
      {etat.visible && (
        <span role="tooltip" className="absolute right-0 top-6 w-56 max-w-[70vw] rounded-lg border border-border bg-card p-2.5 text-[12px] leading-snug text-foreground shadow-lg">
          <span className="mb-0.5 block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{t("atelier.raison.titre")}</span>
          {texte}
        </span>
      )}
    </span>
  );
}
