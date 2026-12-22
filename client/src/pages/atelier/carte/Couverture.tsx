// La couverture d'une vidéo : une image de la vidéo elle-même (un curseur), ou l'image qu'elle importe.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useDiffere } from "@/hooks/useDiffere";
import { cn } from "@/lib/utils";

export const secondes = (ms: number, langue: string) => (ms / 1000).toLocaleString(langue, { maximumFractionDigits: 1 });

export function Couverture({ url, imageUrl, instantMs, verticale, modifiable, envoi, onApercu, onChoisir, onImporter, onRetirer }: {
  url: string; instantMs: number | null; modifiable: boolean;
  /** L'image importée : elle passe avant l'instant choisi dans la vidéo. */
  imageUrl: string | null;
  /** Le réseau montre la couverture en 9:16 (Reel, Short, TikTok) : une autre image serait coupée. */
  verticale: boolean;
  /** L'image importée est en route. */
  envoi: boolean;
  /** Pendant le glissement : l'aperçu suit. */
  onApercu: (ms: number | null) => void;
  onChoisir: (ms: number | null) => void;
  onImporter: (fichier: File) => void; onRetirer: () => void;
}) {
  const { t, i18n } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const champ = useRef<HTMLInputElement>(null);
  const [duree, setDuree] = useState(0);
  const [ms, setMs] = useState(instantMs ?? 0);
  useEffect(() => { setMs(instantMs ?? 0); }, [instantMs]);
  const { differer, oublier } = useDiffere<number>(onChoisir);
  useEffect(() => { if (video.current && duree) video.current.currentTime = ms / 1000; }, [ms, duree]);
  // L'instant en attente ne doit pas s'enregistrer après l'image : il l'effacerait.
  const importer = (f: File | undefined) => { if (f) { oublier(); onImporter(f); } };
  const ouvrir = () => champ.current?.click();
  const etat = envoi && (
    <p className="flex min-h-10 items-center gap-2 text-[13px] text-muted-foreground" role="status"><Loader2 className="h-4 w-4 animate-spin" />{t("atelier.carte.envoi")}</p>
  );
  return (
    <div className="flex items-center gap-4" data-testid="choix-couverture">
      {imageUrl
        ? <img src={imageUrl} alt="" className={cn("h-36 w-[81px] flex-shrink-0 rounded-xl bg-card", verticale ? "object-cover" : "object-contain")} data-testid="couverture-importee" />
        : <video ref={video} src={url} muted playsInline preload="auto" className="h-36 w-[81px] flex-shrink-0 rounded-xl bg-muted object-cover"
            onLoadedMetadata={(e) => { const d = e.currentTarget.duration; setDuree(Number.isFinite(d) ? d : 0); }} />}
      <div className="min-w-0 flex-1 space-y-3">
        {imageUrl ? (
          <>
            <p className="text-[13px] text-foreground">{t("atelier.carte.couvertureImportee")}</p>
            {verticale && <p className="text-[12px] text-muted-foreground">{t("atelier.carte.couvertureVerticale")}</p>}
            {etat || (modifiable && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" className="min-h-10 rounded-full bg-card" onClick={ouvrir}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{t("atelier.carte.remplacer")}</Button>
                <Button type="button" size="sm" variant="ghost" className="min-h-10 rounded-full text-muted-foreground" onClick={onRetirer}><Trash2 className="mr-1.5 h-3.5 w-3.5" />{t("atelier.carte.retirer")}</Button>
              </div>
            ))}
          </>
        ) : (
          <>
            <p className="text-[13px] text-muted-foreground">{t("atelier.carte.couvertureAide")}</p>
            <Slider aria-label={t("atelier.carte.couverture")} min={0} max={Math.max(100, Math.floor(duree * 1000))} step={100} value={[ms]} disabled={!modifiable || !duree || envoi}
              onValueChange={([v]) => { setMs(v); onApercu(v); }} onValueCommit={([v]) => differer(v)} />
            <div className="flex min-h-8 items-center justify-between text-[12px] text-muted-foreground">
              <span className="tabular-nums">{t("atelier.carte.aSecondes", { s: secondes(ms, i18n.language) })}</span>
              {modifiable && instantMs != null && !envoi && (
                <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" onClick={() => { oublier(); onApercu(null); onChoisir(null); }}>{t("atelier.carte.couvertureAuto")}</Button>
              )}
            </div>
            {etat || (modifiable && (
              <Button type="button" size="sm" variant="outline" className="min-h-10 rounded-full bg-card" onClick={ouvrir} data-testid="importer-couverture"><ImagePlus className="mr-1.5 h-3.5 w-3.5" />{t("atelier.carte.couvertureImporter")}</Button>
            ))}
          </>
        )}
        <input ref={champ} type="file" hidden accept="image/*" data-testid="champ-couverture"
          onChange={(e) => { importer(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
    </div>
  );
}
