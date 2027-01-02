// Les autres objectifs du projet : gardés, sans tâche, jusqu'à la fin de la stratégie en cours.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ObjectifVue, VueStrategie } from "@shared/strategie/vue";
import { BOUTON, CHAMP, GRIS } from "@/components/strategies/formes";
import { apiRequest } from "@/lib/queryClient";
import { annoncer, useGeste } from "@/lib/strategies-gestes";

type Champs = { titre?: string; statut?: "active" | "paused" | "completed" };
type Fait = { avant: { titre: string; statut: string } };
const LIGNE = "min-h-[44px] rounded-sm px-1 text-[14px] text-primary underline underline-offset-[3px] hover:text-[color:var(--salvia-texte)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-[32px]";

export default function CeQuiAttend({ projectId, vue }: { projectId: number; vue: VueStrategie }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [idee, setIdee] = useState(""), [renomme, setRenomme] = useState<{ id: number; titre: string } | null>(null);
  const actifs = new Set(vue.autresPlans.map((p) => p.id));
  const ajouter = useGeste<string>((titre) => ["POST", `/api/projects/${projectId}/idees`, { titre }], () => setIdee(""));
  const changer = useGeste<{ g: ObjectifVue; champs: Champs }, Fait>(
    ({ g, champs }) => ["PATCH", `/api/projects/${projectId}/idees/${g.id}`, champs],
    (r, { g, champs }) => {
      setRenomme(null);
      if (champs.statut) annoncer(t, qc, t(champs.statut === "completed" ? "strategies.attente.terminee" : "strategies.attente.miseEnAttente", { titre: g.titre }), () => apiRequest("PATCH", `/api/projects/${projectId}/idees/${g.id}`, { statut: r.avant.statut }));
    });
  return (
    <>
      {vue.attente.length ? (
        <ul>
          {vue.attente.map((g) => (
            <li key={g.id} className="border-t border-[rgb(var(--naya-olive-rgb)/0.1)] py-2 first:border-t-0">
              {renomme?.id === g.id ? (
                <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (renomme.titre.trim()) changer.mutate({ g, champs: { titre: renomme.titre } }); }}>
                  <input autoFocus aria-label={t("strategies.attente.nouveauNom")} className={`max-w-[420px] ${CHAMP}`} maxLength={200} value={renomme.titre} onChange={(e) => setRenomme({ id: g.id, titre: e.target.value })} />
                  <button type="submit" className={BOUTON} disabled={changer.isPending || !renomme.titre.trim()}>{t("common.save")}</button>
                  <button type="button" className={LIGNE} onClick={() => setRenomme(null)}>{t("common.cancel")}</button>
                </form>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-x-4">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{g.titre}{actifs.has(g.id) && <span className={`block text-[14px] ${GRIS}`}>{t("strategies.attente.actif")}</span>}</span>
                  <span className="flex flex-wrap gap-x-3">
                    {g.actif && <button type="button" className={LIGNE} disabled={changer.isPending} aria-label={t("strategies.attente.mettreX", { titre: g.titre })} onClick={() => changer.mutate({ g, champs: { statut: "paused" } })}>{t("strategies.attente.mettre")}</button>}
                    <button type="button" className={LIGNE} aria-label={t("strategies.attente.renommerX", { titre: g.titre })} onClick={() => setRenomme({ id: g.id, titre: g.titre })}>{t("strategies.attente.renommer")}</button>
                    <button type="button" className={LIGNE} disabled={changer.isPending} aria-label={t("strategies.attente.terminerX", { titre: g.titre })} onClick={() => changer.mutate({ g, champs: { statut: "completed" } })}>{t("strategies.attente.terminer")}</button>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : <p className={GRIS}>{t("strategies.attente.vide")}</p>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (idee.trim()) ajouter.mutate(idee); }}>
        <label className="min-w-0 flex-1 basis-[260px] text-[14px] font-semibold">{t("strategies.attente.ajouter")}<input className={`mt-1 font-normal ${CHAMP}`} maxLength={200} value={idee} onChange={(e) => setIdee(e.target.value)} /></label>
        <button type="submit" className={BOUTON} disabled={ajouter.isPending || !idee.trim()}>{t("strategies.attente.garder")}</button>
      </form>
      {vue.statut === "en_cours" && <p className={`text-[14px] ${GRIS}`}>{t("strategies.attente.aide")}</p>}
    </>
  );
}
