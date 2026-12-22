// L'aperçu « téléphone » de la carte : le post comme il s'affichera (plein écran pour un Reel, un Short
// ou une story ; dans le fil sinon). Ce qui manque se voit : zone vide, légende vide.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Heart, Image as IconeImage, MessageCircle, Music2, Play, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import { nomReseau } from "@shared/formats-reseaux";
import type { MediaAtelier } from "../api";
import { useNomFormat } from "@/components/atelier/FormatsReseau";

function Media({ m, instantMs, couvertureUrl, className }: { m: MediaAtelier; instantMs: number | null; couvertureUrl?: string | null; className?: string }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLVideoElement>(null);
  const [lit, setLit] = useState(false);
  // L'image importée couvre la vidéo jusqu'à la première lecture, comme dans le fil.
  const [vue, setVue] = useState(false);
  useEffect(() => { setVue(false); }, [couvertureUrl]);
  useEffect(() => { if (ref.current && ref.current.paused) ref.current.currentTime = (instantMs ?? 0) / 1000; }, [instantMs, m.url]);
  if (m.genre !== "video") return <img src={m.url} alt="" className={cn("h-full w-full object-cover", className)} />;
  const basculer = () => { const v = ref.current; if (v) void (v.paused ? v.play().catch(() => {}) : v.pause()); };
  return (
    <button type="button" onClick={basculer} aria-label={t(lit ? "atelier.carte.pause" : "atelier.carte.lire")} className={cn("relative block h-full w-full", className)}>
      <video ref={ref} src={m.url} playsInline loop preload="metadata" className="h-full w-full object-cover" onPlay={() => { setLit(true); setVue(true); }} onPause={() => setLit(false)}
        onLoadedMetadata={(e) => { if (instantMs) e.currentTarget.currentTime = instantMs / 1000; }} />
      {couvertureUrl && !vue && <img src={couvertureUrl} alt="" className="absolute inset-0 h-full w-full object-cover" data-testid="apercu-couverture" />}
      {!lit && <span className="absolute inset-0 m-auto flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white"><Play className="ml-0.5 h-5 w-5 fill-current" /></span>}
    </button>
  );
}

export function ApercuPost({ reseau, format, medias, texte, nom, instantMs, couvertureUrl = null, redaction }: {
  reseau: string; format: string; medias: MediaAtelier[]; texte: string; nom: string; instantMs: number | null; couvertureUrl?: string | null; redaction: boolean;
}) {
  const { t } = useTranslation();
  const nomFormat = useNomFormat();
  const [i, setI] = useState(0);
  const [entier, setEntier] = useState(false);
  const m = medias[Math.min(i, medias.length - 1)];
  const plein = ["reel", "trial_reel", "short", "story"].includes(format) || (reseau === "tiktok" && medias.length <= 1);
  const legende = redaction ? t("atelier.carte.redactionCourte") : texte.trim();
  const pastille = <span aria-hidden className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{nom.trim().charAt(0).toUpperCase() || "N"}</span>;
  const vide = (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-muted text-muted-foreground">
      <IconeImage className="h-7 w-7" strokeWidth={1.5} /><span className="text-[12px]">{t(plein && format !== "story" ? "atelier.carte.videoIci" : "atelier.carte.visuelIci")}</span>
    </div>
  );
  return (
    <figure className="mx-auto w-full max-w-[270px] space-y-2.5" aria-label={t("atelier.carte.apercu")} data-testid="apercu-post">
      <div className="overflow-hidden rounded-[28px] border-[6px] border-foreground bg-card">
        {plein ? (
          <div className="relative aspect-[9/16]">
            {/* Le texte d'une story se pose au milieu : sans visuel, il remplace l'icône. */}
            {m ? <Media m={m} instantMs={instantMs} couvertureUrl={couvertureUrl} /> : format === "story" && legende ? <div className="h-full w-full bg-muted" /> : vide}
            {format === "story" ? (
              <>
                <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/55 to-transparent px-3 pb-8 pt-4 text-[12px] font-medium text-white">{pastille}{nom}</div>
                {legende && <p className="pointer-events-none absolute inset-x-4 top-1/2 max-h-[45%] -translate-y-1/2 overflow-hidden whitespace-pre-line rounded-xl bg-black/55 px-3 py-2.5 text-center text-[13px] leading-snug text-white">{legende}</p>}
              </>
            ) : (
              <>
                <div className="pointer-events-none absolute bottom-20 right-2.5 flex flex-col gap-4 text-white [filter:drop-shadow(0_1px_2px_rgb(0_0_0/.6))]"><Heart className="h-5 w-5" /><MessageCircle className="h-5 w-5" /><Send className="h-5 w-5" /></div>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 space-y-1.5 bg-gradient-to-t from-black/80 via-black/50 to-transparent px-3 pb-3.5 pt-12 text-white">
                  <p className="flex items-center gap-2 text-[12px] font-semibold">{pastille}{nom}</p>
                  {legende && (
                    <button type="button" onClick={() => setEntier((e) => !e)} aria-expanded={entier}
                      className={cn("pointer-events-auto block w-[86%] whitespace-pre-line text-left text-[12px] leading-snug", entier ? "max-h-44 overflow-y-auto" : "line-clamp-2")}>{entier ? legende : legende.replace(/\s*\n+\s*/g, " ")}</button>
                  )}
                  <p className="flex items-center gap-1.5 text-[11px] opacity-85"><Music2 className="h-3 w-3" />{t("atelier.carte.audio")}</p>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="min-h-[340px] pb-4">
            <div className="flex items-center gap-2 px-3 py-3 text-[12px] font-semibold text-foreground">{pastille}{nom}</div>
            {(medias.length > 0 || !["text", "poll", "article"].includes(format)) && (
              <div className="relative aspect-[4/5]">
                {m ? <Media key={m.id} m={m} instantMs={instantMs} couvertureUrl={couvertureUrl} /> : vide}
                {medias.length > 1 && (
                  <>
                    <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">{Math.min(i, medias.length - 1) + 1}/{medias.length}</span>
                    {i > 0 && <button type="button" aria-label={t("atelier.carte.precedent")} onClick={() => setI(i - 1)} className="absolute left-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center"><span className="rounded-full bg-background p-1"><ChevronLeft className="h-4 w-4" /></span></button>}
                    {i < medias.length - 1 && <button type="button" aria-label={t("atelier.carte.suivant")} onClick={() => setI(i + 1)} className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center"><span className="rounded-full bg-background p-1"><ChevronRight className="h-4 w-4" /></span></button>}
                  </>
                )}
              </div>
            )}
            <p className={cn("max-h-64 overflow-y-auto whitespace-pre-line px-3 pt-3 text-[12px] leading-snug", legende ? "text-foreground" : "text-muted-foreground")}>{legende || t("atelier.carte.legendeIci")}</p>
          </div>
        )}
      </div>
      <figcaption className="text-center text-[12px] text-muted-foreground">{nomReseau(reseau)} · {nomFormat(reseau, format)}</figcaption>
    </figure>
  );
}
