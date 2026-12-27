// Poser une stratégie en trois étapes : le but, la façon, le plan. Les réponses se gardent à chaque
// changement ; rien n'entre dans le planning avant « Poser cette stratégie ».
import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { faconsPour, signaturePlan } from "@shared/strategie/brouillon";
import { arretPropose, seuilPropose } from "@shared/strategie/rythme";
import type { Brouillon } from "@shared/strategie/types";
import { validerArret } from "@shared/strategie/valider";
import type { ApercuPlan, VueStrategie } from "@shared/strategie/vue";
import { CARTE, GRIS, LIEN } from "@/components/strategies/formes";
import { Repli } from "@/components/strategies/Repli";
import { toast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { rafraichir } from "@/lib/strategies";
import { annoncer, codeRefus, raisonRefus } from "@/lib/strategies-gestes";
import LivrablesPanel from "../LivrablesPanel";
import CeQuiAttend from "./CeQuiAttend";
import EtapesEnPlace from "./EtapesEnPlace";
import Passees from "./Passees";
import PoserBut from "./PoserBut";
import PoserFacon from "./PoserFacon";
import PoserPlan from "./PoserPlan";
import ResumePose from "./ResumePose";
import { cleCampagne } from "./Campagne";
import { CHAMP_DE, manqueA, valeurDuJour, type CodePose } from "./poser-logique";
import { DEPASSE, useBrouillon } from "./useBrouillon";

const ETAPES = ["but", "facon", "plan"] as const;
// Chaque entrée dans l'étape redemande au serveur : il répond aussitôt quand rien n'a changé.
const PREPARE = { staleTime: Infinity, gcTime: 0, retry: false, refetchOnReconnect: false, throwOnError: false } as const;
const envoyer = async <T,>(url: string): Promise<T> => (await apiRequest("POST", url, {})).json();

/** `arrive` : on vient d'un autre écran de la page ; le titre prend le focus dès qu'il est là. */
export default function Poser({ projectId, vue, arrive = false }: { projectId: number; vue: VueStrategie; arrive?: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const br = useBrouillon(projectId, vue.mesures), { id, b, garder, changer } = br;
  const [probleme, setProbleme] = useState<CodePose | null>(null);
  const titre = useRef<HTMLHeadingElement>(null), etapeVue = useRef<number | null>(arrive ? 0 : null);
  const etape = b?.etape ?? 0;

  const facons = useQuery<{ libres: number | null }>({
    queryKey: ["poser-facons", id, b && faconsPour(b)], enabled: etape === 2, ...PREPARE,
    queryFn: async () => {
      await garder();
      const r = await envoyer<{ brouillon: Brouillon; libres: number | null }>(`/api/strategies/${id}/facons`);
      br.recevoir(r.brouillon);
      return { libres: r.libres };
    },
  });
  const plan = useQuery<ApercuPlan>({
    queryKey: ["poser-plan", id, b && signaturePlan(b), b?.heures, b?.echeance, b?.retirees.join("|")], enabled: etape === 3, ...PREPARE, placeholderData: keepPreviousData,
    queryFn: async () => { await garder(); return (await envoyer<{ apercu: ApercuPlan }>(`/api/strategies/${id}/plan`)).apercu; },
  });
  const poser = useMutation<{ taches: number; placementReporte: boolean; campagne: boolean }, Error>({
    mutationFn: async () => { await garder(); return envoyer(`/api/strategies/${id}/poser`); },
    onSuccess: (r) => {
      if (r.campagne) qc.setQueryData(cleCampagne(projectId), Date.now());
      annoncer(t, qc, r.placementReporte ? t("strategies.poser.poseeReportee") : t("strategies.poser.posee", { count: r.taches }), () => apiRequest("POST", `/api/strategies/${id}/annuler`, {}));
      void rafraichir(qc);
    },
    onError: (e) => {
      const code = codeRefus(e) ?? "";
      if (code === "deja_posee") toast({ title: raisonRefus(t, e) }); else toast({ title: raisonRefus(t, e), variant: "destructive" });
      if (DEPASSE.has(code)) return void rafraichir(qc);
      if (code === "plan_a_revoir") return void plan.refetch();
      if (code === "facon_manque") aller(2, code);
      else if (code in CHAMP_DE) { if (code.startsWith("arret")) setProbleme(code as CodePose); else aller(1, code as CodePose); }
    },
  });

  // Le titre prend le focus à chaque étape : la page se lit depuis le haut, au clavier comme à l'écran.
  useEffect(() => {
    if (!etape) return;
    if (etapeVue.current !== null && etapeVue.current !== etape && !probleme) { titre.current?.focus({ preventScroll: true }); titre.current?.scrollIntoView({ block: "start" }); }
    etapeVue.current = etape;
  }, [etape]);
  useEffect(() => { if (probleme) document.getElementById(CHAMP_DE[probleme])?.focus(); }, [probleme, etape]);
  // Le point d'arrêt est déjà rempli en arrivant au plan ; une date ou un but changés le recalculent.
  useEffect(() => {
    if (!b?.echeance || !b.mesure || !b.cible || etape !== 3) return;
    if (b.arret && !validerArret(b.arret, { aujourdhui: vue.aujourdhui, echeance: b.echeance, mesure: b.mesure, cible: b.cible })) return;
    changer({ arret: { date: arretPropose(vue.aujourdhui, b.echeance), mesure: b.mesure, seuil: seuilPropose(valeurDuJour(b, vue.mesures) ?? 0, b.cible) } });
  }, [etape, b?.echeance]);

  if (br.echec) return <div><p>{t("strategies.suivre.echec")}</p><button type="button" className={LIEN} onClick={() => void br.ouvrir()}>{t("strategies.projets.reessayer")}</button></div>;
  if (!b) return <p role="status" className={GRIS}>{t("common.loading")}</p>;

  const repondre = (c: Partial<Brouillon>, toutDeSuite?: boolean) => { setProbleme(null); changer(c, toutDeSuite); };
  function aller(e: 1 | 2 | 3, code: CodePose | null = null) { setProbleme(code); changer({ etape: e }, true); }
  const avancer = () => {
    const code = manqueA(b, vue);
    if (code) return setProbleme(code);
    if (b.etape < 3) return aller((b.etape + 1) as 2 | 3);
    if (plan.data?.tropCourte) return;
    // Un nombre laissé vide : pas de point d'arrêt.
    if (b.arret && !b.arret.seuil) changer({ arret: null });
    poser.mutate();
  };
  const connues = b.faconsPour === undefined || b.faconsPour === faconsPour(b) ? b.facons : [];

  return (
    <div className="space-y-6">
      <ol className="flex gap-2 text-[14px]" aria-label={t("strategies.poser.etapes.titre")}>
        {ETAPES.map((k, i) => (
          <li key={k} aria-current={i + 1 === b.etape ? "step" : undefined} className={`flex min-w-0 flex-1 items-start gap-1.5 border-t-4 pt-2 ${i < b.etape ? "border-primary text-foreground" : "border-[var(--creux)] text-muted-foreground"} ${i + 1 === b.etape ? "font-semibold" : ""}`}>
            {i + 1 < b.etape && <Check className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />}
            <span>{t(`strategies.poser.etapes.${k}`)}{i + 1 < b.etape && <span className="sr-only">. {t("strategies.poser.etapes.faite")}</span>}</span>
          </li>
        ))}
      </ol>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10">
        <div className="order-2 min-w-0 max-w-[720px] lg:order-1">
          <h2 id="titre-poser" ref={titre} tabIndex={-1} className="mb-5 scroll-mt-6 text-[22px] font-semibold leading-snug focus:outline-none">{t(`strategies.poser.questions.${ETAPES[b.etape - 1]}`)}</h2>
          {b.etape === 1 && <PoserBut b={b} vue={vue} probleme={probleme} changer={repondre} changerObjectif={(g) => { setProbleme(null); br.changerObjectif(g); }} suivant={avancer} />}
          {b.etape === 2 && <PoserFacon b={b} facons={connues} libres={facons.data?.libres ?? null} attente={facons.isFetching} echec={facons.error ? codeRefus(facons.error) ?? "indisponible" : null} probleme={probleme}
            reessayer={() => void facons.refetch()} changer={repondre} retour={() => aller(1)} suivant={avancer} />}
          {b.etape === 3 && <PoserPlan b={b} vue={vue} apercu={plan.data ?? null} attente={plan.isFetching} echec={plan.error ? codeRefus(plan.error) ?? "indisponible" : null} probleme={probleme} enPose={poser.isPending || poser.isSuccess}
            reessayer={() => void plan.refetch()} changer={repondre} retour={() => aller(2)} poser={avancer} />}
          <p className={`mt-5 text-[14px] ${GRIS}`} role={br.nonGarde ? "alert" : undefined}>
            {br.nonGarde ? <>{t("strategies.poser.pasGarde")} <button type="button" className={LIEN} onClick={() => void garder().catch(() => {})}>{t("strategies.projets.reessayer")}</button></> : t("strategies.poser.garde")}
          </p>
        </div>
        <div className="order-1 lg:order-2 lg:h-full"><ResumePose b={b} aujourdhui={vue.aujourdhui} /></div>
      </div>
      <div className={`px-5 sm:px-6 ${CARTE}`}>
        <Repli titre={t("strategies.attente.tous", { n: vue.attente.length })}><CeQuiAttend projectId={projectId} vue={vue} /></Repli>
        <EtapesEnPlace projectId={projectId} objectifs={vue.attente} saufObjectif={null} />
        <Passees passees={vue.passees} />
        <Repli titre={t("strategies.suivre.fichiers")}><LivrablesPanel projectId={projectId} /></Repli>
      </div>
    </div>
  );
}
