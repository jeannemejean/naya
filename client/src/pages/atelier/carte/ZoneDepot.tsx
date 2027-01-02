// Le visuel de la carte : une zone qui n'accepte que ce que le format prend (une vidéo pour un Reel,
// des images numérotées pour un carrousel, une photo). Glisser, ou choisir un fichier.
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Film, Images, Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { RegleFormat } from "@shared/formats-reseaux";
import type { MediaAtelier } from "../api";
import { depotDe } from "./regles";

export function ZoneDepot({ medias, regle, modifiable, envoi, onDeposer, onRetirer }: {
  medias: MediaAtelier[]; regle: RegleFormat | null; modifiable: boolean;
  /** Envoi en cours : « 2 sur 5 » (null : rien ne part). */
  envoi: { fait: number; total: number } | null;
  onDeposer: (fichiers: File[]) => void; onRetirer: (mediaId: number) => void;
}) {
  const { t } = useTranslation();
  const champ = useRef<HTMLInputElement>(null);
  const [survol, setSurvol] = useState(false);
  const zone = depotDe(regle);
  const genre = zone?.accept === "video/*" ? "video" : zone?.accept === "image/*" ? (zone.plusieurs ? "images" : "image") : zone?.plusieurs ? "melange" : "un";
  const ouvrir = () => champ.current?.click();
  const actif = modifiable && !!zone && !envoi;
  const glisser = actif ? {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setSurvol(true); },
    onDragLeave: () => setSurvol(false),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setSurvol(false); onDeposer(Array.from(e.dataTransfer.files)); },
  } : {};
  const cadre = cn("rounded-2xl border border-dashed transition-colors", survol ? "border-primary bg-[rgb(var(--naya-salvia-rgb)/0.06)]" : "border-[rgb(var(--naya-olive-rgb)/0.24)]");
  const Icone = genre === "video" ? Film : Images;
  const etat = envoi && (
    <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-4 w-4 animate-spin" />{envoi.total > 1 ? t("atelier.carte.envoiN", { n: Math.min(envoi.fait + 1, envoi.total), total: envoi.total }) : t("atelier.carte.envoi")}
    </p>
  );
  const vignette = (m: MediaAtelier, classe: string) => m.genre === "video"
    ? <video src={m.url} className={classe} muted playsInline preload="metadata" />
    : <img src={m.url} alt="" className={classe} />;

  return (
    <div data-testid="zone-depot">
      {medias.length === 0 && zone && (
        <div {...glisser} className={cn(cadre, "flex min-h-44 flex-col items-center justify-center gap-2 px-4 py-6 text-center")}>
          {etat ?? (
            <>
              <Icone className="h-7 w-7 text-primary" strokeWidth={1.5} />
              <p className="text-sm font-medium text-foreground">{t(`atelier.carte.depot.${genre}`, { max: zone.max })}</p>
              {modifiable && <Button type="button" size="sm" variant="outline" className="min-h-10 rounded-full px-4" onClick={ouvrir}>{t("atelier.carte.choisirFichier")}</Button>}
              <p className="text-[12px] text-muted-foreground">{t(genre === "video" ? "atelier.carte.poidsVideo" : genre === "melange" || genre === "un" ? "atelier.carte.poids" : "atelier.carte.poidsImage")}</p>
            </>
          )}
        </div>
      )}

      {medias.length === 1 && !zone?.plusieurs && (
        <div {...glisser} className={cn(cadre, "flex items-center gap-4 p-3")}>
          <div className={cn("flex-shrink-0 overflow-hidden rounded-xl bg-muted", medias[0].genre === "video" ? "h-32 w-[72px]" : "h-28 w-28")}>
            {vignette(medias[0], "h-full w-full object-cover")}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-sm font-medium text-foreground">{!zone ? t("atelier.carte.sansVisuel") : t(medias[0].genre === "video" ? "atelier.carte.videoPrete" : "atelier.carte.photoPrete")}</p>
            {etat ?? (modifiable && (
              <div className="flex flex-wrap gap-2">
                {zone && <Button type="button" size="sm" variant="outline" className="min-h-10 rounded-full" onClick={ouvrir}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{t("atelier.carte.remplacer")}</Button>}
                <Button type="button" size="sm" variant="ghost" className="min-h-10 rounded-full text-muted-foreground" onClick={() => onRetirer(medias[0].id)}><Trash2 className="mr-1.5 h-3.5 w-3.5" />{t("atelier.carte.retirer")}</Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {medias.length > 0 && (medias.length > 1 || zone?.plusieurs) && (
        <div {...glisser} className={cn(cadre, "space-y-3 p-3")}>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {medias.map((m, i) => (
              <li key={m.id} className="relative aspect-[4/5] overflow-hidden rounded-xl bg-muted">
                {vignette(m, "h-full w-full object-cover")}
                <span className="absolute left-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-background px-1.5 text-xs font-semibold text-foreground">{i + 1}</span>
                {modifiable && (
                  <button type="button" onClick={() => onRetirer(m.id)} aria-label={t("atelier.carte.retirerN", { n: i + 1 })}
                    className="absolute right-0 top-0 flex h-10 w-10 items-start justify-end p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="rounded-full bg-black/65 p-1 text-white"><X className="h-3 w-3" /></span>
                  </button>
                )}
              </li>
            ))}
            {actif && zone!.plusieurs && medias.length < zone!.max && (
              <li>
                <button type="button" onClick={ouvrir}
                  className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[rgb(var(--naya-olive-rgb)/0.24)] text-[12px] text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Plus className="h-5 w-5" />{t("atelier.ajouterVisuel")}
                </button>
              </li>
            )}
          </ul>
          {etat ?? (
            <p className="text-[12px] text-muted-foreground">
              {!zone ? t("atelier.carte.sansVisuel") : zone.plusieurs ? t("atelier.carte.compte", { n: medias.length, max: zone.max }) : t("atelier.carte.unSeul")}
            </p>
          )}
        </div>
      )}
      <input ref={champ} type="file" hidden accept={zone?.accept} multiple={zone?.plusieurs ?? false} data-testid="champ-visuel"
        onChange={(e) => { onDeposer(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
    </div>
  );
}
