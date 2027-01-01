// Ce qui change sur un Reel sans refaire la vidéo : la légende, l'heure, la musique, les comptes.
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { lireIdentifications, type MorceauMc } from "@shared/envoi-metricool";
import type { ReelVue } from "@shared/edition";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { majuscule } from "@/lib/strategies-textes";
import { erreurReel, gardeLegende, momentDit, pourChamp, reelsApi, type Correction } from "@/lib/reels-edito";

const LIEN = "min-h-[44px] shrink-0 px-1 text-[15px] text-foreground underline underline-offset-4 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
/** Le contour des champs du site est invisible sur une carte : celui-ci se voit. */
export const CONTOUR = "border border-solid border-muted-foreground";
export const CHAMP = `${CONTOUR} text-[16px] md:text-[16px]`;

/** Ce que la carte attend avant d'agir : la légende en cours de frappe, enregistrée ; les choix ouverts, refermés. */
export interface ReglagesRef { enregistrer(): Promise<boolean>; fermer(): void }

function Ligne({ nom, valeur, note, ouvert, fige, onOuvrir, children }: { nom: string; valeur: ReactNode; note?: string | null; ouvert: boolean; fige: boolean; onOuvrir: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="border-t border-border py-1.5">
      <div className="flex items-center gap-3">
        <span className="w-[76px] shrink-0 text-[15px] font-semibold text-foreground">{nom}</span>
        <span className="min-w-0 flex-1 break-words text-[16px] text-foreground">{valeur}</span>
        <button type="button" className={LIEN} disabled={fige} aria-expanded={ouvert} aria-controls={id} aria-label={ouvert ? undefined : t("edito.reel.changerQuoi", { quoi: nom })} onClick={onOuvrir}>{t(ouvert ? "edito.reel.fermer" : "edito.reel.changer")}</button>
      </div>
      {note && <p className="pb-1.5 text-[14px] text-foreground">{note}</p>}
      <div id={id}>{ouvert && children}</div>
    </div>
  );
}

function ChoixMusique({ r, occupe, onChoisir }: { r: ReelVue; occupe: boolean; onChoisir: (m: MorceauMc | null) => void }) {
  const { t } = useTranslation();
  const { data, isLoading } = useQuery({ queryKey: ["/api/edition/reels", r.id, "musiques"], queryFn: () => reelsApi.musiques(r.id), staleTime: 10 * 60_000, throwOnError: false });
  const bouton = "min-h-[44px] w-full px-3 py-2 text-left text-[15px] text-foreground hover:bg-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
  return (
    <ul className="mb-2 max-h-64 divide-y divide-border overflow-y-auto rounded-xl border border-border" aria-busy={isLoading}>
      <li><button type="button" className={bouton} disabled={occupe} aria-pressed={r.musique === null} onClick={() => onChoisir(null)}>{t("edito.reel.sansMusique")}</button></li>
      {(data?.morceaux ?? []).map((m) => (
        <li key={m.audioId}>
          <button type="button" className={bouton} disabled={occupe} aria-pressed={r.musique?.titre === m.titre && r.musique.artiste === m.artiste} onClick={() => onChoisir({ audioId: m.audioId, titre: m.titre, artiste: m.artiste, rang: m.rang, jour: data!.jour })}>
            <span className="tabular-nums text-muted-foreground">{m.rang}.</span> {t("edito.reel.musiqueDe", { titre: m.titre, artiste: m.artiste })}
          </button>
        </li>
      ))}
      {!isLoading && !data?.morceaux.length && <li className="px-3 py-2 text-[15px] text-foreground">{t("edito.reel.musiqueIllisible")}</li>}
    </ul>
  );
}

