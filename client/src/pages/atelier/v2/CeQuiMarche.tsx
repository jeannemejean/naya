// Atelier v2 : « Ce qui marche » (30 jours) — constats calculés, « Je retiens ça pour la suite ? »,
// « Pas maintenant », et « Comprendre tes chiffres » (les définitions des chiffres de l'accueil).
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronDown, ThumbsDown, ThumbsUp } from "lucide-react";
import type { PropositionVue } from "@shared/agent";
import CarteRetenir from "@/components/regles/CarteRetenir";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { PostsLinkedin } from "./ChiffresLinkedin";
import { cleErreurConstat, constatsApi, estDejaRetenu, useCeQuiMarche, type Constat } from "@/lib/atelier-v2";

const pct = (x: number, langue: string) => `${(Math.round(x * 1000) / 10).toLocaleString(langue)} %`;

function LigneConstat({ c, projetId }: { c: Constat; projetId: number }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [occupe, setOccupe] = useState(false);
  const { toast } = useToast();
  const [erreur, setErreur] = useState<ReturnType<typeof cleErreurConstat> | null>(null);
  const relire = () => qc.invalidateQueries({ queryKey: ["/api/atelier-v2/ce-qui-marche"] });
  // « Oui » : la règle à retenir s'affiche à la place du constat (avant, elle partait en haut de la
  // section et la ligne restait, comme si rien ne s'était passé). Une fois répondu, le constat est rangé.
  const [proposition, setProposition] = useState<PropositionVue | null>(null);
  const titre = c.groupe.dimension === "format"
    ? t(`atelierV2.ceQuiMarche.groupes.format.${c.groupe.valeur}`, { defaultValue: c.groupe.valeur })
    : t(`atelierV2.ceQuiMarche.groupes.${c.groupe.dimension}`, { valeur: c.groupe.valeur });
  const comparaison = c.comparaison
    ? t("atelierV2.ceQuiMarche.contre", { taux: pct(c.comparaison.engagement, i18n.language), libelle: t(`atelierV2.ceQuiMarche.courts.${c.comparaison.libelle}`, { defaultValue: c.comparaison.libelle }) })
    : t("atelierV2.ceQuiMarche.moyenne", { taux: pct(c.moyenne, i18n.language) });
  const agir = async (f: () => Promise<unknown>) => {
    setOccupe(true); setErreur(null);
    try { await f(); } catch (e: any) { setErreur(cleErreurConstat(String(e?.message ?? ""))); } finally { setOccupe(false); }
  };
  // Déjà retenu (aujourd'hui ou avant, même dit autrement) : c'est fait, la ligne part.
  const retenir = () => agir(async () => {
    const r = await constatsApi.retenir(projetId, c.cle);
    if (!estDejaRetenu(r)) return setProposition(r);
    toast({ title: t("atelierV2.ceQuiMarche.dejaRetenu") });
    await relire();
  });
  const Icone = c.sens === "suivre" ? ThumbsUp : ThumbsDown;
  if (proposition) {
    return (
      <li className="border-t border-border/60 py-3 first:border-t-0">
        <CarteRetenir proposition={proposition} onFini={() => {
          constatsApi.masquer(projetId, c.cle).catch(() => {}).finally(relire);
        }} />
      </li>
    );
  }
  return (
    <li className="border-t border-border/60 py-3 first:border-t-0">
      <p className="flex gap-2 text-[14px] font-semibold text-foreground">
        <Icone className={c.sens === "suivre" ? "mt-0.5 h-4 w-4 shrink-0 text-[color:var(--cle-texte)]" : "mt-0.5 h-4 w-4 shrink-0 text-[color:var(--urgent-texte)]"} aria-hidden="true" />
        {titre}
      </p>
      <p className="mt-0.5 pl-6 text-[12px] text-muted-foreground">
        {t("atelierV2.ceQuiMarche.detail", { count: c.n, taux: pct(c.engagement, i18n.language) })}, {comparaison}
      </p>
      <p className="mt-1 pl-6 text-[12px] text-muted-foreground">{t("atelierV2.ceQuiMarche.retenir")}</p>
      <div className="flex items-center gap-1 pl-4 text-[12px]">
        <button type="button" disabled={occupe} onClick={retenir}
          className="min-h-[44px] rounded-full px-3 font-semibold text-[var(--v2-vert)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
          {t("atelierV2.ceQuiMarche.oui")}
        </button>
        <button type="button" disabled={occupe} onClick={() => agir(async () => { await constatsApi.masquer(projetId, c.cle); await relire(); })}
          className="min-h-[44px] rounded-full px-3 text-muted-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
          {t("atelierV2.ceQuiMarche.pasMaintenant")}
        </button>
      </div>
      {erreur && <p className="pl-6 text-[12px] text-destructive">{t(`atelierV2.ceQuiMarche.${erreur}`)}</p>}
    </li>
  );
}

