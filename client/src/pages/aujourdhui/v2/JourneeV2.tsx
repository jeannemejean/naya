// Accueil v2 : la journée, liste unique. Chaque ligne : la case, l'heure, le titre, sa raison en gris
// et, quand il existe, son geste direct. Les urgences en rose, les publications de Naya en grisé.
import { Fragment } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import type { LigneNaya } from "@shared/accueil";
import type { TacheJour } from "../useActionsTaches";
import { motDe, type ElementJournee } from "./journee";
import { useAquarelle } from "@/lib/aquarelle";
import { cn } from "@/lib/utils";

export function JourneeV2({ elements, etat = "pret", enAttente, onCocher, onOuvrir, estOuvrable, onLigne }: {
  elements: ElementJournee[]; etat?: "chargement" | "erreur" | "pret"; enAttente: number;
  onCocher: (t: TacheJour) => void; onOuvrir: (t: TacheJour) => void; estOuvrable: (t: TacheJour) => boolean;
  onLigne: (l: LigneNaya) => void;
}) {
  const { t } = useTranslation();
  const [, naviguer] = useLocation();
  const aquarelle = useAquarelle();
  // Les urgences viennent déjà en tête de la liste ; le style leur donne un titre.
  const urgents = aquarelle ? elements.filter((e) => e.urgent && !e.fait) : [];
  const groupes = urgents.length === 0 ? [{ titre: null, lignes: elements }]
    : [{ titre: "aquarelle.premier", lignes: urgents }, { titre: "aquarelle.ensuite", lignes: elements.slice(urgents.length) }].filter((g) => g.lignes.length > 0);
  const geste = (e: ElementJournee) => {
    if (e.action === "naya" && e.ligne) return onLigne(e.ligne);
    if (!e.tache) return;
    if (estOuvrable(e.tache)) return onOuvrir(e.tache);
    if (e.action === "relancer") naviguer(`/outreach${e.tache.leadId ? `?lead=${e.tache.leadId}` : ""}`);
  };
  return (
    <section aria-label={t("accueilV2.journee")} className={cn("overflow-hidden bg-card", aquarelle ? "rounded-carte px-6 py-3 shadow-cocon" : "rounded-2xl border border-border px-4 sm:px-5")}>
      {etat === "chargement" && elements.length === 0 && (
        <div aria-busy="true" aria-label={t("accueilV2.chargement")} className="space-y-4 py-5">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-6 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />)}
        </div>
      )}
      {etat === "erreur" && elements.length === 0 && <p className="py-6 text-[15px] text-muted-foreground">{t("accueil.fil.erreur")}</p>}
      {etat === "pret" && elements.length === 0 && <p className="py-6 text-[15px] text-muted-foreground">{t("accueilV2.rien")}</p>}
      {groupes.map((g) => (
      <Fragment key={g.titre ?? "tout"}>
      {g.titre && <h2 className="pb-1 pt-3 text-[18px] font-semibold">{t(g.titre)}</h2>}
      <ul>
        {g.lignes.map((e) => (
          <li key={e.cle}
            className={cn("flex items-center gap-3 border-t border-border/60 py-3 first:border-t-0", aquarelle && "min-h-[68px]",
              !aquarelle && e.urgent && !e.fait && "-mx-4 border-l-[3px] border-l-[color:var(--urgent-trait)] bg-[var(--urgent-fond)] px-4 sm:-mx-5 sm:px-5",
              e.genre === "publication" && !aquarelle && "opacity-60")}>
            {e.genre === "tache" && e.tache ? (
              // Zone de 44 px pour le doigt, cercle de 20 px à l'œil ; contour visible au clavier.
              <button type="button" onClick={() => onCocher(e.tache!)} aria-pressed={e.fait}
                aria-label={t(e.fait ? "accueilV2.decocher" : "accueilV2.cocher", { titre: e.titre })}
                className="group -m-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]">
                <span className={cn("flex items-center justify-center rounded-full", aquarelle ? "h-[25px] w-[25px] border-2" : "h-5 w-5 border",
                  e.fait ? "border-[color:var(--succes)] bg-[var(--succes)] text-[color:var(--succes-texte)]" : "border-[color:var(--case-contour)] group-hover:border-[var(--v2-vert)]")}>
                  {e.fait && <Check className="h-3 w-3" aria-hidden="true" />}
                </span>
              </button>
            ) : /* ni case ni heure : au téléphone, la colonne vide écrasait le texte */ <span className="hidden h-5 w-5 shrink-0 sm:block" aria-hidden="true" />}
            <span className={cn("w-11 shrink-0 tabular-nums", aquarelle ? "text-[15px] font-medium" : "text-[13px]", " text-muted-foreground", !e.heure && e.genre !== "tache" && "hidden sm:block")}>{e.heure ?? ""}</span>
            <div className="min-w-0 flex-1">
              {e.urgent && !e.fait && <span className={cn("mr-2 text-[color:var(--urgent-texte)]", aquarelle ? "text-[14px] font-semibold" : "text-[10px] font-bold uppercase tracking-wide")}>{t("accueilV2.urgent")}</span>}
              {e.tache && e.genre === "tache" && estOuvrable(e.tache) ? (
                // Toute tâche ouvrable s'ouvre depuis l'accueil (déposer un livrable, voir le détail).
                <button type="button" onClick={() => onOuvrir(e.tache!)}
                  className={cn("rounded-sm text-left text-[15px] text-foreground hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]", aquarelle && "text-[16px] font-medium", e.fait && "text-muted-foreground line-through")}>
                  {e.titre}
                </button>
              ) : (
                <span className={cn("text-[15px] text-foreground", aquarelle && "text-[16px] font-medium", e.fait && "text-muted-foreground line-through")}>{e.titre}</span>
              )}
              {e.cleDuJour && !e.fait && <span className={cn("ml-2 rounded-full bg-[var(--v2-sauge)] px-2 py-0.5 text-[color:var(--cle-texte)]", aquarelle ? "text-[14px]" : "text-[11px]")}>{t("accueilV2.cle")}</span>}
              {e.raison && <p className={cn("text-muted-foreground", aquarelle ? "text-[14px]" : "truncate text-[12px]")}>{e.raison}</p>}
            </div>
            {e.genre === "publication" && <span className={cn("shrink-0 rounded-full bg-[var(--v2-sauge)] px-2 py-0.5 text-[color:var(--cle-texte)]", aquarelle ? "text-[14px]" : "text-[11px]")}>{t("accueilV2.auto")}</span>}
            {e.action && !e.fait && (
              <button type="button" onClick={() => geste(e)}
                className={cn("shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)] focus-visible:ring-offset-2",
                  aquarelle ? "min-h-[44px] min-w-[106px] px-[18px] text-[15px] font-semibold" : "bg-[var(--v2-vert)] px-3 py-1 text-[12px] text-white hover:opacity-90",
                  aquarelle && (e.urgent ? "bg-primary text-primary-foreground hover:bg-[var(--primaire-survol)]" : "border-[1.5px] border-[color:var(--contour)] hover:bg-accent"))}>
                {t(`accueilV2.actions.${motDe(e)}`)}
              </button>
            )}
          </li>
        ))}
      </ul>
      </Fragment>
      ))}
      {enAttente > 0 && (
        <p className="border-t border-border py-3 text-[14px] text-muted-foreground">
          {t("accueil.fil.enAttente", { count: enAttente })}{" "}
          <Link href="/semaine" className="font-semibold text-foreground underline underline-offset-4">{t("accueil.fil.voirSemaine")}</Link>
        </p>
      )}
    </section>
  );
}
