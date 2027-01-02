// Une ligne du parcours : ce que c'est, où, quand, et où ça en est. La forme porte l'état autant que la
// couleur (coche, horloge, crayon, alerte), et l'état se lit aussi en toutes lettres.
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Check, Clock, Flag, Mail, PenLine } from "lucide-react";
import type { PointParcours } from "@shared/parcours";
import { cn } from "@/lib/utils";
import { nomReseau } from "@/pages/atelier/v2/CarteBoard";
import { teintePastilleProjet } from "@/pages/atelier/v2/projet-pastille";
import { etatEnMots, titrePoint } from "./textes";

const ICONES = { fait: Check, prevu: Clock, a_toi: PenLine, passe: AlertTriangle } as const;
const ROND: Record<PointParcours["etat"], string> = {
  fait: "bg-[color:var(--primary)] text-white", prevu: "bg-[color:var(--point-prevu)] text-[color:var(--salvia-texte)]", a_toi: "bg-[color:var(--point-a-toi)] text-[color:var(--point-a-toi-texte)]", passe: "bg-[color:var(--point-passe)] text-[color:var(--point-passe-texte)]",
};

export function IconePoint({ point, className }: { point: Pick<PointParcours, "etat" | "genre">; className?: string }) {
  const Icone = point.etat === "passe" || point.etat === "a_toi" ? ICONES[point.etat] : point.genre === "etape" ? Flag : point.genre === "message" ? Mail : ICONES[point.etat];
  return (
    <span aria-hidden="true" className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full", ROND[point.etat], className)}>
      <Icone className="h-3.5 w-3.5" strokeWidth={2} />
    </span>
  );
}

export function LignePoint({ point, avecProjet = false, compact = false, onOuvrir }: {
  point: PointParcours & { reseaux?: string[] }; avecProjet?: boolean;
  /** Dans une colonne étroite (un jour de la semaine) : le titre passe sous l'icône. */
  compact?: boolean;
  /** Ouvre le post sur place ; sinon la ligne suit son lien. */
  onOuvrir?: (id: number) => void;
}) {
  const { t } = useTranslation();
  const titre = titrePoint(t as any, point);
  const etat = etatEnMots(t as any, point);
  const reseau = point.genre === "post" ? (point.reseaux ?? [point.reseau ?? ""]).map(nomReseau).join(", ") : null;
  const grave = point.etat === "passe" ? "font-medium text-[color:var(--point-passe-texte)]" : "text-muted-foreground";
  // Une story du jour : son heure passée ne compte plus, seule la journée.
  const heure = point.duJour ? null : point.heure;
  const texteTitre = <span className={cn("block text-[14px] leading-snug text-foreground [overflow-wrap:anywhere]", compact ? "line-clamp-3" : "line-clamp-2")}>{titre}</span>;
  const pastilles = (avecProjet || point.externe) && (
    <span className="mt-1 flex flex-wrap gap-1">
      {avecProjet && point.projet && (
        <span className="inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-medium"
          style={{ backgroundColor: teintePastilleProjet(point.projectId).fond, color: teintePastilleProjet(point.projectId).texte }}>{point.projet}</span>
      )}
      {point.externe && <span className="inline-block rounded-full bg-[color:var(--point-prevu)] px-2 py-0.5 text-[11px] text-[color:var(--texte-externe)]">{t("atelierV2.board.externe")}</span>}
    </span>
  );
  const corps = compact ? (
    <>
      <span className="mb-1 flex items-center gap-1.5">
        <IconePoint point={point} />
        <span className={cn("min-w-0 text-[12px] leading-tight", grave)}>{[etat, heure].filter(Boolean).join(" · ")}</span>
      </span>
      {texteTitre}
      {reseau && <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">{reseau}</span>}
      {pastilles}
    </>
  ) : (
    <>
      <IconePoint point={point} className="mt-0.5" />
      <span className="min-w-0 flex-1">
        {texteTitre}
        <span className={cn("mt-0.5 block text-[12px] leading-snug", grave)}>{[heure, reseau, etat].filter(Boolean).join(" · ")}</span>
        {pastilles}
      </span>
    </>
  );
  const forme = cn("w-full rounded-xl text-left", compact ? "block p-2" : "flex items-start gap-2.5 px-2 py-2");
  const cliquable = cn(forme, "min-h-[44px] transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring");
  const id = point.genre === "post" ? Number(point.cle.split("|")[1]) : null;
  if (onOuvrir && id != null && !point.externe) {
    return <button type="button" onClick={() => onOuvrir(id)} className={cliquable}>{corps}</button>;
  }
  // Un post suivi depuis Metricool n'a pas d'éditeur ici : il se lit, il ne s'ouvre pas.
  if (point.lien && !point.externe) return <Link href={point.lien} className={cliquable}>{corps}</Link>;
  return <div className={forme}>{corps}</div>;
}
