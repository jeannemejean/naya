// Cerveau, lot 2 : la couche prospection d'un objectif — une carte par campagne (rattachée,
// nouvelle, piste de Naya), ses vagues datées et sa raison. En proposition : une case par carte.
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { etiquette, vaguesLisibles, type CoucheVue } from "./couche-logique";

const TEINTES = {
  existante: { fond: "var(--point-prevu)", texte: "var(--primary)" },
  nouvelle: { fond: "var(--creme-fonce)", texte: "var(--creneau-nouvelle-texte)" },
  piste: { fond: "var(--creneau-piste)", texte: "var(--creneau-piste-texte)" },
} as const;

export function CoucheProspection({ couche, mode, lignes, onBasculer }: {
  couche: CoucheVue; mode: "proposition" | "lecture"; lignes?: Set<number>; onBasculer?: (i: number) => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <ul className="mt-3 space-y-2.5">
      {couche.campagnes.map((c, i) => {
        const teinte = TEINTES[c.origine];
        const coche = lignes?.has(i) ?? true;
        return (
          <li key={c.cle} className={cn("rounded-xl border border-border bg-card p-3", mode === "proposition" && !coche && "opacity-55")}>
            <div className="flex items-start gap-3">
              {mode === "proposition" && (
                <input type="checkbox" checked={coche} onChange={() => onBasculer?.(i)}
                  aria-label={t("cerveauCouche.garder", { nom: c.nom })} className="mt-1 h-4 w-4 shrink-0 accent-[color:var(--primary)]" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[15px] font-medium text-foreground">{c.nom}</span>
                  <span className="rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ backgroundColor: teinte.fond, color: teinte.texte }}>
                    {t(etiquette(c.origine))}
                  </span>
                  {(c.marche || c.langue) && (
                    <span className="text-[11px] text-muted-foreground">{[c.marche, c.langue?.toUpperCase()].filter(Boolean).join(" · ")}</span>
                  )}
                </div>
                {c.cible && <p className="mt-0.5 text-[13px] text-muted-foreground">{c.cible}</p>}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {c.origine === "piste" ? (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[12px] text-foreground">{t("cerveauCouche.rechercheDabord")}</span>
                  ) : c.vagues.length === 0 ? (
                    <span className="text-[12px] text-muted-foreground">{t("cerveauCouche.sansVague")}</span>
                  ) : vaguesLisibles(c.vagues, i18n.language || "fr").map((v, k) => (
                    <span key={k} className="rounded-full bg-muted px-2 py-0.5 text-[12px] text-foreground">
                      {v.date} · {t("cerveauCouche.contacts", { n: v.nombre })}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-[13px] italic leading-snug text-foreground/80">{c.raison}</p>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
