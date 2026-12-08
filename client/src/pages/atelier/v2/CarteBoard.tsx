// Atelier v2 : une carte du board. Clic → l'éditeur s'ouvre ; « Tourné » / « Monté » cochent la tâche.
import { useTranslation } from "react-i18next";
import { Check, Upload } from "lucide-react";
import type { CarteBoard as Carte, ColonneBoard, PostBoard } from "@shared/atelier-board";
import { cn } from "@/lib/utils";
import { teintePastilleProjet } from "./projet-pastille";
import { PointRaison } from "./PointRaison";

const RESEAUX: Record<string, string> = { instagram: "Instagram", linkedin: "LinkedIn", tiktok: "TikTok", facebook: "Facebook", pinterest: "Pinterest", substack: "Substack", "instagram-dm": "Instagram (DM)" };
export const nomReseau = (p: string) => RESEAUX[p.toLowerCase()] ?? p;

export function jourCourt(iso: string, langue: string, avecHeure = false) {
  const d = new Date(iso);
  const jour = d.toLocaleDateString(langue, { weekday: "short", day: "numeric", timeZone: "Europe/Paris" });
  return avecHeure ? `${jour}, ${d.toLocaleTimeString(langue, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}` : jour;
}

export function CarteBoard({ carte, colonne, actif, occupe = false, avecProjet = false, onOuvrir, onCocherVideo }: {
  carte: Carte; colonne: ColonneBoard | "publie"; actif: boolean; occupe?: boolean; avecProjet?: boolean;
  onOuvrir: (id: number) => void; onCocherVideo: (p: PostBoard, etape: "tourner" | "monter") => void;
}) {
  const { t, i18n } = useTranslation();
  const p = carte.post;
  const format = t(`atelierV2.formats.${p.postFormat ?? "feed_image"}`, { defaultValue: p.postFormat ?? "" });
  return (
    <div className={cn("relative rounded-xl border border-border bg-card p-3 text-left transition-shadow", p.raison && "pr-7", actif && "ring-2 ring-[var(--v2-vert)]", colonne === "publie" && "opacity-60")}>
      <PointRaison raison={p.raison} />
      <button type="button" onClick={() => onOuvrir(p.id)} aria-label={t("atelierV2.board.ouvrir", { titre: p.titre })}
        className="block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
        {avecProjet && p.projet && (
          <span className="mb-1.5 inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ backgroundColor: teintePastilleProjet(p.projectId).fond, color: teintePastilleProjet(p.projectId).texte }}>
            {p.projet}
          </span>
        )}
        <p className="text-[11px] text-muted-foreground">
          {format} · {nomReseau(p.platform)} · {jourCourt(p.scheduledFor, i18n.language, colonne === "pret" || colonne === "publie")}
          {p.essaiId != null && <span className="ml-1 rounded-full bg-[var(--v2-rose)] px-1.5 text-[10px] text-[#6E2F3A]">{t("atelierV2.board.essai")}</span>}
        </p>
        <p className="mt-1 line-clamp-3 text-[14px] leading-snug text-foreground">{p.titre}</p>
        {carte.pastille && (
          <span className={cn("mt-2 inline-block rounded-full px-2 py-0.5 text-[11px]",
            carte.pastille === "pret_a_valider" || carte.pastille === "texte_valide" ? "bg-[var(--v2-sauge)] text-[#3E5A24]" : "bg-muted text-muted-foreground")}>
            {t(`atelierV2.board.pastilles.${carte.pastille}`)}
          </span>
        )}
        {p.regle && <p className="mt-2 line-clamp-2 text-[11px] italic text-muted-foreground">{t("atelierV2.board.regle", { texte: p.regle })}</p>}
      </button>
      {carte.declinaisons.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-border/60 pt-2">
          {carte.declinaisons.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => onOuvrir(d.id)} className="min-h-[32px] w-full rounded-md text-left text-[12px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
                ↳ {t("atelierV2.board.declinaison", { reseau: nomReseau(d.platform), jour: jourCourt(d.scheduledFor, i18n.language) })}
              </button>
            </li>
          ))}
        </ul>
      )}
      {colonne === "au_montage" && (
        <button type="button" onClick={() => onOuvrir(p.id)} className="mt-2 flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-dashed border-border px-2 text-[12px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
          <Upload className="h-4 w-4" aria-hidden="true" />{t("atelierV2.board.deposer")}
        </button>
      )}
      {(colonne === "a_tourner" || colonne === "au_montage") && (
        <button type="button" disabled={occupe} aria-busy={occupe} onClick={() => onCocherVideo(p, colonne === "a_tourner" ? "tourner" : "monter")}
          className="mt-2 flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--v2-vert)] px-3 text-[12px] text-white hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)] focus-visible:ring-offset-2">
          <Check className="h-3.5 w-3.5" aria-hidden="true" />{t(colonne === "a_tourner" ? "atelierV2.board.tourne" : "atelierV2.board.monte")}
        </button>
      )}
    </div>
  );
}
