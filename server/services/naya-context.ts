import { storage } from "../storage";
import { db } from "../db";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { readingCards } from "@shared/schema";
import { directiveDeMessage, languageDirective, resolveLanguage, type Language } from "@shared/language";
import { computeGoalUrgencyScore, etiquetteUrgence, formatGoalsWithUrgency, regleUrgence } from "./goal-urgency";
import { blocDossier, blocReponses, blocTousLesProjets, type Dossier } from "./equipe/dossier";
import { chargerDossier, chargerEtats } from "./equipe/dossier-deps";
import { PREFIXE_REPONSE } from "./equipe/reponses";
import { formatBehaviorPatternsForContext } from "./behavior-patterns";
import { retrieveMemories } from "./memory/retrieve";
import { blocVeille } from "./veille/contexte";
import { blocFondations } from "./fondations/contexte";
import { blocMesure } from "./mesure/bilan";
import { formaterJalonsDuProjet } from "./fil/contexte-jalons";
import { salonsActifsPour, strategiesActivesPour } from "./fil/interrupteur";
import { parisTodayString } from "../utils/timezone";

const TYPES_VOC_CONTEXTE = ["objection", "vocabulaire", "attente", "sujet"];

/**
 * Build complete Naya context for AI calls.
 * Injected into EVERY AI call via callClaudeWithContext().
 *
 * @param focusText  3e param OPTIONNEL (Phase 2) : sujet de la décision en cours.
 *   Sert à récupérer la mémoire pertinente par similarité. Les appelants qui n'ont
 *   pas de focus naturel l'omettent (fallback fraîcheur) — aucun site d'appel cassé.
 */
export interface OptionsContexte {
  /**
   * `utilisatrice` (défaut) : Naya parle à l'utilisatrice, contexte complet.
   * `tiers` : Naya écrit AU NOM de l'utilisatrice à quelqu'un qui ne la connaît pas
   * (prospection). Seule la marque et le savoir utile restent : ni objectifs ni consignes
   * de tâches, ni jalons, ni énergie, ni mémoire de fondatrice, ni revue du jour. Ces
   * sections fuyaient dans les messages envoyés à des inconnus.
   * `audience` : Naya écrit une publication de la marque pour son public (post). Même
   * contexte réduit que `tiers` : la vie intérieure de l'utilisatrice n'a rien à faire dans
   * un post, et ses consignes de tâches y polluaient la rédaction.
   */
  destinataire?: "utilisatrice" | "tiers" | "audience";
  /**
   * Langue du message à un tiers, fixée par sa campagne de prospection. Elle REMPLACE la langue
   * de travail du compte au lieu de s'y opposer : deux consignes « qui priment » laissaient
   * ressortir du français dans une campagne en anglais (21 déc. 2026, voir shared/language.ts).
   */
  langueMessage?: Language | null;
}

