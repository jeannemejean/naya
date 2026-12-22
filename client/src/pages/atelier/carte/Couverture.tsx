// La couverture d'une vidéo : l'image choisie en faisant glisser un curseur dans la vidéo elle-même.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

export const secondes = (ms: number, langue: string) => (ms / 1000).toLocaleString(langue, { maximumFractionDigits: 1 });

export function Couverture({ url, instantMs, modifiable, onApercu, onChoisir }: {
  url: string; instantMs: number | null; modifiable: boolean;
  /** Pendant le glissement : l'aperçu suit. */
  onApercu: (ms: number | null) => void;
  onChoisir: (ms: number | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [duree, setDuree] = useState(0);
  const [ms, setMs] = useState(instantMs ?? 0);
  useEffect(() => { setMs(instantMs ?? 0); }, [instantMs]);
  // Au clavier, chaque flèche valide un pas : un seul enregistrement, une fois qu'elle s'arrête (ou replie la ligne).
  const attente = useRef<{ ms: number; minuterie: ReturnType<typeof setTimeout> } | null>(null);
  const choisir = useRef(onChoisir);
  choisir.current = onChoisir;
  const envoyer = () => { const a = attente.current; if (a) { clearTimeout(a.minuterie); attente.current = null; choisir.current(a.ms); } };
  const differer = (v: number) => { if (attente.current) clearTimeout(attente.current.minuterie); attente.current = { ms: v, minuterie: setTimeout(envoyer, 450) }; };
  useEffect(() => envoyer, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (video.current && duree) video.current.currentTime = ms / 1000; }, [ms, duree]);
  return (
    <div className="flex items-center gap-4" data-testid="choix-couverture">
      <video ref={video} src={url} muted playsInline preload="auto" className="h-36 w-[81px] flex-shrink-0 rounded-xl bg-muted object-cover"
        onLoadedMetadata={(e) => { const d = e.currentTarget.duration; setDuree(Number.isFinite(d) ? d : 0); }} />
      <div className="min-w-0 flex-1 space-y-3">
        <p className="text-[13px] text-muted-foreground">{t("atelier.carte.couvertureAide")}</p>
        <Slider aria-label={t("atelier.carte.couverture")} min={0} max={Math.max(100, Math.floor(duree * 1000))} step={100} value={[ms]} disabled={!modifiable || !duree}
          onValueChange={([v]) => { setMs(v); onApercu(v); }} onValueCommit={([v]) => differer(v)} />
        <div className="flex items-center justify-between text-[12px] text-muted-foreground">
          <span className="tabular-nums">{t("atelier.carte.aSecondes", { s: secondes(ms, i18n.language) })}</span>
          {modifiable && instantMs != null && (
            <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" onClick={() => { if (attente.current) { clearTimeout(attente.current.minuterie); attente.current = null; } onApercu(null); onChoisir(null); }}>{t("atelier.carte.couvertureAuto")}</Button>
          )}
        </div>
      </div>
    </div>
  );
}