export default function ReglagesReel({ reel: r, fige, onChange, reglages, onSaisie }: { reel: ReelVue; fige: boolean; onChange: () => unknown; reglages: Ref<ReglagesRef>; /** Quelque chose est en cours de frappe ou de choix : la carte garde sa forme. */ onSaisie: (enCours: boolean) => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const id = useId();
  const [ouvert, setOuvert] = useState<"depart" | "musique" | "comptes" | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [legende, setLegende] = useState(r.legende);
  const [dit, setDit] = useState(false);
  const [garde] = useState(() => gardeLegende(r.legende));
  // La page se relit seule : une légende en cours de frappe n'est jamais remplacée.
  useEffect(() => { setLegende(garde.relue(r.legende)); }, [r.legende, garde]);
  const saisie = ouvert !== null || legende.trim() !== r.legende.trim();
  useEffect(() => { onSaisie(saisie); return () => onSaisie(false); }, [saisie, onSaisie]);

  // La légende se lit en entier : le champ prend la hauteur de son texte.
  const champ = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const e = champ.current;
    if (!e) return;
    const ajuster = () => { e.style.height = "auto"; if (e.scrollHeight) e.style.height = `${e.scrollHeight + 2}px`; };
    ajuster();
    // Un repli ouvert, une fenêtre élargie. À l'image suivante : changer la hauteur pendant la mesure est une erreur.
    let largeur = e.clientWidth;
    const o = new ResizeObserver(() => { if (e.clientWidth !== largeur) { largeur = e.clientWidth; requestAnimationFrame(ajuster); } });
    o.observe(e.parentElement!);
    return () => o.disconnect();
  }, [legende]);

  const envoyer = async (c: Correction): Promise<boolean> => {
    let ok = true;
    try {
      if ((await reelsApi.corriger(r.id, c)).etat === "en_ligne") toast({ title: t("edito.reel.pasRenvoye") });
    } catch (e) {
      toast({ title: erreurReel(e, t), variant: "destructive" });
      ok = false;
    }
    await onChange();
    return ok;
  };
  const corriger = async (c: Correction): Promise<void> => {
    setOccupe(true);
    await garde.attendre();
    if (await envoyer(c)) setOuvert(null);
    setOccupe(false);
  };
  // Rien ne se fige pendant ce temps : quitter le champ en cliquant ailleurs ne doit pas avaler ce clic.
  const enregistrer = (): Promise<boolean> => garde.enregistrer(legende, async (x) => { const ok = await envoyer({ legende: x }); if (ok) setDit(true); return ok; });
  useImperativeHandle(reglages, () => ({ enregistrer, fermer: () => setOuvert(null) }));

  const basculer = (x: NonNullable<typeof ouvert>) => setOuvert((o) => (o === x ? null : x));
  const garderDepart = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = new FormData(e.currentTarget).get("depart");
    if (typeof v === "string" && v) void corriger({ depart: new Date(v).toISOString() });
  };
  const garderComptes = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const noms = lireIdentifications(String(new FormData(e.currentTarget).get("comptes") ?? "").split(/[\s,;]+/));
    if (!noms) { toast({ title: t("edito.reel.comptesInvalides"), variant: "destructive" }); return; }
    void corriger({ identifications: noms });
  };
  const bloque = fige || occupe;

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={`${id}-legende`} className="text-[15px] font-semibold text-foreground">{t("edito.reel.legende")}</label>
          <span role="status" className="text-[14px] text-muted-foreground">{dit && legende === r.legende ? t("edito.reel.enregistre") : ""}</span>
        </div>
        <Textarea id={`${id}-legende`} value={legende} maxLength={2200} disabled={fige} onChange={(e) => { setLegende(e.target.value); setDit(false); }} onBlur={() => { void enregistrer(); }}
          ref={champ} rows={6} className={`${CHAMP} resize-none overflow-hidden leading-relaxed`} />
      </div>
      <div>
        <Ligne nom={t("edito.reel.depart")} valeur={r.depart ? majuscule(momentDit(r.depart.le, t, i18n.language)) : ""} ouvert={ouvert === "depart"} fige={bloque} onOuvrir={() => basculer("depart")}>
          <form className="flex flex-wrap gap-2 pb-2" onSubmit={garderDepart}>
            <Input type="datetime-local" name="depart" required aria-label={t("edito.reel.departAide")} defaultValue={r.depart ? pourChamp(r.depart.le) : undefined} min={pourChamp(new Date().toISOString())} className={`h-11 w-auto ${CHAMP}`} />
            <Button type="submit" variant="outline" className="h-11" disabled={bloque}>{t("edito.reel.enregistrer")}</Button>
          </form>
        </Ligne>
        <Ligne nom={t("edito.reel.musique")} valeur={r.musique === null ? t("edito.reel.sansMusique") : r.musique ? t("edito.reel.musiqueDe", r.musique) : t("edito.reel.musiqueAuto")} ouvert={ouvert === "musique"} fige={bloque} onOuvrir={() => basculer("musique")}>
          <ChoixMusique r={r} occupe={bloque} onChoisir={(musique) => { void corriger({ musique }); }} />
        </Ligne>
        <Ligne nom={t("edito.reel.marques")} valeur={r.identifications.map((c) => `@${c}`).join(", ") || t("edito.reel.aucunCompte")} note={r.aVerifier.length ? t("edito.reel.aVerifier", { comptes: r.aVerifier.map((c) => `@${c}`).join(", ") }) : null}
          ouvert={ouvert === "comptes"} fige={bloque} onOuvrir={() => basculer("comptes")}>
          <form className="flex flex-wrap gap-2 pb-2" onSubmit={garderComptes}>
            <Input name="comptes" aria-label={t("edito.reel.comptesAide")} placeholder={t("edito.reel.comptesAide")} defaultValue={r.identifications.join(", ")} className={`h-11 min-w-0 flex-1 ${CHAMP}`} />
            <Button type="submit" variant="outline" className="h-11" disabled={bloque}>{t("edito.reel.enregistrer")}</Button>
          </form>
        </Ligne>
      </div>
    </div>
  );
}