export function CeQuiMarche({ projet }: { projet: number | "tout" }) {
  const { t } = useTranslation();
  const { data, isLoading, isLoadingError: isError } = useCeQuiMarche(projet);
  const [comprendre, setComprendre] = useState(false);
  const blocs = data?.blocs ?? [];
  return (
    <section id="ce-qui-marche" aria-labelledby="titre-ce-qui-marche" className="scroll-mt-4 rounded-2xl border border-border bg-card p-4">
      <h2 id="titre-ce-qui-marche" className="flex items-baseline justify-between font-intertitre text-[21px]">
        {t("atelierV2.ceQuiMarche.titre")}<span className="font-sans text-[12px] text-muted-foreground">{t("atelierV2.ceQuiMarche.periode")}</span>
      </h2>
      {isLoading ? <Skeleton className="mt-3 h-20 w-full" />
        : isError ? <p className="mt-3 text-[13px] text-muted-foreground">{t("atelierV2.ceQuiMarche.erreur")}</p>
        : blocs.length === 0 ? <p className="mt-3 text-[13px] text-muted-foreground">{t("atelierV2.ceQuiMarche.rien")}</p>
        : blocs.map((b) => (
          <div key={b.projectId} className="mt-3">
            {(projet === "tout" && blocs.length > 1) && <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{b.nom}</h3>}
            {b.etat.statut === "ok" ? (
              <ul>{b.etat.constats.map((c) => <LigneConstat key={c.cle} c={c} projetId={b.projectId} />)}</ul>
            ) : (
              <p className="text-[13px] text-muted-foreground">
                {b.etat.statut === "pas_assez" ? t("atelierV2.ceQuiMarche.pasAssez", { count: b.etat.mesures })
                  : b.etat.statut === "rien_de_net" ? t("atelierV2.ceQuiMarche.rienDeNet", { count: b.etat.mesures })
                  : b.etat.statut === "illisible" ? t("atelierV2.ceQuiMarche.illisible") : t("atelierV2.ceQuiMarche.nonConnecte")}
              </p>
            )}
          </div>
        ))}
      <PostsLinkedin projet={projet} />
      <button type="button" onClick={() => setComprendre((v) => !v)} aria-expanded={comprendre}
        className="mt-3 flex min-h-[44px] items-center gap-1 text-[13px] font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
        {t("atelierV2.ceQuiMarche.comprendre")}
        <ChevronDown className={comprendre ? "h-4 w-4 rotate-180" : "h-4 w-4"} aria-hidden="true" />
      </button>
      {comprendre && (
        <ul className="space-y-2 text-[12px] leading-snug text-muted-foreground">
          {(["engagement", "constats", "abonnes", "publies", "linkedin", "source"] as const).map((k) => <li key={k}>{t(`atelierV2.ceQuiMarche.definitions.${k}`)}</li>)}
        </ul>
      )}
    </section>
  );
}