export async function buildNayaContext(
  userId: string,
  projectId?: number | null,
  focusText?: string,
  options: OptionsContexte = {},
): Promise<string> {
  const sections: string[] = [];
  // `tiers` désigne ici le CONTEXTE RÉDUIT, partagé par la prospection et les publications.
  const tiers = options.destinataire === "tiers" || options.destinataire === "audience";

  try {
    // Perf : lance la récupération mémoire EN PARALLÈLE des autres requêtes (au lieu de
    // l'attendre séquentiellement en Section 7). On l'await seulement au moment du rendu.
    const memPromise: ReturnType<typeof retrieveMemories> = retrieveMemories(userId, projectId ?? null, focusText)
      .catch(() => ({ cap: [], founder: [], reception: [], savoir: [] }));
    // Ce qui vient de se passer et ce qu'elle a répondu : le même dossier pour tous les appels qui
    // lui parlent, pour qu'aucun ne redemande ni ne refasse. Au mieux : une panne l'omet.
    const dossierPromise: Promise<Dossier | null> = !tiers && projectId
      ? chargerDossier(userId, projectId, new Date()).catch((e: any) => { console.error("[equipe] dossier :", e?.message ?? e); return null; })
      : Promise.resolve(null);
    // La stratégie en cours et ce que les précédentes ont appris. Au mieux, comme le dossier.
    const strategiePromise: Promise<string | null> = !tiers && projectId && strategiesActivesPour(userId)
      ? import("./strategie/contexte").then((m) => m.blocDuProjet(userId, projectId, new Date()))
        .catch((e: any) => { console.error("[strategie] contexte :", e?.message ?? e); return null; })
      : Promise.resolve(null);
    // Où elle sera en personne, et les jours qui ont changé. Au mieux, comme le dossier.
    const salonsPromise: Promise<string | null> = salonsActifsPour(userId)
      ? Promise.all([import("./salons/stockage"), import("./salons/dire")]).then(async ([s, d]) => d.blocSalons(await s.lireFiches(userId), parisTodayString(new Date()), tiers))
        .catch((e: any) => { console.error("[salons] contexte :", e?.message ?? e); return null; })
      : Promise.resolve(null);
    const tousPromise = !tiers && !projectId
      ? chargerEtats(userId).catch((e: any) => { console.error("[equipe] projets :", e?.message ?? e); return []; })
      : Promise.resolve([]);

    const [
      globalBrandDna,
      user,
      project,
      objectifsLus,
      profilLu,
      targetPersonas,
      userPersona,
      recentMemories,
      energyPrefs,
      projectMilestonesList,
      projectSpecificDna,
    ] = await Promise.all([
      storage.getBrandDna(userId),
      storage.getUser(userId),
      projectId ? storage.getProject(projectId, userId) : null,
      projectId ? storage.getActiveGoalsForProject(projectId) : [],
      projectId ? storage.getProjectStrategyProfile(projectId) : null,
      projectId ? storage.getTargetPersonas(userId, projectId) : [],
      storage.getLatestPersonaAnalysis(userId, 'user'),
      getRecentMemories(userId, 5),
      storage.getUserPreferences(userId),
      projectId ? storage.getMilestones(projectId, userId).catch(() => []) : [],
      // Perf : Brand DNA spécifique au projet récupéré DANS le batch parallèle
      // (au lieu d'un aller-retour séquentiel supplémentaire après).
      projectId ? storage.getBrandDnaForProject(userId, projectId).catch(() => null) : null,
    ]);

    // Objectifs et profil stratégique se lisent par projet, sans compte : si le projet n'est pas
    // à cette personne, ils n'entrent jamais dans son contexte.
    const activeGoals = project ? objectifsLus : [];
    const stratProfile = project ? profilLu : null;

    // Load goal progress for all active goals
    const goalProgressMap: Record<number, { completed: number; total: number }> = {};
    if (activeGoals.length > 0) {
      await Promise.all(
        activeGoals.map(async (g) => {
          goalProgressMap[g.id] = await storage.getGoalProgress(g.id).catch(() => ({ completed: 0, total: 0 }));
        })
      );
    }

    // Project-specific Brand DNA takes priority over global (récupéré en parallèle ci-dessus)
    let brandDna = globalBrandDna;
    if (projectSpecificDna) brandDna = projectSpecificDna;

    // Section 1 : Identité business
    if (brandDna) {
      sections.push(`## Identité business
Nom : ${brandDna.businessName || 'Non renseigné'}
Type : ${brandDna.businessType || 'Non renseigné'}
Description : ${brandDna.businessModel || 'Non renseigné'}
Positionnement unique : ${brandDna.uniquePositioning || 'Non renseigné'}
Audience principale : ${brandDna.targetAudience || 'Non renseigné'}
Douleur principale : ${brandDna.corePainPoint || 'Non renseigné'}
Aspiration audience : ${brandDna.audienceAspiration || 'Non renseigné'}
Urgence revenue : ${brandDna.revenueUrgency || 'Non renseigné'}
Plateforme prioritaire : ${brandDna.platformPriority || 'Non renseigné'}
Style de communication : ${brandDna.communicationStyle || 'Non renseigné'}
Offres : ${(brandDna as any).offers || 'Non renseigné'}
Fourchette tarifaire : ${(brandDna as any).priceRange || 'Non renseigné'}
Priorité business active : ${(brandDna as any).activeBusinessPriority || 'Non renseigné'}
Stade actuel : ${(brandDna as any).currentBusinessStage || 'Non renseigné'}
Résumé intelligence Naya : ${(brandDna as any).nayaIntelligenceSummary || 'Pas encore généré'}`);
      // Renseignés à l'accueil de Naya ou par ses réponses, et jamais relus jusqu'ici. Privé : pas en mode tiers.
      const b = brandDna as any;
      const plus = tiers ? [] : [
        ["Du premier contact à la signature", b.clientJourney], ["Ce qui a déjà marché", b.pastSuccess],
        ["Ses limites", b.operationalConstraints], ["Revenu visé", b.revenueTarget],
        ["Difficultés actuelles", b.currentChallenges], ["Sa définition du succès", b.successDefinition], ["Équipe", b.teamStructure],
      ].filter(([, v]) => typeof v === "string" && v.trim());
      if (plus.length) sections.push(`## Son fonctionnement\n${plus.map(([n, v]) => `${n} : ${String(v).trim().slice(0, 500)}`).join("\n")}`);
    }

    // Aucun projet ouvert : l'ensemble, sinon Naya répondait sans savoir ce qu'elle mène.
    const tous = await tousPromise;
    if (tous.length) sections.push(blocTousLesProjets(tous.map((p) => ({
      nom: p.nom, priorite: p.priorite, statut: p.statut, note: p.note,
      objectifs: p.objectifs.map((o) => ({
        titre: o.titre, cible: o.cible, actuel: o.actuel, echeance: o.echeance ? new Date(o.echeance).toISOString().slice(0, 10) : null,
        urgence: etiquetteUrgence(computeGoalUrgencyScore({ id: o.id, title: o.titre, dueDate: o.echeance })),
      })),
    }))));

    // Section 2 : Projet actif
    if (project && tiers) {
      // Une publication peut raconter l'actualité que l'utilisatrice a dite à Naya (« je lance
      // X le 3 nov. ») ; un message à un inconnu, jamais.
      const note = (project as any).statusNote ? String((project as any).statusNote).trim() : "";
      const actualite = options.destinataire === "audience" && note
        ? `\n\n## Actualité de ${project.name} (dite par l'utilisatrice — matière possible pour les publications)\n${note}`
        : "";
      sections.push(`## Projet : ${project.name}
Positionnement (projet) : ${stratProfile?.uniquePositioning || 'Non renseigné'}
Audience (projet) : ${stratProfile?.targetAudience || 'Non renseigné'}${actualite}`);
    } else if (project) {
      const topGoal = activeGoals[0];
      const p = project as any;
      const budgetLine = p.dailyTimeBudgetHours != null
        ? `Budget temps : ${p.dailyTimeBudgetHours} h/jour`
        : `Budget temps : non défini`;
      // « Dis à Naya où tu en es » : contexte que l'utilisateur a saisi à la main, sur ce qui
      // N'EST PAS tracké par l'app. À prendre en compte explicitement (sans le redemander).
      const statusNoteBlock = (p.statusNote && String(p.statusNote).trim())
        ? `\n\n## Où en est ${project.name} (dit par l'utilisateur, hors app — à prendre en compte)\n${String(p.statusNote).trim()}`
        : '';
      sections.push(`## Projet actif : ${project.name}
Type : ${project.type} | Intent : ${project.monetizationIntent}
Catégorie : ${p.category || 'non définie'} | ${budgetLine}
Niveau de priorité : ${project.priorityLevel}
Stade actuel : ${stratProfile?.currentStage || 'Non renseigné'}
Objectif actif : ${topGoal?.title || 'Aucun'}
Mode de succès : ${topGoal?.successMode || 'Non renseigné'}
Audience (projet) : ${stratProfile?.targetAudience || 'Non renseigné'}
Positionnement (projet) : ${stratProfile?.uniquePositioning || 'Non renseigné'}
Mode opératoire : ${stratProfile?.operatingMode || 'Non renseigné'}${statusNoteBlock}`);
    }

    // Section 2b : Objectifs actifs avec score d'urgence dynamique
    if (!tiers && activeGoals.length > 0) {
      const goalsWithProgress = activeGoals.map(g => ({
        ...g,
        completedTasks: goalProgressMap[g.id]?.completed ?? 0,
        totalTasks: goalProgressMap[g.id]?.total ?? 0,
      }));

      // Trier par urgence décroissante
      const sortedGoals = [...goalsWithProgress].sort(
        (a, b) => computeGoalUrgencyScore(b) - computeGoalUrgencyScore(a),
      );

      sections.push(`## Objectifs actifs (triés par urgence)\n${formatGoalsWithUrgency(sortedGoals)}\n\nInstruction absolue : génère des tâches proportionnellement aux scores d'urgence. ${regleUrgence(sortedGoals)}`);
    }

    const strategie = project ? await strategiePromise : null;
    if (strategie) sections.push(strategie);
    const salons = await salonsPromise;
    if (salons) sections.push(salons);

    // Section 2c : ce qu'elle a répondu, puis ce qui vient de se passer (services/equipe/dossier.ts).
    const dossier = project ? await dossierPromise : null;
    if (dossier) try {
      sections.push(...[blocReponses(dossier.reponses), blocDossier(dossier)].filter(Boolean));
    } catch (e: any) { console.error("[equipe] dossier :", e?.message ?? e); }

    // Section 3 : Jalons du projet, groupés par objectif (règle absolue : jamais de tâches pour un jalon locked)
    if (!tiers && projectMilestonesList && projectMilestonesList.length > 0) {
      const bloc = formaterJalonsDuProjet(projectMilestonesList as any[], activeGoals);
      if (bloc) sections.push(bloc);
    }

    // Section 4 : Archétype utilisateur
    if (!tiers && userPersona?.analysisResult) {
      const ar = userPersona.analysisResult as any;
      sections.push(`## Archétype utilisateur
Persona : ${ar.personaName || 'Non détecté'}
Style de décision : ${ar.decisionStyle || 'Non renseigné'}
Style de sortie préféré : ${ar.outputStyleGuidelines || 'Non renseigné'}
Traits comportementaux : ${ar.behaviorTraits?.join(', ') || 'Non renseigné'}`);
    }

    // Section 5 : Persona cible (audience)
    if (targetPersonas.length > 0) {
      const tp = targetPersonas[0];
      sections.push(`## Persona cible : ${tp.name}
Secteur : ${tp.industry || 'Non renseigné'}
Poste : ${tp.jobTitle || 'Non renseigné'}
Motivations : ${(tp.motivations || []).join(', ')}
Frustrations : ${(tp.frustrations || []).join(', ')}
Déclencheurs de décision : ${(tp.decisionTriggers || []).join(', ')}
Leviers de persuasion : ${(tp.persuasionDrivers || []).join(', ')}`);
    }

    // Section 6 : État fondateur aujourd'hui. Le jour est celui de l'utilisatrice (le serveur est
    // en UTC), et l'énergie ne vaut que pour le jour où elle a été réglée, comme dans le brief du
    // matin et la session du companion : un « à plat » d'il y a deux semaines pesait encore.
    const maintenant = new Date();
    let fuseau = !energyPrefs?.timezone || energyPrefs.timezone === 'UTC' ? 'Europe/Paris' : energyPrefs.timezone;
    try { new Intl.DateTimeFormat('fr-FR', { timeZone: fuseau }); } catch { fuseau = 'Europe/Paris'; }
    const enClair = new Intl.DateTimeFormat('fr-FR', { timeZone: fuseau, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(maintenant);
    if (!tiers && energyPrefs) {
      const aujourdhui = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).format(maintenant);
      const duJour = energyPrefs.energyUpdatedDate === aujourdhui && energyPrefs.currentEnergyLevel;
      sections.push(`## État fondateur aujourd'hui (${enClair})
${duJour
  ? `Niveau d'énergie : ${energyPrefs.currentEnergyLevel}\nContexte émotionnel : ${energyPrefs.currentEmotionalContext || 'Aucun'}`
  : "Niveau d'énergie : pas renseigné aujourd'hui (ne le suppose pas)"}`);
    } else {
      // Un texte écrit pour l'extérieur ne sait rien de son état, mais il connaît la date : sans elle,
      // le modèle s'est cru en 2025 le 29 déc. 2026. Le texte peut sortir un autre jour.
      sections.push(`## Date du jour
Nous sommes le ${enClair}. C'est un repère pour l'année et la saison : ce que tu écris peut être lu un autre jour, n'y mets pas cette date sans raison.`);
    }

    // Section 6b : Patterns comportementaux (si disponibles)
    const bp = (energyPrefs as any)?.behaviorPatterns;
    if (!tiers && bp) {
      const todayName = maintenant.toLocaleDateString('en-US', { weekday: 'long', timeZone: fuseau }).toLowerCase();
      sections.push(formatBehaviorPatternsForContext(bp, todayName));
    }

    // Section 7 : Mémoire pertinente PAR FIL (Phase 2 — remplace « les 5 dernières »).
    // Récupération sémantique × fraîcheur(fil) × salience. Best-effort : en cas d'échec
    // (ex. pas d'embeddings), on retombe sur la mémoire plate historique.
    const mem = await memPromise;
    // Ses réponses sont déjà données en clair plus haut : la mémoire ne les répète pas.
    if (dossier?.reponses.length) {
      for (const fil of ["cap", "founder"] as const) mem[fil] = mem[fil].filter((m) => !m.entryType?.startsWith(PREFIXE_REPONSE));
    }
    const fmtMem = (arr: { content: string }[]) => arr.map((m) => `- ${m.content}`).join('\n');
    const memSubs: string[] = [];
    if (mem.cap.length) memSubs.push(`### Cap — ADN de la marque\n${fmtMem(mem.cap)}`);
    if (!tiers && mem.founder.length) memSubs.push(`### Fondateur — ta façon de travailler\n${fmtMem(mem.founder)}`);
    if (mem.reception.length) memSubs.push(`### Réception — audience & marché\n${fmtMem(mem.reception)}`);
    // Dossiers de recherche deposes par l'utilisatrice. Sans cette ligne, ils seraient
    // stockes et vectorises sans jamais atteindre un seul appel IA.
    if ((mem as any).savoir?.length) memSubs.push(`### Ce qu'on t'a appris — recherche déposée\n${fmtMem((mem as any).savoir)}`);
    if (!tiers && mem.acquis?.length) memSubs.push(`### Ce que ses tâches ont déjà rapporté\n${mem.acquis.map((c) => `- ${c}`).join('\n')}`);
    if (memSubs.length > 0) {
      sections.push(`## Mémoire pertinente\n${memSubs.join('\n\n')}`);
    } else if (!tiers && recentMemories && recentMemories.length > 0) {
      // Fallback : mémoire plate historique (compat).
      const memText = recentMemories
        .map((m: any) => `- [${m.type || 'mémoire'}] ${m.content}`)
        .join('\n');
      sections.push(`## Mémoire business récente\n${memText}`);
    }

    // Section 8 : la revue du jour (l'espace de lecture). Les fiches d'aujourd'hui,
    // pour que Naya puisse s'appuyer sur l'actualité du marché quand elle parle de la
    // semaine ou du contenu — SANS jamais en faire une tâche. Best-effort : si la
    // lecture échoue, le contexte se passe de cette section.
    //
    // `kept` fait partie des statuts retenus. Cette liste était écrite quand `kept` et
    // `answered` ne pouvaient PAS coexister : répondre à une fiche gardée la faisait
    // repasser en `answered`, donc elle entrait ici par ce détour. Depuis que le statut
    // `kept` survit à une réponse, une fiche peut être gardée ET répondue le même jour —
    // et c'est la plus précieuse de toutes : jugée digne d'être conservée, et porteuse
    // d'un avis. L'exclure du contexte du jour était une lecture trop littérale du spec :
    // la règle qui écarte « garder » porte sur le fil de mémoire `savoir`, pas sur
    // buildNayaContext, dont la Section 8 injecte « les fiches DU JOUR ». Ce n'est pas le
    // statut qui compte, c'est l'avis. La borne de date ci-dessous suffit à écarter le
    // rayonnage ancien : seules les fiches gardées AUJOURD'HUI entrent.
    if (!tiers) try {
      const debutDuJour = new Date();
      debutDuJour.setUTCHours(0, 0, 0, 0);
      const fiches = await db
        .select()
        .from(readingCards)
        .where(and(
          eq(readingCards.userId, userId),
          inArray(readingCards.status, ['proposed', 'answered', 'kept']),
          gte(readingCards.createdAt, debutDuJour),
          ...(projectId ? [eq(readingCards.projectId, projectId)] : []),
        ))
        .orderBy(desc(readingCards.relevanceScore));

      // L'avis de l'utilisatrice n'est borné nulle part côté stockage (seulement un
      // .trim() à l'écriture) : un texte collé, une note de plusieurs pages, reste
      // intact en base et continue d'alimenter la mémoire. Mais buildNayaContext est
      // traversé par TOUS les appels IA de l'application — compagnon, génération de
      // contenu, recommandations — plusieurs fois par jour. Réinjecter un avis long
      // en entier ici le multiplierait par autant d'appels. On tronque donc SEULEMENT
      // à la réinjection dans le prompt, jamais à la source.
      const LONGUEUR_MAX_AVIS = 600;
      const tronquer = (texte: string) =>
        texte.length > LONGUEUR_MAX_AVIS
          ? `${texte.slice(0, LONGUEUR_MAX_AVIS)}… [avis tronqué pour le contexte, texte complet conservé en base]`
          : texte;

      if (fiches.length > 0) {
        const bloc = fiches
          .map((f) => {
            const avis = f.userAnswer ? `\n  Son avis : ${tronquer(f.userAnswer)}` : "";
            return `- ${f.title} (${f.source ?? "source inconnue"})\n  Le fait : ${f.factSummary}\n  Angle possible : ${f.angle}${avis}`;
          })
          .join('\n');
        sections.push(
          `## La revue du jour — actualité de ses marchés\n${bloc}\n\n` +
          `Tu peux t'appuyer là-dessus si elle parle de contenu, de sa semaine ou de sa stratégie. ` +
          `Tu n'en fais jamais une tâche et tu ne lui reproches jamais de ne pas y avoir réagi.`,
        );
      }
    } catch (err: any) {
      console.error('[Lecture] section contexte échouée:', err?.message);
    }

    // Section 9 : la veille du marché (relevés réels : voix du client, concurrents, Google,
    // réponses des IA). En mode tiers, la voix du client seule : les objections et les mots
    // réels des clients servent les messages de prospection, et rien n'y est personnel.
    if (projectId) try {
      const constats = await storage.getVeilleConstats(userId, projectId, {
        limite: 20, depuis: new Date(Date.now() - 30 * 24 * 60 * 60_000), statuts: ['nouveau', 'vu'],
      });
      // En mode tiers (message à un inconnu) : seulement la voix du client. Les positions
      // perdues de la marque ou l'actualité des concurrents n'ont rien à faire dans un message.
      const liste = (Array.isArray(constats) ? constats : [])
        .filter((c: any) => !tiers || TYPES_VOC_CONTEXTE.includes(c.type));
      const bloc = blocVeille(liste);
      if (bloc) sections.push(bloc);
    } catch (err: any) {
      console.error('[Veille] section contexte échouée:', err?.message);
    }

    // Section 10 : les fondations validées (offre d'entrée, motivations d'achat et leur
    // matrice créative, KPI, plan d'acquisition). Seules les sections validées sortent ; en
    // mode tiers, l'offre et les motivations seulement.
    if (projectId) try {
      const bloc = blocFondations(await storage.getFondations(userId, projectId), { tiers });
      if (bloc) sections.push(bloc);
    } catch (err: any) {
      console.error('[Fondations] section contexte échouée:', err?.message);
    }

    // Section 11 : la mesure (registre mensuel, indicateurs, dernier bilan). Jamais en mode
    // tiers : les chiffres de l'entreprise n'ont rien à faire dans un message à un inconnu.
    if (projectId && !tiers) try {
      const lignes = await storage.getMesures(userId, projectId, 3);
      const bloc = blocMesure(Array.isArray(lignes) ? lignes : []);
      if (bloc) sections.push(bloc);
    } catch (err: any) {
      console.error('[Mesure] section contexte échouée:', err?.message);
    }

    // Section finale : langue de génération (toujours présente)
    const language = resolveLanguage({ account: (energyPrefs as any)?.language });
    const directive = options.langueMessage ? directiveDeMessage(options.langueMessage) : languageDirective(language);
    sections.push(directive);

    if (sections.length === 1) {
      // Seule la section langue est présente — pas encore d'onboarding.
      // La directive reste celle du compte : un utilisateur anglophone en cours
      // d'onboarding recevait auparavant du français en dur, exactement comme les autres.
      return `## Contexte\nPas de Brand DNA ni de projet configuré. L'utilisateur est probablement en onboarding.\n\n${directive}`;
    }

    return sections.join('\n\n');
  } catch (error) {
    console.error('Erreur buildNayaContext:', error);
    return "## Contexte\nErreur lors du chargement du contexte. Réponse avec informations limitées.";
  }
}

async function getRecentMemories(userId: string, limit: number = 5): Promise<any[]> {
  try {
    if (typeof (storage as any).getBusinessMemories === 'function') {
      return await (storage as any).getBusinessMemories(userId, { limit, archived: false });
    }
    return [];
  } catch {
    return [];
  }
}
