// Les réponses d'une stratégie qui se prépare : gardées 600 ms après la dernière frappe, à chaque étape, et
// en quittant la page. Les écritures se suivent, l'une après l'autre ; une panne se dit, rien ne se perd.
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Brouillon } from "@shared/strategie/types";
import type { MesureProposee } from "@shared/strategie/vue";
import { apiRequest } from "@/lib/queryClient";
import { rafraichir } from "@/lib/strategies";
import { codeRefus } from "@/lib/strategies-gestes";
import { corpsEnPartant, corpsPatch, fusionner, premieresReponses } from "./poser-logique";

const PAUSE = 600;
/** La stratégie a changé ailleurs (posée dans un autre onglet) : la page se relit, sans message d'erreur. */
export const DEPASSE = new Set(["pas_un_brouillon", "deja_en_cours", "deja_posee", "introuvable"]);
type Recu = { id: number; brouillon: Brouillon };

export function useBrouillon(projectId: number, mesures: MesureProposee[]) {
  const qc = useQueryClient();
  const [etat, setEtat] = useState<{ id: number; b: Brouillon } | null>(null);
  const [echec, setEchec] = useState(false), [nonGarde, setNonGarde] = useState(false);
  const id = useRef(0), serveur = useRef<Brouillon | null>(null), local = useRef<Brouillon | null>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout>>(), file = useRef<Promise<unknown>>(Promise.resolve());

  const montrer = (b: Brouillon) => { local.current = b; setEtat({ id: id.current, b }); };
  const reste = () => (serveur.current && local.current ? corpsPatch(serveur.current, local.current) : {});

  const garder = useCallback((): Promise<void> => {
    clearTimeout(minuteur.current);
    const suite = file.current.then(async () => {
      const envoye = local.current, corps = reste();
      if (!envoye || !Object.keys(corps).length) return;
      const r: Recu = await (await apiRequest("PATCH", `/api/strategies/${id.current}/brouillon`, corps)).json();
      serveur.current = r.brouillon;
      montrer(fusionner(local.current!, envoye, r.brouillon));
    });
    file.current = suite.catch(() => {});
    return suite.then(() => setNonGarde(false), (e) => {
      if (DEPASSE.has(codeRefus(e) ?? "")) void rafraichir(qc); else setNonGarde(true);
      throw e;
    });
  }, [qc]);

  const ouvrir = useCallback(async () => {
    setEchec(false);
    try {
      const r: Recu = await (await apiRequest("POST", `/api/projects/${projectId}/strategie/brouillon`, {})).json();
      id.current = r.id; serveur.current = r.brouillon;
      montrer(premieresReponses(r.brouillon, mesures));
    } catch (e) { if (DEPASSE.has(codeRefus(e) ?? "")) void rafraichir(qc); else setEchec(true); }
  }, [projectId, qc]);

  useEffect(() => {
    void ouvrir();
    // Fermer l'onglet du navigateur ne perd pas la dernière phrase.
    const partir = () => {
      const corps = serveur.current && local.current ? corpsEnPartant(serveur.current, local.current, minuteur.current !== undefined) : {};
      if (Object.keys(corps).length) void fetch(`/api/strategies/${id.current}/brouillon`, { method: "PATCH", keepalive: true, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }).catch(() => {});
    };
    window.addEventListener("pagehide", partir);
    return () => {
      window.removeEventListener("pagehide", partir);
      if (minuteur.current !== undefined) void garder().catch(() => {}).finally(() => rafraichir(qc));
    };
  }, [ouvrir]);

  /** `tout_de_suite` : un choix part aussitôt, une frappe attend une pause. */
  const changer = useCallback((champs: Partial<Brouillon>, toutDeSuite = false) => {
    if (!local.current) return;
    montrer({ ...local.current, ...champs });
    clearTimeout(minuteur.current);
    const partir = () => { void garder().catch(() => {}); };
    minuteur.current = setTimeout(partir, toutDeSuite ? 0 : PAUSE);
  }, [garder]);

  /** Un autre objectif : le serveur redonne son titre, sa date et ce qui attendra. */
  const changerObjectif = useCallback((goalId: number | null) => {
    if (!local.current || !serveur.current) return;
    const { but, attente } = serveur.current;
    changer({ goalId, but, attente }, true);
  }, [changer]);

  /** Une réponse du serveur (façons) : ce qui a été changé pendant l'attente reste. */
  const recevoir = useCallback((recu: Brouillon) => {
    const base = serveur.current!;
    serveur.current = recu;
    montrer(fusionner(local.current!, base, recu));
  }, []);

  return { ...(etat ?? { id: 0, b: null }), echec, ouvrir, nonGarde, garder, changer, changerObjectif, recevoir };
}
