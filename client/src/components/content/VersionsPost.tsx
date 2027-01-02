// « Ce post sort sur 2 réseaux » (demande de Jeanne, 29 déc. 2026) : en haut d'un post, dans le
// calendrier et dans l'atelier. Chaque réseau garde sa version ; on remplit l'une avec l'autre, on
// ajoute un réseau, on valide les deux. Rien ne part sans sa validation.
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Facebook, Globe, Instagram, Linkedin, Loader2, Plus, Twitter, Youtube, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { confirmerMalgreValidation } from "@/components/validation/ValidationPost";
import { estCleAtelier, valider, type ResultatValider } from "@/pages/atelier/api";
import type { EtatVersion } from "@shared/versions-post";
import {
  ajouterVersions, bilanValidation, cleVersions, lireVersions, liste, phrasesReprise, quandVersion, reprendreVersion,
  type ReseauPossible, type ResultatVersion, type VersionReprise,
} from "@/lib/versions-post";

const ICONES: Record<string, LucideIcon> = { instagram: Instagram, linkedin: Linkedin, facebook: Facebook, youtube: Youtube, twitter: Twitter };

export function IconeReseau({ reseau, className }: { reseau: string; className?: string }) {
  const Icone = ICONES[reseau];
  if (Icone) return <Icone className={cn("h-[18px] w-[18px] flex-shrink-0 text-foreground", className)} aria-hidden="true" />;
  // TikTok, Threads… : pas d'icône dans la bibliothèque, son initiale.
  return reseau ? (
    <span aria-hidden="true" className={cn("flex h-[18px] w-[18px] flex-shrink-0 items-center justify-center rounded-[5px] bg-foreground text-[11px] font-semibold uppercase text-background", className)}>{reseau.charAt(0)}</span>
  ) : <Globe className={cn("h-[18px] w-[18px]", className)} aria-hidden="true" />;
}

const TON: Partial<Record<EtatVersion, string>> = {
  vide: "bg-muted text-muted-foreground", a_relire: "bg-[rgb(var(--naya-salvia-rgb)/0.1)] text-primary", echec: "bg-destructive/10 text-destructive",
};
const TON_VALIDE = "bg-[color:var(--fond-valide)] text-[color:var(--cle-texte)]";

/** Les réseaux à cocher ; aussi dans la fenêtre d'un nouveau post. */
export function CasesReseaux({ reseaux, choisis, onChange, disabled }: {
  reseaux: ReseauPossible[]; choisis: string[]; onChange: (r: string[]) => void; disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1">
      {reseaux.map(({ reseau, nom }) => (
        <label key={reseau} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-foreground">
          <Checkbox checked={choisis.includes(reseau)} disabled={disabled} data-testid={`reseau-${reseau}`}
            onCheckedChange={(c) => onChange(c === true ? [...choisis, reseau] : choisis.filter((r) => r !== reseau))} />
          <IconeReseau reseau={reseau} />{nom}
        </label>
      ))}
    </div>
  );
}

