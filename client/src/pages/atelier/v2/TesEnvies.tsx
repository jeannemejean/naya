// Atelier v2 : « Tes envies ». Une envie → Naya propose un essai (3 semaines, 1 par semaine, dans le
// budget) → Lancer / Annuler. À la fin, le bilan chiffré → Garder / Adapter / Arrêter. Rien sans clic.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { PropositionVue } from "@shared/agent";
import CarteRetenir from "@/components/regles/CarteRetenir";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CLE_ESSAIS, essaisApi, useEssais, type Essai } from "@/lib/atelier-v2";
import { estCleAtelier } from "../api";
import { nomReseau } from "./CarteBoard";
import { semaineDeLEssai, semaineSansPlace } from "@shared/essais";

type Projet = { id: number; nom: string; budget: { habituel: number; max: number } | null };
const pct = (x: number | null, langue: string) => (x == null ? "—" : `${(Math.round(x * 1000) / 10).toLocaleString(langue)} %`);
const aujourdhui = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

function CarteProposee({ e, projet, mesurable }: { e: Essai; projet: Projet | undefined; mesurable: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [consigne, setConsigne] = useState(e.consigne);
  const [reseau, setReseau] = useState(e.reseau);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const agir = async (f: () => Promise<unknown>) => {
    setOccupe(true); setErreur(null);
    try { await f(); await qc.invalidateQueries({ queryKey: CLE_ESSAIS }); }
    catch (x: any) { setErreur(x?.message === "essai_en_cours" ? t("atelierV2.envies.dejaEnCours") : t("atelierV2.envies.erreurAction")); }
    finally { setOccupe(false); }
  };
  const lancer = () => agir(async () => {
    if (consigne.trim() !== e.consigne || reseau !== e.reseau) await essaisApi.modifier(e.id, { consigne: consigne.trim(), reseau });
    await essaisApi.lancer(e.id);
    await qc.invalidateQueries({ predicate: (q) => estCleAtelier(q.queryKey) });
  });
  const b = projet?.budget;
  return (
    <div className="mt-3 rounded-xl border border-[var(--v2-rose)] bg-[color:var(--fond-envie)] p-3 text-[13px]">
      <p className="font-semibold text-foreground">{t("atelierV2.envies.carte", { titre: e.titre, reseau: nomReseau(reseau) })}</p>
      {b && <p className="mt-1 text-muted-foreground">{b.max > b.habituel ? t("atelierV2.envies.budget", { max: b.max, habituel: b.habituel }) : t("atelierV2.envies.budgetEgal", { max: b.max })}</p>}
      {!mesurable && <p className="mt-1 text-[color:var(--urgent-texte)]">{t("atelierV2.envies.sansChiffres")}</p>}
      <label className="mt-2 block">
        <span className="text-[12px] text-muted-foreground">{t("atelierV2.envies.consigne")}</span>
        <Textarea value={consigne} onChange={(x) => setConsigne(x.target.value)} maxLength={600} rows={3} className="mt-1 text-[13px]" />
      </label>
      <label className="mt-2 block">
        <span className="text-[12px] text-muted-foreground">{t("atelierV2.envies.reseau")}</span>
        <select value={reseau} onChange={(x) => setReseau(x.target.value)} className="mt-1 block min-h-[44px] w-full rounded-md border border-border bg-card px-2 text-[13px]">
          {Array.from(new Set([e.reseau, "instagram", "tiktok", "linkedin"])).map((r) => <option key={r} value={r}>{nomReseau(r)}</option>)}
        </select>
      </label>
      <div className="mt-3 flex gap-2">
        <Button size="sm" disabled={occupe || !consigne.trim()} onClick={lancer} className="min-h-[44px] bg-[var(--v2-vert)] text-white">{t("atelierV2.envies.lancer")}</Button>
        <Button size="sm" variant="ghost" disabled={occupe} onClick={() => agir(() => essaisApi.annuler(e.id))} className="min-h-[44px]">{t("atelierV2.envies.annuler")}</Button>
      </div>
      {erreur && <p className="mt-1 text-[12px] text-destructive">{erreur}</p>}
    </div>
  );
}

function CarteBilan({ e, onPropose }: { e: Essai; onPropose: (p: PropositionVue) => void }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [adapter, setAdapter] = useState(false);
  const [consigne, setConsigne] = useState(e.consigne);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState(false);
  const b = e.bilan;
  const decider = async (choix: "garder" | "adapter" | "arreter") => {
    setOccupe(true); setErreur(false);
    try {
      const r = await essaisApi.bilan(e.id, choix, choix === "adapter" ? consigne.trim() : undefined);
      if (r.proposition) onPropose(r.proposition);
      await qc.invalidateQueries({ queryKey: CLE_ESSAIS });
    } catch { setErreur(true); } finally { setOccupe(false); }
  };
  return (
    <div className="mt-3 rounded-xl border border-border bg-[var(--v2-sable)] p-3 text-[13px]">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-[color:var(--chiffre-doux)]">{t("atelierV2.envies.bilanTitre")}</p>
      <p className="mt-1 font-semibold text-foreground">{e.titre}</p>
      {b && <p className="mt-1 text-foreground">{t(`atelierV2.envies.verdicts.${b.verdict}`, { essai: pct(b.engagement, i18n.language), moyenne: pct(b.moyenne, i18n.language), publies: b.publies, prevus: b.prevus })}</p>}
      {adapter ? (
        <>
          <label className="mt-2 block">
            <span className="text-[12px] text-muted-foreground">{t("atelierV2.envies.nouvelleConsigne")}</span>
            <Textarea value={consigne} onChange={(x) => setConsigne(x.target.value)} maxLength={600} rows={3} className="mt-1 text-[13px]" />
          </label>
          <div className="mt-2 flex gap-2">
            <Button size="sm" disabled={occupe || !consigne.trim()} onClick={() => decider("adapter")} className="min-h-[44px] bg-[var(--v2-vert)] text-white">{t("atelierV2.envies.relancer")}</Button>
            <Button size="sm" variant="ghost" onClick={() => setAdapter(false)} className="min-h-[44px]">{t("atelierV2.envies.annuler")}</Button>
          </div>
        </>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" disabled={occupe} onClick={() => decider("garder")} className="min-h-[44px] bg-[var(--v2-vert)] text-white">{t("atelierV2.envies.garder")}</Button>
          <Button size="sm" variant="outline" disabled={occupe} onClick={() => setAdapter(true)} className="min-h-[44px]">{t("atelierV2.envies.adapter")}</Button>
          <Button size="sm" variant="ghost" disabled={occupe} onClick={() => decider("arreter")} className="min-h-[44px]">{t("atelierV2.envies.arreter")}</Button>
        </div>
      )}
      {erreur && <p className="mt-1 text-[12px] text-destructive">{t("atelierV2.envies.erreurAction")}</p>}
    </div>
  );
}

export function TesEnvies({ projets, filtre }: { projets: Projet[]; filtre: number | "tout" }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const avecBudget = projets.filter((p) => p.budget);
  const actif = avecBudget.length > 0;
  const { data: essais = [] } = useEssais(actif);
  const [envie, setEnvie] = useState("");
  const [choixProjet, setChoixProjet] = useState<number | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState(false);
  const [mesurables, setMesurables] = useState<Record<number, boolean>>({});
  const [proposition, setProposition] = useState<PropositionVue | null>(null);
  const projetEnvie = choixProjet ?? (filtre !== "tout" && avecBudget.some((p) => p.id === filtre) ? filtre : avecBudget[0]?.id ?? null);
  const visibles = essais.filter((e) => filtre === "tout" || e.projectId === filtre);
  const jour = aujourdhui();

  const proposer = async () => {
    if (!projetEnvie || !envie.trim()) return;
    setEnvoi(true); setErreur(false);
    try {
      const r = await essaisApi.proposer(projetEnvie, envie.trim());
      setMesurables((m) => ({ ...m, [r.essai.id]: r.mesurable }));
      setEnvie("");
      await qc.invalidateQueries({ queryKey: CLE_ESSAIS });
    } catch { setErreur(true); } finally { setEnvoi(false); }
  };

  return (
    <section id="envies" aria-labelledby="titre-envies" className="scroll-mt-4 rounded-2xl border border-border bg-card p-4">
      <h2 id="titre-envies" className="font-intertitre text-[21px]">{t("atelierV2.envies.titre")}</h2>
      {!actif ? <p className="mt-2 text-[13px] text-muted-foreground">{t("atelierV2.envies.sansBudget")}</p> : (
        <>
          <Textarea value={envie} onChange={(x) => setEnvie(x.target.value)} maxLength={500} rows={2} placeholder={t("atelierV2.envies.placeholder")}
            aria-label={t("atelierV2.envies.placeholder")} className="mt-2 text-[14px]" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {avecBudget.length > 1 && (
              <label className="flex items-center gap-1 text-[12px] text-muted-foreground">
                {t("atelierV2.envies.pour")}
                <select value={projetEnvie ?? ""} onChange={(x) => setChoixProjet(Number(x.target.value))} className="min-h-[44px] rounded-md border border-border bg-card px-2 text-[13px] text-foreground">
                  {avecBudget.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
                </select>
              </label>
            )}
            <Button size="sm" disabled={envoi || !envie.trim()} onClick={proposer} className="ml-auto min-h-[44px] bg-[var(--v2-vert)] text-white">
              {envoi ? t("atelierV2.envies.enCoursDeFormulation") : t("atelierV2.envies.proposer")}
            </Button>
          </div>
          <p className="mt-1 text-[12px] text-muted-foreground">{t("atelierV2.envies.aide")}</p>
          {erreur && <p className="mt-1 text-[12px] text-destructive">{t("atelierV2.envies.erreur")}</p>}
          {proposition && <div className="mt-3"><CarteRetenir proposition={proposition} onFini={() => setProposition(null)} /></div>}
          {visibles.filter((e) => e.statut === "propose").map((e) => (
            <CarteProposee key={e.id} e={e} projet={projets.find((p) => p.id === e.projectId)} mesurable={mesurables[e.id] ?? ["instagram", "tiktok"].includes(e.reseau)} />
          ))}
          {visibles.filter((e) => e.statut === "bilan").map((e) => <CarteBilan key={e.id} e={e} onPropose={setProposition} />)}
          <ul className="mt-3 space-y-2">
            {visibles.filter((e) => e.statut === "en_cours").map((e) => {
              const n = semaineDeLEssai(e, jour);
              return (
                <li key={e.id} className="text-[13px]">
                  <span className="text-foreground">{e.titre}</span>{" "}
                  <span className="text-muted-foreground">· {n === 0
                    ? t("atelierV2.envies.aVenir", { jour: new Date(`${e.lundiDebut}T12:00:00Z`).toLocaleDateString(i18n.language, { day: "numeric", month: "long", timeZone: "UTC" }) })
                    : t("atelierV2.envies.enCours", { n, total: e.semaines })}</span>
                  {semaineSansPlace(e, e.postsPlaces ?? 0, jour) && <p className="text-[12px] text-[color:var(--urgent-texte)]">{t("atelierV2.envies.sansPlace")}</p>}
                </li>
              );
            })}
          </ul>
          {visibles.some((e) => e.statut === "garde" || e.statut === "arrete") && (
            <div className="mt-3">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{t("atelierV2.envies.termines")}</p>
              <ul className="mt-1 space-y-1">
                {visibles.filter((e) => e.statut === "garde" || e.statut === "arrete").map((e) => (
                  <li key={e.id} className="text-[12px] text-muted-foreground">{e.titre} · {t(`atelierV2.envies.statuts.${e.statut}`)}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
