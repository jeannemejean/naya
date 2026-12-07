// Accueil v2 : les trois cartes de chiffres choisies. Un clic ouvre le catalogue : trois familles, la
// plateforme favorite. Le choix est enregistré dans les préférences (PATCH /api/preferences).
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { CLE_ACCUEIL } from "@/lib/accueil";
import { useAtelierV2Actif } from "@/lib/atelier-v2";
import { Link } from "wouter";
import type { Carte, ChoixAccueil, CleCarte, EntreeCatalogue, FavoriAccueil, FamilleCarte } from "@shared/accueil";
import { cn } from "@/lib/utils";

const FOND: Record<Carte["teinte"], string> = { rose: "bg-[var(--v2-rose)]", sauge: "bg-[var(--v2-sauge)]", sable: "bg-[var(--v2-sable)]" };
const FAMILLES: FamilleCarte[] = ["reseaux", "fonctionnement", "prospection"];

export function CartesChiffres({ cartes, catalogue, favoris, choix }: {
  cartes: Carte[]; catalogue: EntreeCatalogue[]; favoris: FavoriAccueil[]; choix: ChoixAccueil | null;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [ouvert, setOuvert] = useState<number | null>(null);
  const [erreur, setErreur] = useState(false);
  const atelierV2 = useAtelierV2Actif();
  if (cartes.length === 0) return null;
  const actuelles = cartes.map((c) => c.cle);

  const enregistrer = async (suivant: ChoixAccueil) => {
    setErreur(false);
    try {
      await apiRequest("PATCH", "/api/preferences", { accueil: suivant });
      qc.invalidateQueries({ queryKey: CLE_ACCUEIL });
    } catch { setErreur(true); }
  };
  const choisir = (cle: CleCarte) => {
    if (ouvert == null) return;
    const suivantes = [...actuelles];
    const deja = suivantes.indexOf(cle);
    if (deja >= 0) suivantes[deja] = suivantes[ouvert];
    suivantes[ouvert] = cle;
    if (suivantes.length === 3) void enregistrer({ cartes: suivantes, favori: choix?.favori ?? null });
    setOuvert(null);
  };
  const changerFavori = (valeur: string) => {
    const [projectId, reseau] = valeur.split("|");
    if (actuelles.length === 3) void enregistrer({ cartes: actuelles, favori: { projectId: Number(projectId), reseau } });
  };

  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {cartes.map((c, i) => (
          <button key={c.cle} type="button" onClick={() => setOuvert(i)} aria-label={t("accueilV2.cartes.modifier", { libelle: c.libelle })}
            className={cn("min-w-0 rounded-2xl p-3 text-left sm:p-4 text-[#22273A] transition-shadow hover:shadow-cocon focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--v2-vert)]", FOND[c.teinte])}>
            <p className="text-[11px] leading-tight text-[#4B5269] sm:text-[12px]">{c.libelle}</p>
            <p className="mt-1 truncate font-intertitre text-[24px] leading-tight sm:text-[32px]">{c.valeur}</p>
            {c.evolution && <p className="mt-1 text-[11px] leading-tight text-[#4B5269] sm:text-[12px]">{c.evolution}</p>}
          </button>
        ))}
      </div>
      {erreur && <p className="mt-2 text-[13px] text-destructive">{t("accueilV2.erreur")}</p>}
      <Sheet open={ouvert != null} onOpenChange={(o) => { if (!o) setOuvert(null); }}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader><SheetTitle className="font-intertitre text-[22px]">{t("accueilV2.cartes.titre")}</SheetTitle></SheetHeader>
          {favoris.length > 0 && (
            <label className="mt-4 block text-[14px]">
              <span className="text-muted-foreground">{t("accueilV2.cartes.favori")}</span>
              <select className="mt-1 w-full rounded-md border border-border bg-card px-2 py-2 text-[14px]"
                value={choix?.favori ? `${choix.favori.projectId}|${choix.favori.reseau}` : ""} onChange={(e) => changerFavori(e.target.value)}>
                {favoris.flatMap((f) => f.reseaux.map((r) => <option key={`${f.projectId}|${r}`} value={`${f.projectId}|${r}`}>{f.nom} · {r}</option>))}
              </select>
            </label>
          )}
          {FAMILLES.map((fam) => {
            const entrees = catalogue.filter((c) => c.famille === fam);
            if (entrees.length === 0) return null;
            return (
              <section key={fam} className="mt-5">
                <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{t(`accueilV2.cartes.familles.${fam}`)}</h3>
                <div className="mt-2 grid gap-2">
                  {entrees.map((e) => {
                    const pris = ouvert != null && actuelles[ouvert] === e.cle;
                    return (
                      <Button key={e.cle} variant={pris ? "default" : "outline"} className="justify-start" onClick={() => choisir(e.cle)}>
                        {e.libelle}
                      </Button>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {/* Atelier v2 : les explications des chiffres vivent dans « Ce qui marche ». */}
          {atelierV2 && (
            <Link href="/atelier#ce-qui-marche" className="mt-6 inline-flex min-h-[44px] items-center text-[14px] font-semibold text-foreground underline underline-offset-4">
              {t("atelierV2.accueilComprendre")}
            </Link>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
