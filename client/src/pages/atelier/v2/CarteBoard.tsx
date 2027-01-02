// Atelier v2 : une carte du board. Clic → l'éditeur s'ouvre ; « Tourné » / « Monté » cochent la tâche.
// Un post écrit hors de Naya (Metricool) est en lecture seule : ni éditeur ni publication, un lien
// vers Metricool, et « Remplace un de mes posts ? » quand Naya doute (déclinaison imbriquée comprise).
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { Check, ExternalLink, Upload } from "lucide-react";
import type { ChiffresLinkedin } from "@shared/chiffres-linkedin";
import type { CarteBoard as Carte, ColonneBoard, PostBoard } from "@shared/atelier-board";
import { chiffresDeLaCarte } from "@/lib/atelier-v2";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { caseAMontrer, motsPublie } from "../publie-a-la-main";
import { nomReseau as nomDuReseau } from "@shared/formats-reseaux";
import { teintePastilleProjet } from "./projet-pastille";
import { PointRaison } from "./PointRaison";
import { ChiffresPost } from "./ChiffresLinkedin";

const RESEAUX: Record<string, string> = { instagram: "Instagram", linkedin: "LinkedIn", tiktok: "TikTok", facebook: "Facebook", pinterest: "Pinterest", substack: "Substack", "instagram-dm": "Instagram (DM)" };
export const nomReseau = (p: string) => RESEAUX[p.toLowerCase()] ?? (nomDuReseau(p) || p);

/** Le planificateur de Metricool : Naya ne garde pas l'adresse de chaque post. */
const LIEN_METRICOOL = "https://app.metricool.com/planner";

export function jourCourt(iso: string, langue: string, avecHeure = false) {
  const d = new Date(iso);
  const jour = d.toLocaleDateString(langue, { weekday: "short", day: "numeric", timeZone: "Europe/Paris" });
  return avecHeure ? `${jour}, ${d.toLocaleTimeString(langue, { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}` : jour;
}

