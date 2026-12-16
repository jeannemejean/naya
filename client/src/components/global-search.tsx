// « Rechercher » (⌘K) : le serveur fouille tout ce qui est à elle, accents ou pas, et un clic ouvre
// l'élément lui-même (la tâche dans sa fiche, le post dans l'atelier, le prospect dans sa campagne).
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarDays, CheckSquare, FileText, Folder, Loader2, MessageCircle, Package, Search, Send, StickyNote, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocation } from "wouter";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { jourAffiche } from "@/lib/date-affichee";
import { fetchJson } from "@/lib/fetchJson";
import { cleResultat, grouper, voisin, type ResultatRecherche, type TypeResultat } from "@/lib/recherche-globale";
import { cn } from "@/lib/utils";
import { estAgenda, useActionsTaches, type TacheJour } from "@/pages/aujourdhui/useActionsTaches";

const ICONES: Record<TypeResultat, typeof Search> = {
  tache: CheckSquare, contenu: FileText, prospect: Users, reponse: MessageCircle, note: StickyNote, livrable: Package, projet: Folder, campagne: Send,
};
/** Le temps de finir le mot : une recherche par pause de frappe, pas par lettre. */
const ATTENTE_MS = 220;

export default function GlobalSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t, i18n } = useTranslation();
  const [, naviguer] = useLocation();
  const { ouvrir, panneau } = useActionsTaches();
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const [type, setType] = useState<TypeResultat | null>(null);
  const [index, setIndex] = useState(-1);
  const [deplie, setDeplie] = useState<string | null>(null);

  useEffect(() => { if (open) { setSaisie(""); setQ(""); setType(null); setIndex(-1); setDeplie(null); } }, [open]);
  useEffect(() => {
    const minuteur = setTimeout(() => setQ(saisie.trim()), ATTENTE_MS);
    return () => clearTimeout(minuteur);
  }, [saisie]);
  useEffect(() => { setIndex(-1); setDeplie(null); }, [q, type]);

  const { data, isFetching, isError, refetch } = useQuery<{ resultats: ResultatRecherche[] }>({
    queryKey: ["/api/recherche", q],
    queryFn: () => fetchJson(`/api/recherche?q=${encodeURIComponent(q)}`),
    enabled: open && q.length >= 2, placeholderData: keepPreviousData, staleTime: 15_000, throwOnError: false,
  });
  const resultats = q.length >= 2 ? data?.resultats ?? [] : [];
  const tous = useMemo(() => grouper(resultats), [resultats]);
  const groupes = useMemo(() => grouper(resultats, tous.some((g) => g.type === type) ? type : null), [resultats, tous, type]);
  const plats = useMemo(() => groupes.flatMap((g) => g.resultats), [groupes]);
  const enAttente = saisie.trim() !== q || isFetching;

  useEffect(() => {
    if (index >= 0) document.getElementById(`recherche-${index}`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const choisir = (r: ResultatRecherche) => {
    if (!r.tache && !r.url) { setDeplie((d) => (d === cleResultat(r) ? null : cleResultat(r))); return; }
    onOpenChange(false);
    if (r.tache) {
      const tache = r.tache as unknown as TacheJour;
      // Un événement d'agenda n'a pas de fiche : on montre son jour.
      if (estAgenda(tache)) naviguer(tache.scheduledDate ? `/planning?date=${tache.scheduledDate}` : "/planning");
      else ouvrir(tache);
    } else naviguer(r.url!);
  };
  const clavier = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => voisin(i, plats.length, e.key === "ArrowDown" ? 1 : -1)); }
    else if (e.key === "Enter" && plats.length > 0 && !enAttente) { e.preventDefault(); choisir(plats[Math.max(0, index)]); }
  };

  const ligneInfo = (r: ResultatRecherche) => [
    r.jour ? `${jourAffiche(r.jour, i18n.language)}${r.heure ? `, ${r.heure}` : ""}` : null,
    r.fait ? t(r.type === "contenu" ? "globalSearch.publie" : "globalSearch.faite") : null,
    r.projet,
  ].filter(Boolean).join(" · ");

  let rang = -1;
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="top-4 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] max-w-2xl translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:top-[10vh] sm:max-h-[76vh]" data-testid="global-search-dialog">
          <DialogHeader className="px-5 pb-3 pt-5 sm:px-6">
            <DialogTitle className="text-left">{t("globalSearch.title")}</DialogTitle>
            <DialogDescription className="sr-only">{t("globalSearch.searchEverythingDescription")}</DialogDescription>
          </DialogHeader>
          <div className="px-5 pb-3 sm:px-6">
            <div className="relative">
              {enAttente && saisie.trim().length >= 2
                ? <Loader2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />
                : <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />}
              <Input
                value={saisie} onChange={(e) => setSaisie(e.target.value)} onKeyDown={clavier} autoFocus
                placeholder={t("globalSearch.placeholder")} aria-label={t("globalSearch.placeholder")}
                role="combobox" aria-expanded={plats.length > 0} aria-controls="recherche-liste" aria-activedescendant={index >= 0 ? `recherche-${index}` : undefined}
                className="h-11 pl-10 text-base sm:text-sm" data-testid="search-input"
              />
            </div>
            {tous.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                {[null, ...tous.map((g) => g.type)].map((x) => (
                  <Button key={x ?? "tout"} type="button" size="sm" variant={type === x ? "default" : "outline"} aria-pressed={type === x} onClick={() => setType(x)} className="min-h-[36px] shrink-0">
                    {x ? t(`globalSearch.types.${x}`) : t("common.all")}
                  </Button>
                ))}
              </div>
            )}
          </div>

          <div className="min-h-[180px] flex-1 overflow-y-auto border-t border-border px-3 py-3 sm:px-4" aria-busy={enAttente}>
            {isError && q.length >= 2 ? (
              <div className="px-3 py-10 text-center">
                <p className="text-sm text-foreground">{t("globalSearch.erreur")}</p>
                <Button variant="outline" size="sm" className="mt-3 min-h-[44px]" onClick={() => void refetch()}>{t("common.retry")}</Button>
              </div>
            ) : q.length < 2 ? (
              <p className="px-3 py-10 text-center text-sm text-muted-foreground">{t("globalSearch.searchEverythingDescription")}</p>
            ) : plats.length === 0 ? (
              !enAttente && (
                <div className="px-3 py-10 text-center">
                  <p className="text-sm text-foreground">{t("globalSearch.noResults", { q })}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{t("globalSearch.tryDifferent")}</p>
                </div>
              )
            ) : (
              <div id="recherche-liste" role="listbox" aria-label={t("globalSearch.title")} className="space-y-4 [&[role=listbox]]:!bg-transparent">
                {groupes.map((g) => {
                  const Icone = ICONES[g.type];
                  return (
                    <div key={g.type} role="group" aria-label={t(`globalSearch.types.${g.type}`)}>
                      <p className="px-3 pb-1 text-[12px] font-medium text-muted-foreground">{t(`globalSearch.types.${g.type}`)}</p>
                      {g.resultats.map((r) => {
                        const i = ++rang;
                        const info = ligneInfo(r), cle = cleResultat(r);
                        return (
                          <div key={cle} id={`recherche-${i}`} role="option" aria-selected={i === index} onClick={() => choisir(r)} onMouseMove={() => { if (index !== i) setIndex(i); }}
                            data-testid={`search-result-${r.type}`}
                            className={cn("flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg px-3 py-2", i === index && "bg-muted")}>
                            <Icone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                              <p className={cn("text-sm text-foreground", deplie === cle ? "whitespace-pre-wrap break-words" : "line-clamp-2", r.fait && r.type === "tache" && "text-muted-foreground line-through")}>
                                {deplie === cle ? r.texte || r.titre : r.titre || t("globalSearch.sansTitre")}
                              </p>
                              {r.extrait && deplie !== cle && <p className="mt-0.5 line-clamp-1 text-[13px] text-muted-foreground">{r.extrait}</p>}
                              {info && <p className="mt-0.5 flex items-center gap-1 text-[12px] text-muted-foreground">{r.jour && <CalendarDays className="h-3 w-3 shrink-0" aria-hidden="true" />}<span className="truncate">{info}</span></p>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {panneau}
    </>
  );
}
