// Envoi à Metricool (spec 2026-12-21-metricool-envoi) : ce que la carte de l'atelier montre
// d'un post d'un projet relié à une marque (son état dans Metricool, « Renvoyer », la musique du
// top Instagram du jour, les comptes identifiés), et le panneau de mise en route
// des Réglages : la liste des posts validés qui partiraient, relue avant tout envoi.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Music, RotateCcw, Send, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { useDiffere } from "@/hooks/useDiffere";
import { useToast } from "@/hooks/use-toast";
import { lireIdentifications, VOLUMES_PLEINS, type CarteMetricool, type MorceauMc, type VolumesReel } from "@shared/envoi-metricool";
import { nomReseau } from "@shared/formats-reseaux";
import { choisirMetricool, lireMusique, renvoyerMetricool, type MorceauTop, type ResultatRenvoi } from "@/pages/atelier/api";


const jourCourt = (jour: string, langue: string) =>
  new Date(`${jour}T12:00:00Z`).toLocaleDateString(langue, { day: "numeric", month: "long" });

/** Ce que dit l'écran après « Renvoyer ». Déjà en ligne : ce n'est pas une erreur, mais rien n'est reparti. */
export function annonceRenvoi(r: ResultatRenvoi, t: (k: string, o?: any) => string): { title: string; description?: string; variant?: "destructive" } {
  const cle = "atelier.envoiMetricool";
  if (r.envoi === "deja_publie") {
    const aide = t(`${cle}.dejaEnLigneAide`);
    return { title: t(`${cle}.dejaEnLigne`), description: r.ancienneVersion ? `${aide} ${t(`${cle}.ancienTexte`)}` : aide };
  }
  if (r.raison) {
    return { title: t(`${cle}.rienRenvoye`), description: t(`${cle}.raisonRenvoi.${r.raison}`, { defaultValue: r.message ?? "" }), variant: "destructive" };
  }
  if (r.message) return { title: t(`${cle}.toastEchec`), description: r.message, variant: "destructive" };
  return { title: t(`${cle}.renvoye`) };
}