// Mémorisée : prendre ou lâcher une carte ne redessine pas tout le board (21 déc. 2026, à-coups au glisser).
export const CarteBoard = memo(function CarteBoard({ carte, colonne, actif, occupe = false, avecProjet = false, choixEnCours = false, onOuvrir, onCocherVideo, onChoisirRemplacement, onMarquerPubliee, linkedin }: {
  carte: Carte; colonne: ColonneBoard | "publie"; actif: boolean; occupe?: boolean; avecProjet?: boolean; choixEnCours?: boolean;
  onOuvrir: (id: number) => void; onCocherVideo: (p: PostBoard, etape: "tourner" | "monter") => void;
  onChoisirRemplacement?: (idExterne: number, contentId: number | null) => void;
  /** Un post publié directement dans l'app se coche ici (décoché : à publier de nouveau). */
  onMarquerPubliee?: (p: PostBoard, publiee: boolean) => void;
  /** Les chiffres LinkedIn lus par Metricool, pour les posts publiés. */
  linkedin?: ChiffresLinkedin;
}) {
  const { t, i18n } = useTranslation();
  const p = carte.post;
  const chiffres = chiffresDeLaCarte(p, linkedin);
  const externe = p.externe === true;
  const cochable = !externe && caseAMontrer(p);
  const mots = motsPublie(p.postFormat);
  const format = t(`atelierV2.formats.${p.postFormat ?? "feed_image"}`, { defaultValue: p.postFormat ?? "" });
  // Un post externe ne s'ouvre pas dans l'éditeur : son contenu se lit, sans bouton.
  const Entete = externe ? "div" : "button";
  return (
    <div className={cn("relative rounded-xl border border-border bg-card p-3 text-left transition-shadow", p.raison && "pr-7", actif && "ring-2 ring-[var(--v2-vert)]", colonne === "publie" && !chiffres && "opacity-60")}>
      <PointRaison raison={p.raison} />
      <Entete {...(externe ? {} : { type: "button" as const, onClick: () => onOuvrir(p.id), "aria-label": t("atelierV2.board.ouvrir", { titre: p.titre }) })}
        className="block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
        {avecProjet && p.projet && (
          <span className="mb-1.5 inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ backgroundColor: teintePastilleProjet(p.projectId).fond, color: teintePastilleProjet(p.projectId).texte }}>
            {p.projet}
          </span>
        )}
        <p className="text-[11px] text-muted-foreground">
          {format} · {nomReseau(p.platform)} · {jourCourt(p.scheduledFor, i18n.language, colonne === "pret" || colonne === "publie")}
          {p.essaiId != null && <span className="ml-1 rounded-full bg-[var(--v2-rose)] px-1.5 text-[10px] text-[color:var(--mauve-texte)]">{t("atelierV2.board.essai")}</span>}
          {externe && <span className="ml-1 inline-block whitespace-nowrap rounded-full bg-[var(--v2-sauge)] px-1.5 text-[10px] text-[color:var(--texte-externe)]">{t("atelierV2.board.externe")}</span>}
        </p>
        <p className="mt-1 line-clamp-3 text-[14px] leading-snug text-foreground">{p.titre}</p>
        {carte.pastille && (
          <span className={cn("mt-2 inline-block rounded-full px-2 py-0.5 text-[11px]",
            carte.pastille === "pret_a_valider" || carte.pastille === "texte_valide" ? "bg-[var(--v2-sauge)] text-[color:var(--cle-texte)]" : "bg-muted text-muted-foreground")}>
            {t(`atelierV2.board.pastilles.${carte.pastille}`)}
          </span>
        )}
        {p.regle && <p className="mt-2 line-clamp-2 text-[11px] italic text-muted-foreground">{t("atelierV2.board.regle", { texte: p.regle })}</p>}
      </Entete>
      {chiffres && <ChiffresPost chiffres={chiffres} />}
      {carte.declinaisons.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-border/60 pt-2">
          {carte.declinaisons.map((d) => {
            const sesChiffres = chiffresDeLaCarte(d, linkedin);
            return (
            <li key={d.id}>
              {d.externe ? (
                <>
                  <p className="py-1.5 text-[12px] text-muted-foreground">↳ {t("atelierV2.board.declinaison", { reseau: nomReseau(d.platform), jour: jourCourt(d.scheduledFor, i18n.language) })}</p>
                  {/* Une déclinaison externe dont Naya doute se tranche ici, comme la carte principale. */}
                  {d.aConfirmer && onChoisirRemplacement && (
                    <ChoixRemplacement post={d} choixEnCours={choixEnCours} onChoisir={onChoisirRemplacement} />
                  )}
                </>
              ) : (
                <button type="button" onClick={() => onOuvrir(d.id)} className="min-h-[32px] w-full rounded-md text-left text-[12px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
                  ↳ {t("atelierV2.board.declinaison", { reseau: nomReseau(d.platform), jour: jourCourt(d.scheduledFor, i18n.language) })}
                </button>
              )}
              {sesChiffres && <ChiffresPost chiffres={sesChiffres} />}
            </li>
            );
          })}
        </ul>
      )}
      {externe && p.aConfirmer && onChoisirRemplacement && (
        <ChoixRemplacement post={p} choixEnCours={choixEnCours} onChoisir={onChoisirRemplacement} />
      )}
      {externe && (
        <a href={LIEN_METRICOOL} target="_blank" rel="noopener noreferrer"
          className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-md text-[12px] text-[var(--v2-vert)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />{t("atelierV2.board.ouvrirMetricool")}
        </a>
      )}
      {!externe && colonne === "au_montage" && (
        <button type="button" onClick={() => onOuvrir(p.id)} className="mt-2 flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-dashed border-border px-2 text-[12px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
          <Upload className="h-4 w-4" aria-hidden="true" />{t("atelierV2.board.deposer")}
        </button>
      )}
      {!externe && (colonne === "a_tourner" || colonne === "au_montage") && (
        <button type="button" disabled={occupe} aria-busy={occupe} onClick={() => onCocherVideo(p, colonne === "a_tourner" ? "tourner" : "monter")}
          className="mt-2 flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--v2-vert)] px-3 text-[12px] text-white hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)] focus-visible:ring-offset-2">
          <Check className="h-3.5 w-3.5" aria-hidden="true" />{t(colonne === "a_tourner" ? "atelierV2.board.tourne" : "atelierV2.board.monte")}
        </button>
      )}
      {cochable && onMarquerPubliee && (
        <label title={t(`atelierV2.board.publie.${mots}.aide`)}
          className="mt-2 flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg px-1 text-[12px] text-foreground">
          <Checkbox checked={p.etat === "publie"} onCheckedChange={(v) => onMarquerPubliee(p, v === true)} data-testid="post-publie" />
          {t(`atelierV2.board.publie.${mots}.case`)}
        </label>
      )}
      {cochable && onMarquerPubliee && p.refusPubliee && (
        <p role="alert" className="mt-1 text-[11px] text-destructive" data-testid="post-publie-refus">{p.refusPubliee}</p>
      )}
    </div>
  );
});

/** « Remplace un de mes posts ? » : les candidats et « Aucun », pour un post externe en doute (carte ou déclinaison). */
function ChoixRemplacement({ post, choixEnCours, onChoisir }: {
  post: PostBoard; choixEnCours: boolean; onChoisir: (idExterne: number, contentId: number | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t("atelierV2.board.remplaceQuestion")} className="mt-2 space-y-1.5 rounded-lg bg-[var(--v2-sable)] p-2">
      <p className="text-[12px] font-medium text-foreground">{t("atelierV2.board.remplaceQuestion")}</p>
      <div className="flex flex-wrap gap-1.5">
        {(post.aConfirmer ?? []).map((c) => (
          <button key={c.id} type="button" disabled={choixEnCours} onClick={() => onChoisir(post.id, c.id)}
            className="min-h-[44px] max-w-full rounded-full border border-border bg-card px-3 text-left text-[12px] text-foreground hover:bg-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
            {t("atelierV2.board.remplaceCandidat", { titre: c.titre, jour: c.jour })}
          </button>
        ))}
        <button type="button" disabled={choixEnCours} onClick={() => onChoisir(post.id, null)}
          className="min-h-[44px] rounded-full px-3 text-[12px] text-muted-foreground underline-offset-4 hover:underline disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
          {t("atelierV2.board.remplaceAucun")}
        </button>
      </div>
    </div>
  );
}
