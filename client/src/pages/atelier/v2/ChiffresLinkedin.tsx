// Les chiffres de chaque post LinkedIn (spec 2026-12-28-chiffres-linkedin) : la liste sous « Ce qui
// marche », et la ligne d'une carte publiée. Un chiffre absent se dit « non donné », jamais zéro.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { METRIQUES_LINKEDIN, VUES_MIN_LINKEDIN, type ChiffresPostLinkedin, type CompteLinkedin, type PostLinkedin } from "@shared/chiffres-linkedin";
import { Skeleton } from "@/components/ui/skeleton";
import { useChiffresLinkedin } from "@/lib/atelier-v2";

const VISIBLES = 3;
const BASE = "atelierV2.ceQuiMarche.linkedin";

/** « 268 vues », « 1 commentaire » : le nombre à la française, l'accord d'après sa valeur. */
function useCompter() {
  const { t, i18n } = useTranslation();
  return (cle: "vues" | "moyenne" | (typeof METRIQUES_LINKEDIN)[number], n: number) => t(`${BASE}.${cle}`, { count: n, n: n.toLocaleString(i18n.language) });
}

/** Sur la carte d'un post publié : « 268 vues, 202 personnes (ta moyenne : 153 vues) ». */
export function ChiffresPost({ chiffres: c }: { chiffres: ChiffresPostLinkedin }) {
  const { t } = useTranslation();
  const compter = useCompter();
  const lus = c.vues == null ? "" : [compter("vues", c.vues), ...(c.personnes != null ? [compter("personnes", c.personnes)] : [])].join(", ");
  return (
    <p className="mt-2 text-[12px] leading-snug text-foreground" data-testid="chiffres-linkedin">
      {c.vues == null ? t(`${BASE}.carteNonDonnee`)
        : c.moyenne == null ? t(`${BASE}.carteSansMoyenne`, { chiffres: lus })
        : t(`${BASE}.carte`, { chiffres: lus, moyenne: compter("vues", c.moyenne) })}
    </p>
  );
}

function LignePost({ p, compte }: { p: PostLinkedin; compte: CompteLinkedin }) {
  const { t, i18n } = useTranslation();
  const compter = useCompter();
  const dire = (m: (typeof METRIQUES_LINKEDIN)[number]) => (p[m] == null ? t(`${BASE}.absents.${m}`) : compter(m, p[m]!));
  const [personnes, ...autres] = METRIQUES_LINKEDIN.map((m) => (compte.nonDonnes.includes(m) ? null : dire(m)));
  const details = autres.filter(Boolean).join(" · ");
  // Un compte entier trop peu vu le dit une fois, au-dessus : pas de mention à chaque post.
  const compteTropPeuVu = compte.moyenne != null && compte.moyenne < VUES_MIN_LINKEDIN;
  const lecture = !p.lecture || p.lecture === "proche" || (p.lecture === "trop_peu_vu" && compteTropPeuVu) ? null : t(`${BASE}.lectures.${p.lecture}`);
  const titre = p.titre || t(`${BASE}.sansTitre`);
  return (
    <li className="border-t border-border/60 py-2.5 first:border-t-0">
      <p className="text-[12px] text-muted-foreground">
        {new Date(p.publieLe).toLocaleDateString(i18n.language, { day: "numeric", month: "short", timeZone: "Europe/Paris" })}
      </p>
      <p className="mt-0.5 line-clamp-2 text-[14px] leading-snug text-foreground">
        {p.url ? (
          <a href={p.url} target="_blank" rel="noopener noreferrer"
            className="underline decoration-border underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">{titre}</a>
        ) : titre}
      </p>
      <p className="mt-1 text-[13px] text-foreground">
        <span className="font-semibold">{p.vues == null ? t(`${BASE}.absents.vues`) : compter("vues", p.vues)}</span>
        {personnes && ` · ${personnes}`}
      </p>
      {lecture && <p className="text-[12px] text-foreground">{lecture}</p>}
      {details && <p className="text-[12px] text-muted-foreground">{details}</p>}
    </li>
  );
}

function Compte({ c }: { c: CompteLinkedin }) {
  const { t, i18n } = useTranslation();
  const compter = useCompter();
  const [tout, setTout] = useState(false);
  const reste = c.posts.length - VISIBLES;
  const liste = new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(c.nonDonnes.map((m) => t(`${BASE}.noms.${m}`)));
  return (
    <div className="mt-3">
      <h4 className="text-[14px] font-semibold text-foreground">{c.nom}</h4>
      {c.statut !== "ok" ? (
        <p className="text-[13px] text-muted-foreground">{t(c.statut === "illisible" ? "atelierV2.ceQuiMarche.illisible" : `${BASE}.absent`)}</p>
      ) : (
        <>
          <p className="text-[12px] text-muted-foreground">
            {c.moyenne == null ? t(`${BASE}.sansMoyenne`) : compter("moyenne", c.moyenne)}
            {c.moyenne != null && c.moyenne < VUES_MIN_LINKEDIN && ` ${t(`${BASE}.peuVu`, { min: VUES_MIN_LINKEDIN })}`}
          </p>
          {c.nonDonnes.length > 0 && <p className="text-[12px] text-muted-foreground">{t(`${BASE}.nonDonnes`, { liste })}</p>}
          {c.posts.length === 0 ? <p className="mt-1 text-[13px] text-muted-foreground">{t(`${BASE}.aucunPost`)}</p>
            : <ul className="mt-1">{(tout ? c.posts : c.posts.slice(0, VISIBLES)).map((p) => <LignePost key={p.cle} p={p} compte={c} />)}</ul>}
          {reste > 0 && (
            <button type="button" onClick={() => setTout((v) => !v)} aria-expanded={tout}
              className="min-h-[44px] text-left text-[13px] font-semibold text-[var(--v2-vert)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
              {tout ? t(`${BASE}.replier`) : t(`${BASE}.voirAutres`, { count: reste })}
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function PostsLinkedin({ projet }: { projet: number | "tout" }) {
  const { t } = useTranslation();
  const { data, isLoading, isLoadingError } = useChiffresLinkedin(projet);
  if (isLoading) return <Skeleton className="mt-4 h-16 w-full" />;
  if (!isLoadingError && !data?.comptes.length) return null;
  return (
    <div className="mt-4 border-t border-border pt-3">
      <h3 className="font-intertitre text-[17px] text-foreground">{t(`${BASE}.titre`)}</h3>
      {isLoadingError ? <p className="mt-1 text-[13px] text-muted-foreground">{t(`${BASE}.erreur`)}</p>
        : data!.comptes.map((c) => <Compte key={c.cle} c={c} />)}
    </div>
  );
}