/** La ligne d'état d'un post validé : programmé, brouillon, en cours, en échec (avec « Renvoyer »). */
export function EtatMetricool({ postId, carte, quand, onChange }: { postId: number; carte: CarteMetricool; quand: string; onChange: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [occupe, setOccupe] = useState(false);
  if (!carte.etat) return null;
  const renvoyer = async () => {
    setOccupe(true);
    try {
      toast(annonceRenvoi(await renvoyerMetricool(postId), t));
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
      {carte.etat === "envoi" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : carte.etat !== "a_la_main" && <Send className="w-3.5 h-3.5 text-naya-salvia" />}
      {t(`atelier.envoiMetricool.${carte.etat}`, { quand })}
    </p>
  );
}

function libelleMorceau(m: MorceauMc, t: (k: string, o?: any) => string, langue: string): string {
  const base = t("atelier.envoiMetricool.musiqueChoisie", { titre: m.titre, artiste: m.artiste });
  return m.rang && m.jour ? `${base} (${t("atelier.envoiMetricool.rangTop", { rang: m.rang, jour: jourCourt(m.jour, langue) })})` : base;
}

/** La musique ajoutée face au son de la vidéo (la voix) : deux curseurs, enregistrés ensemble. */
function VolumesDuReel({ volumes, fige, onChoisir }: { volumes: VolumesReel; fige: boolean; onChoisir: (v: VolumesReel) => Promise<boolean> }) {
  const { t } = useTranslation();
  const [v, setV] = useState(volumes);
  useEffect(() => { setV({ musique: volumes.musique, video: volumes.video }); }, [volumes.musique, volumes.video]);
  // Refusé : les curseurs reviennent à ce qui est vraiment enregistré.
  const { differer } = useDiffere<VolumesReel>((x) => { void onChoisir(x).then((ok) => { if (!ok) setV(volumes); }); });
  return (
    <div className="space-y-1 pt-1" data-testid="volumes-reel">
      {(["musique", "video"] as const).map((k) => (
        <div key={k} className="flex min-h-10 flex-wrap items-center gap-x-3 text-[13px] sm:flex-nowrap">
          {/* Au téléphone, le curseur prend toute la largeur, sous son nom. */}
          <span className="flex-1 text-foreground sm:w-28 sm:flex-none">{t(`atelier.envoiMetricool.volume.${k}`)}</span>
          <Slider aria-label={t(`atelier.envoiMetricool.volume.${k}Aria`)} className="order-last min-h-9 basis-full sm:order-none sm:min-h-0 sm:flex-1 sm:basis-0" min={0} max={100} step={5} value={[v[k]]} disabled={fige}
            onValueChange={([n]) => setV((x) => ({ ...x, [k]: n }))} onValueCommit={([n]) => differer({ ...v, [k]: n })} />
          <span className="w-11 flex-shrink-0 text-right tabular-nums text-muted-foreground">{v[k]} %</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Musique (Reel Instagram) et comptes identifiés : modifiables même après l'envoi (mis à jour dans
 * Metricool). `sansMusique` : le compte n'a pas la musique (Instagram non relié à une page Facebook).
 */
export function ChoixMetricool({ postId, carte, estReel, sansMusique = false, onChange }: { postId: number; carte: CarteMetricool; estReel: boolean; sansMusique?: boolean; onChange: () => void }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const fige = carte.etat === "envoi";
  const { data: top, isLoading } = useQuery({
    queryKey: ["/api/atelier/posts", postId, "musique"],
    queryFn: () => lireMusique(postId),
    enabled: estReel && !sansMusique,
    staleTime: 10 * 60_000,
  });
  const choisir = async (choix: Parameters<typeof choisirMetricool>[1]) => {
    setOccupe(true);
    try {
      await choisirMetricool(postId, choix);
      // Pas de message « Enregistré » : le choix se voit, et le message couvrirait « Programmer ».
      setOuvert(false);
      onChange();
      return true;
    } catch (e: any) {
      toast({ title: e?.message || t("atelier.erreurs.inconnue"), variant: "destructive" });
      return false;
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
    <section className="space-y-3 rounded-lg border-border py-1 sm:border sm:px-3 sm:py-3" data-testid="metricool-choix">
      {estReel && sansMusique && (
        <p className="text-[11px] text-muted-foreground" data-testid="compte-sans-musique">{t("atelier.compte.musique")}</p>
      )}
      {estReel && !sansMusique && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Music className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="text-xs font-medium">{t("atelier.envoiMetricool.musique")} :</span>
            <span className="order-last basis-full text-sm sm:order-none sm:flex-1 sm:basis-0" data-testid="metricool-musique">
              {isLoading && choisie === undefined ? t("atelier.envoiMetricool.chargement") : ligne ?? t("atelier.envoiMetricool.topIllisible")}
            </span>
            <Button size="sm" variant="outline" className="ml-auto" disabled={fige || occupe} onClick={() => setOuvert((o) => !o)}>{t("atelier.envoiMetricool.changer")}</Button>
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
          {/* Sans musique ajoutée, il n'y a rien à doser : Metricool ne règle le son qu'avec elle. */}
          {(choisie || (choisie === undefined && top?.proposition)) && (
            <VolumesDuReel volumes={carte.volumes ?? VOLUMES_PLEINS} fige={fige || occupe} onChoisir={(volumes) => choisir({ volumes })} />
          )}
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
      <span className="text-muted-foreground">{quand(p.date)} · {nomReseau(p.reseau) || p.reseau}</span> — {p.titre}
      {!p.partira && p.raison && <span className="block text-[11px] text-naya-alerte">{p.raison}</span>}
    </li>
  );
  return (
    <div className="space-y-2 pt-3 border-t border-border" data-testid="metricool-allumage">
      <p className="text-sm font-medium">{t("metricool.allumage.titre")}</p>
      <p className="text-xs text-muted-foreground">{t("metricool.allumage.aide")}</p>
      {data && !data.actif && <p className="text-xs text-naya-alerte">{t("metricool.allumage.eteint")}</p>}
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
