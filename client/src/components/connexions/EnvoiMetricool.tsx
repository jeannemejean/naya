// Envoi à Metricool (spec 2026-12-21-metricool-envoi) : ce que la carte de l'atelier montre
// d'un post d'un projet relié à une marque (son état dans Metricool, « Renvoyer », la musique du
// top Instagram du jour, le Reel d'essai, les comptes identifiés), et le panneau de mise en route
// des Réglages : la liste des posts validés qui partiraient, relue avant tout envoi.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Music, RotateCcw, Send, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { lireIdentifications, type CarteMetricool, type MorceauMc } from "@shared/envoi-metricool";
import { choisirMetricool, lireMusique, renvoyerMetricool, type MorceauTop } from "@/pages/atelier/api";

const NOMS_RESEAUX: Record<string, string> = {
  instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", tiktok: "TikTok", youtube: "YouTube", bluesky: "Bluesky", threads: "Threads",
};

const jourCourt = (jour: string, langue: string) =>
  new Date(`${jour}T12:00:00Z`).toLocaleDateString(langue, { day: "numeric", month: "long" });

/** La ligne d'état d'un post validé : programmé, brouillon, en cours, en échec (avec « Renvoyer »). */
export function EtatMetricool({ postId, carte, quand, onChange }: { postId: number; carte: CarteMetricool; quand: string; onChange: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [occupe, setOccupe] = useState(false);
  if (!carte.etat) return null;
  const renvoyer = async () => {
    setOccupe(true);
    try {
      const r = await renvoyerMetricool(postId);
      if (r.message) toast({ title: t("atelier.envoiMetricool.toastEchec"), description: r.message, variant: "destructive" });
      else toast({ title: t("atelier.envoiMetricool.renvoye") });
    } catch (e: any) {
      toast({ title: t("atelier.envoiMetricool.toastEchec"), description: e?.message, variant: "destructive" });
    } finally {
      setOccupe(false);
      onChange();
    }
  };
  if (carte.etat === "echec") {
    return (
      <div className="flex flex-wrap items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5" data-testid="metricool-echec">
        <TriangleAlert className="w-4 h-4 mt-0.5 text-destructive" />
        <p className="text-sm text-foreground flex-1">{t("atelier.envoiMetricool.echec", { message: carte.message ?? "" })}</p>
        <Button size="sm" variant="outline" disabled={occupe} onClick={() => { void renvoyer(); }}>
          {occupe ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5 mr-1" />}
          {t("atelier.envoiMetricool.renvoyer")}
        </Button>
      </div>
    );
  }
  return (
    <p className="flex items-center gap-1.5 text-sm text-foreground" data-testid={`metricool-${carte.etat}`}>
      {carte.etat === "envoi" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5 text-naya-salvia" />}
      {t(`atelier.envoiMetricool.${carte.etat}`, { quand })}
    </p>
  );
}

function libelleMorceau(m: MorceauMc, t: (k: string, o?: any) => string, langue: string): string {
  const base = t("atelier.envoiMetricool.musiqueChoisie", { titre: m.titre, artiste: m.artiste });
  return m.rang && m.jour ? `${base} (${t("atelier.envoiMetricool.rangTop", { rang: m.rang, jour: jourCourt(m.jour, langue) })})` : base;
}

/** Musique (Reel Instagram), Reel d'essai et comptes identifiés : modifiables même après l'envoi (mis à jour dans Metricool). */
export function ChoixMetricool({ postId, carte, estReel, onChange }: { postId: number; carte: CarteMetricool; estReel: boolean; onChange: () => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const fige = carte.etat === "envoi";
  const { data: top, isLoading } = useQuery({
    queryKey: ["/api/atelier/posts", postId, "musique"],
    queryFn: () => lireMusique(postId),
    enabled: estReel,
    staleTime: 10 * 60_000,
  });
  const choisir = async (choix: Parameters<typeof choisirMetricool>[1]) => {
    setOccupe(true);
    try {
      await choisirMetricool(postId, choix);
      toast({ title: t("atelier.envoiMetricool.enregistre") });
      setOuvert(false);
      onChange();
    } catch (e: any) {
      toast({ title: e?.message || t("atelier.erreurs.inconnue"), variant: "destructive" });
    } finally {
      setOccupe(false);
    }
  };
  const morceau = (m: MorceauTop): MorceauMc => ({ audioId: m.audioId, titre: m.titre, artiste: m.artiste, rang: m.rang, jour: top?.jour ?? null });

  // Choisie (objet), « Sans musique » (null), ou pas encore choisie : la proposition du jour partira.
  const choisie = carte.musique;
  const ligne = choisie === null
    ? t("atelier.envoiMetricool.sansMusique")
    : choisie
      ? libelleMorceau(choisie, t, i18n.language)
      : top?.proposition
        ? `${libelleMorceau(top.proposition, t, i18n.language)} · ${t("atelier.envoiMetricool.proposee")}`
        : null;

  return (
    <section className="space-y-3 rounded-lg border border-border px-3 py-3" data-testid="metricool-choix">
      {estReel && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Music className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-xs font-medium">{t("atelier.envoiMetricool.musique")} :</span>
            <span className="text-sm flex-1" data-testid="metricool-musique">
              {isLoading && choisie === undefined ? t("atelier.envoiMetricool.chargement") : ligne ?? t("atelier.envoiMetricool.topIllisible")}
            </span>
            <Button size="sm" variant="outline" disabled={fige || occupe} onClick={() => setOuvert((o) => !o)}>{t("atelier.envoiMetricool.changer")}</Button>
          </div>
          {ouvert && (
            <div className="space-y-1">
              <p className="text-[11px] text-muted-foreground">{t("atelier.envoiMetricool.choisir")}</p>
              <ul className="max-h-64 overflow-y-auto rounded-md border border-border divide-y divide-border" data-testid="metricool-top">
                <li>
                  <button type="button" className="w-full px-2.5 py-1.5 text-left text-sm hover:bg-muted" disabled={occupe}
                    onClick={() => { void choisir({ musique: null }); }}>{t("atelier.envoiMetricool.sansMusique")}</button>
                </li>
                {(top?.morceaux ?? []).map((m) => (
                  <li key={m.audioId}>
                    <button type="button" disabled={occupe}
                      className={`w-full px-2.5 py-1.5 text-left text-sm hover:bg-muted ${choisie && choisie.audioId === m.audioId ? "font-medium" : ""}`}
                      onClick={() => { void choisir({ musique: morceau(m) }); }}>
                      <span className="text-muted-foreground tabular-nums">{m.rang}.</span> {m.titre} — {m.artiste}
                      {choisie && choisie.audioId === m.audioId && <CheckCircle2 className="inline w-3.5 h-3.5 ml-1.5 text-naya-salvia" />}
                    </button>
                  </li>
                ))}
              </ul>
              {!isLoading && !(top?.morceaux ?? []).length && <p className="text-[11px] text-muted-foreground">{t("atelier.envoiMetricool.topIllisible")}</p>}
            </div>
          )}
        </div>
      )}
      {estReel && (
        <div className="space-y-1">
          <label className="flex items-center gap-2 text-xs">
            <Switch disabled={fige || occupe} checked={carte.essai} data-testid="metricool-essai"
              onCheckedChange={(v) => { void choisir({ essai: v }); }} />
            {t("atelier.envoiMetricool.essai")}
          </label>
          <p className="text-[11px] text-muted-foreground">{t("atelier.envoiMetricool.essaiAide")}</p>
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor={`identifs-${postId}`} className="text-xs">{t("atelier.envoiMetricool.identifications")}</Label>
        <Input id={`identifs-${postId}`} className="h-8 text-sm" disabled={fige || occupe}
          key={`i-${carte.identifications.join(",")}`} defaultValue={carte.identifications.join(", ")}
          placeholder={t("atelier.envoiMetricool.identificationsAide")}
          onBlur={(e) => {
            const noms = lireIdentifications(e.target.value.split(/[\s,;]+/));
            if (!noms) { toast({ title: t("atelier.envoiMetricool.identificationsInvalides"), variant: "destructive" }); return; }
            if (noms.join(",") !== carte.identifications.join(",")) void choisir({ identifications: noms });
          }} />
      </div>
    </section>
  );
}

interface LigneAllumage { id: number; titre: string; reseau: string; date: string | null; partira: boolean; raison?: string }
const CLE_ALLUMAGE = "/api/metricool/envoi/allumage";

/** Réglages : les posts validés pas encore dans Metricool. Rien ne part sans « Les envoyer ». */
export function AllumageMetricool() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data, isError } = useQuery<{ actif: boolean; posts: LigneAllumage[] }>({ queryKey: [CLE_ALLUMAGE], throwOnError: false });
  const partiront = (data?.posts ?? []).filter((p) => p.partira);
  const restent = (data?.posts ?? []).filter((p) => !p.partira);
  const envoyer = useMutation({
    mutationFn: async () => {
      const res = await fetch(CLE_ALLUMAGE, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: partiront.map((p) => p.id) }),
      });
      const corps = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(corps?.message ?? "erreur");
      return corps as { envoyes: number; attenteClient: number; echecs: Array<{ id: number; titre: string; message: string }> };
    },
    onSuccess: (r) => {
      const attente = r.attenteClient ? t("metricool.allumage.attenteClient", { n: r.attenteClient }) : null;
      const echecs = r.echecs.length ? t("metricool.allumage.echecs", { n: r.echecs.length }) : null;
      toast({
        title: t("metricool.allumage.envoyes", { n: r.envoyes }),
        ...(attente || echecs ? { description: [attente, echecs].filter(Boolean).join(" ") } : {}),
        ...(echecs ? { variant: "destructive" as const } : {}),
      });
      void qc.invalidateQueries({ queryKey: [CLE_ALLUMAGE] });
    },
    onError: (e: any) => toast({ title: e?.message || t("metricool.allumage.erreur"), variant: "destructive" }),
  });
  // Éteint : la liste se montre quand même (à relire avant d'allumer), sans bouton d'envoi.
  if (!isError && !data?.actif && !data?.posts.length) return null;
  const quand = (iso: string | null) => (iso ? new Date(iso).toLocaleString(i18n.language, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
  const ligne = (p: LigneAllumage) => (
    <li key={p.id} className="text-sm">
      <span className="text-muted-foreground">{quand(p.date)} · {NOMS_RESEAUX[p.reseau] ?? p.reseau}</span> — {p.titre}
      {!p.partira && p.raison && <span className="block text-[11px] text-naya-mauve">{p.raison}</span>}
    </li>
  );
  return (
    <div className="space-y-2 pt-3 border-t border-border" data-testid="metricool-allumage">
      <p className="text-sm font-medium">{t("metricool.allumage.titre")}</p>
      <p className="text-xs text-muted-foreground">{t("metricool.allumage.aide")}</p>
      {data && !data.actif && <p className="text-xs text-naya-mauve">{t("metricool.allumage.eteint")}</p>}
      {isError ? <p className="text-sm text-destructive">{t("metricool.allumage.erreur")}</p>
        : !data?.posts.length ? <p className="text-sm text-muted-foreground">{t("metricool.allumage.vide")}</p>
          : (
            <>
              {partiront.length > 0 && (
                <div className="space-y-1">
                  <p className="text-sm">{t("metricool.allumage.partiront", { n: partiront.length })}</p>
                  <ul className="space-y-0.5 pl-1">{partiront.map(ligne)}</ul>
                </div>
              )}
              {restent.length > 0 && (
                <div className="space-y-1">
                  <p className="text-sm">{t("metricool.allumage.restent")}</p>
                  <ul className="space-y-1 pl-1">{restent.map(ligne)}</ul>
                </div>
              )}
              {data.actif && partiront.length > 0 && (
                <Button size="sm" disabled={envoyer.isPending} onClick={() => envoyer.mutate()}>
                  {envoyer.isPending ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Send className="w-3.5 h-3.5 mr-1.5" />}
                  {t("metricool.allumage.envoyer")}
                </Button>
              )}
            </>
          )}
    </div>
  );
}