export default function VersionsPost({ postId, signature, texteModifie = null, avant, modifs, onOuvrir, onChange, onRempli, onValide, disabled = false, className }: {
  postId: number;
  /** Change quand le post ouvert change (état, date, texte enregistré) : le bloc se relit. */
  signature?: string;
  /** Le texte à l'écran s'il n'est pas enregistré (fenêtre du calendrier) : c'est lui qu'on reprend. */
  texteModifie?: string | null;
  /** Enregistre la frappe en attente ; un échec arrête le geste. */
  avant?: () => Promise<void>;
  /** Ce qui est à l'écran du post ouvert, pour le valider avec les autres. */
  modifs?: () => { body?: string; title?: string; scheduledFor?: string };
  onOuvrir: (v: { id: number; date: string | null }) => void;
  onChange: () => void | Promise<unknown>;
  /** Le post ouvert vient d'être rempli avec une autre version. */
  onRempli?: () => void | Promise<unknown>;
  /** Tout est validé. */
  onValide?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: cleVersions(postId), queryFn: () => lireVersions(postId), staleTime: 0, refetchOnMount: "always" });
  // Le post ouvert a changé à l'écran : on relit, sans effacer ce qui est affiché.
  const vue = useRef(signature);
  useEffect(() => {
    if (vue.current === signature) return;
    vue.current = signature;
    void qc.invalidateQueries({ queryKey: cleVersions(postId) });
  }, [signature, postId, qc]);
  const [occupe, setOccupe] = useState<null | "ajouter" | "valider" | number>(null);
  const [dit, setDit] = useState<{ id: number; phrases: string[] } | null>(null);
  const [aRemplacer, setARemplacer] = useState<number | null>(null);
  const [choix, setChoix] = useState<string[] | null>(null);

  if (isLoading) return <div className={cn("h-11 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none", className)} aria-hidden="true" />;
  if (!data?.post || (data.versions.length === 0 && data.possibles.length === 0)) return null;
  const { post, versions, possibles } = data;
  const tape = !!texteModifie?.trim();
  const etatOuvert: EtatVersion = post.etat === "vide" && tape ? "a_relire" : post.etat;
  const bloque = occupe !== null || disabled;

  const actualiser = async () => {
    void qc.invalidateQueries({ predicate: (q) => estCleAtelier(q.queryKey) });
    await qc.invalidateQueries({ queryKey: ["/api/content"] });
    await onChange();
  };
  const erreur = (e: any) => toast({ title: t(`versionsPost.erreurs.${e?.message}`, { defaultValue: t("atelier.erreurs.inconnue") }), variant: "destructive" });

  /** `cible` : la version remplie. Le post ouvert donne, ou reçoit si c'est lui la cible. */
  const reprendre = async (source: number, cible: number, remplacer = false) => {
    if (bloque) return;
    setOccupe(cible === postId ? source : cible);
    setARemplacer(null); setDit(null);
    try {
      await avant?.();
      const r = await reprendreVersion(source, cible, { ...(source === postId && tape ? { texte: texteModifie! } : {}), ...(remplacer ? { remplacer: true } : {}) });
      setDit({ id: cible, phrases: phrasesReprise(t, r) });
      await actualiser();
      if (cible === postId) await onRempli?.();
    } catch (e) { erreur(e); void actualiser(); }
    finally { setOccupe(null); }
  };

  const ajouter = async () => {
    if (bloque || !choix?.length) return;
    setOccupe("ajouter"); setDit(null);
    try {
      await avant?.();
      const { crees, refuses } = await ajouterVersions(postId, choix, tape ? texteModifie! : undefined);
      if (refuses.length) toast({ title: t("versionsPost.erreurs.format_reseau"), variant: "destructive" });
      if (crees.length) {
        const phrases = (r: VersionReprise) => { const p = phrasesReprise(t, r); return crees.length > 1 && p.length ? [`${r.nom} : ${p.join(" ")}`] : p; };
        setDit({ id: crees[0].id, phrases: [t("versionsPost.ajoute", { count: crees.length, reseaux: liste(crees.map((c) => c.nom), i18n.language) }), ...crees.flatMap(phrases)] });
      }
      setChoix(null);
      await actualiser();
    } catch (e) { erreur(e); }
    finally { setOccupe(null); }
  };

  const aValider = [...(etatOuvert === "a_relire" ? [post] : []), ...versions.filter((v) => v.etat === "a_relire")];
  const toutValider = async () => {
    if (bloque) return;
    setOccupe("valider"); setDit(null);
    try {
      await avant?.();
      // Validation client : un post que le client n'a pas validé demande son accord, une seule fois.
      const clients = await Promise.all(aValider.map((v) =>
        fetch(`/api/validation/posts/${v.id}`, { credentials: "include" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
      const attente = clients.find((c) => c?.statut === "a_valider" || c?.statut === "refusee");
      if (!confirmerMalgreValidation(attente?.statut, t("validationClient.post.avertissement"))) return;
      const resultats: ResultatVersion[] = [];
      // L'un après l'autre : chaque envoi à Metricool se termine avant le suivant.
      for (const v of aValider) {
        const resultat: ResultatValider | null = await valider(v.id, v.id === postId ? modifs?.() ?? {} : {}).catch(() => null);
        resultats.push({ nom: v.nom, resultat });
      }
      const bilan = bilanValidation(t, resultats);
      toast({ title: bilan.titre, description: bilan.texte, ...(bilan.ok ? {} : { variant: "destructive" as const }) });
      await actualiser();
      if (bilan.ok) onValide?.();
    } catch (e) { erreur(e); }
    finally { setOccupe(null); }
  };

  const etiquette = (etat: EtatVersion) => (
    <span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-medium", TON[etat] ?? TON_VALIDE)}>{t(`versionsPost.etats.${etat}`)}</span>
  );
  const lien = "min-h-8 rounded text-[13px] text-foreground underline underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
  const boutonAjouter = possibles.length > 0 && choix === null && (
    <Button type="button" variant="ghost" size="sm" className="min-h-10 gap-1.5 px-2 text-[13px]" disabled={bloque} onClick={() => setChoix([])} data-testid="ajouter-reseau">
      <Plus className="h-4 w-4" aria-hidden="true" />{t("versionsPost.ajouter")}
    </Button>
  );

  return (
    <section className={cn("rounded-2xl border border-border bg-card", versions.length || choix !== null ? "p-4" : "px-4 py-1.5", className)} aria-label={t("versionsPost.nom")} data-testid="versions-post">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="flex items-center gap-2 text-sm font-medium text-foreground">
          {versions.length === 0 && <IconeReseau reseau={post.reseau} />}
          {versions.length ? t("versionsPost.titre", { count: versions.length + 1 }) : t("versionsPost.titreUn", { reseau: post.nom })}
        </p>
        {versions.length === 0 && boutonAjouter}
      </div>

      {versions.length > 0 && (
        <ul className="mt-2 divide-y divide-border">
          {[{ ...post, etat: etatOuvert, recevoir: "non" as const, donner: "non" as const }, ...versions].map((v) => {
            const ouvert = v.id === postId;
            const remplir = !ouvert && (v.recevoir === "oui" || (tape && v.etat === "vide"));
            const prendre = !ouvert && !remplir && v.donner === "oui" && !tape;
            const phrases = dit?.id === v.id ? dit.phrases : [];
            return (
              <li key={v.id} className="py-2.5" aria-current={ouvert ? "true" : undefined} data-testid={`version-${v.reseau}`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <IconeReseau reseau={v.reseau} />
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="text-sm font-medium text-foreground">{v.nom}{ouvert && <span className="font-normal text-muted-foreground"> · {t("versionsPost.ouvert")}</span>}</p>
                    <p className="text-[13px] text-muted-foreground">{v.date ? quandVersion(v.date, i18n.language) : t("versionsPost.sansDate")}</p>
                  </div>
                  {etiquette(v.etat)}
                  {remplir && (
                    <Button type="button" size="sm" className="min-h-10 gap-1.5" disabled={bloque} onClick={() => { void reprendre(postId, v.id); }} data-testid={`reprendre-${v.reseau}`}>
                      {occupe === v.id ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                      {t("versionsPost.reprendre")}
                    </Button>
                  )}
                  {!ouvert && !remplir && (
                    <Button type="button" size="sm" variant="outline" className="min-h-10" disabled={bloque} onClick={() => onOuvrir({ id: v.id, date: v.date })} data-testid={`ouvrir-${v.reseau}`}>
                      {t(v.etat === "a_relire" ? "versionsPost.relire" : "versionsPost.ouvrir")}<span className="sr-only"> {v.nom}</span>
                    </Button>
                  )}
                </div>
                {prendre && (
                  <Button type="button" size="sm" className="mt-2 min-h-10 gap-1.5" disabled={bloque} onClick={() => { void reprendre(v.id, postId); }} data-testid={`prendre-${v.reseau}`}>
                    {occupe === v.id ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                    {t("versionsPost.reprendreIci", { reseau: v.nom })}
                  </Button>
                )}
                {!ouvert && v.recevoir === "remplacer" && dit?.id !== v.id && (aRemplacer === v.id ? (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5" role="group">
                    <p className="text-[13px] text-foreground">{t("versionsPost.remplacerQuestion", { reseau: v.nom })}</p>
                    <Button type="button" size="sm" className="min-h-10" disabled={bloque} onClick={() => { void reprendre(postId, v.id, true); }} data-testid={`remplacer-${v.reseau}`}>{t("versionsPost.remplacer")}</Button>
                    <Button type="button" size="sm" variant="ghost" className="min-h-10" disabled={bloque} onClick={() => setARemplacer(null)}>{t("versionsPost.garder")}</Button>
                  </div>
                ) : (
                  <button type="button" className={cn(lien, "mt-1")} disabled={bloque} onClick={() => setARemplacer(v.id)} data-testid={`encore-${v.reseau}`}>{t("versionsPost.encore")}</button>
                ))}
                {phrases.length > 0 && (
                  <p className="mt-2 flex gap-1.5 text-[13px] leading-relaxed text-foreground" role="status">
                    <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-[color:var(--cle-texte)]" aria-hidden="true" /><span>{phrases.join(" ")}</span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {choix !== null && (
        <div className="mt-2 space-y-1 border-t border-border pt-3">
          <p className="text-[13px] text-muted-foreground">{t("versionsPost.choisir")}</p>
          <CasesReseaux reseaux={possibles} choisis={choix} onChange={setChoix} disabled={bloque} />
          <div className="flex gap-2 py-1">
            <Button type="button" size="sm" className="min-h-10 gap-1.5" disabled={bloque || choix.length === 0} onClick={() => { void ajouter(); }} data-testid="confirmer-reseaux">
              {occupe === "ajouter" && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}{t("versionsPost.ajouterBouton")}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="min-h-10" disabled={occupe !== null} onClick={() => setChoix(null)}>{t("common.cancel")}</Button>
          </div>
        </div>
      )}

      {versions.length > 0 && (boutonAjouter || aValider.length > 1) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
          {boutonAjouter || <span />}
          {aValider.length > 1 && (
            <Button type="button" size="sm" className="min-h-10 gap-1.5" disabled={bloque} onClick={() => { void toutValider(); }} data-testid="valider-versions">
              {occupe === "valider" ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
              {t("versionsPost.valider", { count: aValider.length })}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
