import express from "express";
import { cheminJournal, corpsJournalisable, estPagePrivee } from "./journal-requetes";
import { registerRoutes } from "./routes";
import { erreurFinale, rattraperErreursAsync } from "./erreurs-http";
import { setupVite, serveStatic, dossierDuBuild, log } from "./vite";
import { servirFichiersDuBuild } from "./statiques";
import { entetesSecurite, apiIntrouvable, ROBOTS_PRIVE } from "./securite-http";
import { seedUserPersonaArchetypes } from "./services/persona-intelligence";
import { scheduleAutoPlanner, scheduleEndOfDayRollover } from "./services/auto-planner";
import { scheduleTokenRefresh } from "./services/social-token-refresh";
import { scheduleEndOfDayReflection } from "./services/end-of-day-reflection";
import { scheduleSocialPublisher } from "./services/social-publisher";
import { scheduleProspectionSender } from "./services/prospection-sender";
import { demarrerIndexeur } from "./services/agent/indexeur";
import { scheduleLinkedInSync } from "./services/linkedin-sync";
import { linkedinConfigured } from "./services/linkedin";
import { ensureWebhooks, baseWebhooks } from "./services/unipile-mail";
import { computeDurationCalibration } from "./services/duration-calibration";
import { analyzeBehaviorPatterns } from "./services/behavior-patterns";
import { adjustBufferForUser } from "./services/rhythm-buffer";
import { runReadingRoom } from "./services/reading/runner";
import { storage } from "./storage";
import { scheduleRoutines } from "./services/routines/ordonnanceur";
import { scheduleProfilsVeille } from "./services/profils-veille/planificateur";
import { scheduleVeilleAO } from "./services/veille-ao/planificateur";
import { scheduleAutolistes } from "./services/autolistes/planificateur";
import { scheduleCommunaute } from "./services/communaute/planificateur";
import { scheduleSuiviMetricool } from "./services/metricool/suivi/planificateur";
import { scheduleStoriesPubliees } from "./services/stories-publiees/passage";
import { scheduleEdition } from "./services/edition/passage";
import { scheduleReelsEdito } from "./services/edition/reels/passage";
import { suivrePassage } from "./services/fil/etat-taches-fond";
import { dernierMoment, passageUnique } from "./services/passage-unique";
import { raisonSansTachesDeFond } from "./taches-de-fond-permises";
import { installerArretPropre, passage, suivreTravail } from "./arret-propre";
import { pool } from "./db";

// Prevent unhandled rejections and exceptions from crashing the server
process.on('unhandledRejection', (reason, promise) => {
  console.error('[unhandledRejection]', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});

const app = express();
rattraperErreursAsync(app); // avant toute route : une route async qui échoue répond 500 au lieu de rester muette
app.use(entetesSecurite(process.env.NODE_ENV === "production"));
// Stripe exige le corps BRUT pour vérifier la signature du webhook — monté avant express.json().
app.use("/api/stripe/webhook", express.raw({ type: "application/json" }));
// Webhook Unipile : JSON quel que soit le Content-Type, jusqu'à 2 Mo (emails volumineux).
app.use("/api/unipile/webhook", express.json({ type: () => true, limit: "2mb" }));
// Premier jet d'appel d'offres : le RC collé peut faire 60 000 caractères (accents, sauts de ligne échappés).
app.use(/^\/api\/appels-offres\/\d+\/premier-jet$/, express.json({ limit: "512kb" }));
// Connecteur MCP : un script de Reel et son déroulé peuvent dépasser 100 ko une fois échappés.
app.use("/mcp", express.json({ limit: "512kb" }));
// SendGrid signe le corps brut de ses événements : gardé à côté du JSON (lots de plusieurs centaines de Ko).
app.use("/api/sendgrid/webhook", express.json({ limit: "2mb", verify: (req: any, _res, brut) => { req.corpsBrut = brut; } }));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Page d'un rapport client (lien privé) : jamais indexée, jamais mise en cache partagé.
app.use((req, res, next) => {
  if (estPagePrivee(req.path)) {
    res.setHeader("X-Robots-Tag", ROBOTS_PRIVE);
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});

app.use((req, res, next) => {
  const start = Date.now();
  const path = cheminJournal(req.path);
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse && corpsJournalisable(req.path)) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

/**
 * Cron hebdomadaire dimanche 23h UTC :
 * - Calibrage des durées réelles (Priorité 1)
 * - Analyse des patterns comportementaux (Priorité 6)
 */
function scheduleWeeklyIntelligence() {
  const SUNDAY = 0;
  const TARGET_HOUR = 23;
  const RATTRAPAGE_MS = 24 * 3600_000;

  setInterval(passage("WeeklyIntelligence", async () => {
    // Le dernier dimanche 23 h UTC. Serveur redémarré dans l'heure : le calcul de la semaine était perdu ;
    // il se rattrape pendant un jour, une seule fois par utilisatrice (réservation en base).
    const moment = dernierMoment(TARGET_HOUR, new Date());
    moment.setUTCDate(moment.getUTCDate() - ((moment.getUTCDay() - SUNDAY + 7) % 7));
    if (Date.now() - moment.getTime() > RATTRAPAGE_MS) return;

    const userIds = await storage.getActiveUserIds().catch(() => [] as string[]);
    for (const userId of userIds) await passageUnique(`intelligence_semaine:${userId}`, moment, async () => {
      // Un try/catch par job : une erreur dans le calibrage ou l'analyse de patterns
      // ne doit JAMAIS empêcher silencieusement l'ajustement du tampon de tourner
      // cette semaine-là, et inversement (finding MINOR 6 de la revue finale).
      try {
        await computeDurationCalibration(userId);
      } catch (err: any) {
        console.error(`[WeeklyIntelligence] computeDurationCalibration error for user ${userId}:`, err.message);
      }
      try {
        await analyzeBehaviorPatterns(userId);
      } catch (err: any) {
        console.error(`[WeeklyIntelligence] analyzeBehaviorPatterns error for user ${userId}:`, err.message);
      }
      try {
        await adjustBufferForUser(userId);
      } catch (err: any) {
        console.error(`[WeeklyIntelligence] adjustBufferForUser error for user ${userId}:`, err.message);
      }
      console.log(`[WeeklyIntelligence] Updated analytics for user ${userId}`);
    }).catch((err: any) => console.error(`[WeeklyIntelligence] user ${userId}:`, err?.message));
  }), 60 * 60 * 1000); // vérification chaque heure
}

// La revue du matin : 05:00 UTC, soit 07:00 à Paris — avant l'auto-planner de 06:00,
// pour qu'elle soit prête au réveil. Motif repris de scheduleAutoPlanner (et non d'un
// setInterval horaire comme les autres jobs de ce fichier) : un setTimeout calculé
// jusqu'au prochain 05:00 UTC, replanifié après chaque exécution. Un setInterval
// horaire qui teste l'heure fait tourner le worker toutes les heures pour rien, ET
// peut sauter un jour entier en silence si le process redémarre pendant la fenêtre
// 05:00–05:59 UTC (un déploiement, par exemple) : le premier contrôle tombe alors
// après 06:00, l'heure ne correspond plus, et la revue du jour est perdue sans
// aucune trace. Le setTimeout calculé évite les deux : une seule exécution par jour,
// et la ligne de journal ci-dessous annonce la prochaine échéance — un déploiement
// qui fait sauter un matin se voit dans les journaux au lieu d'un silence
// indistinguable d'un fonctionnement normal.
//
// Pas de rattrapage au démarrage : ça relancerait la revue complète (requêtes SERP,
// appels modèle) à chaque déploiement tombant dans la fenêtre, et le plafond
// quotidien n'est vérifié qu'à l'écriture — tout le travail serait fait avant
// d'être jeté. Limite résiduelle assumée : un déploiement pendant 05:00–05:59 UTC
// coûte la revue du jour, visible dans les journaux.
function scheduleReadingRoom() {
  const scheduleNextRun = () => {
    const now = new Date();
    const next5am = new Date(now);
    next5am.setUTCHours(5, 0, 0, 0);

    if (next5am <= now) {
      next5am.setDate(next5am.getDate() + 1);
    }

    const msUntil5am = next5am.getTime() - now.getTime();
    console.log(`[Lecture] Prochaine revue à ${next5am.toISOString()} (dans ${Math.round(msUntil5am / 60000)}min)`);

    setTimeout(async () => {
      console.log('[Lecture] Début de la revue du matin');
      // Suivie pour le matin : une revue échouée pour une utilisatrice compte comme passage en échec.
      await suivreTravail("Lecture", suivrePassage("revue_du_matin", async () => {
        // Une lecture ratée lève : la revue est notée en erreur, pas en succès.
        const userIds = await storage.getActiveUserIds();
        let echecs = 0;
        for (const userId of userIds) {
          try {
            const { fichesEcrites } = await runReadingRoom(userId, new Date());
            console.log(`[Lecture] ${userId} : ${fichesEcrites} fiche(s)`);
          } catch (err: any) {
            echecs++;
            console.error(`[Lecture] revue échouée pour ${userId}:`, err?.message);
          }
        }
        if (echecs > 0) throw new Error(`revue échouée pour ${echecs} utilisatrice(s)`);
      })).catch((err: any) => {
        // Les échecs par utilisatrice sont déjà journalisés ; celui-ci dit la cause du passage en erreur.
        console.error('[Lecture] revue du matin en erreur :', err?.message ?? err);
      });
      console.log('[Lecture] Fin de la revue du matin');
      scheduleNextRun();
    }, msUntil5am);
  };

  scheduleNextRun();
}

(async () => {
  // Avant les routes : un fichier du build n'a besoin ni de la session ni de la base.
  if (app.get("env") !== "development") servirFichiersDuBuild(app, dossierDuBuild());

  const server = await registerRoutes(app);

  // Seed persona archetypes on startup
  seedUserPersonaArchetypes().catch(err => console.error('Persona seed error:', err));

  // Une seule copie travaille sur la vraie base : ni la copie « dev » de l'hébergeur, ni une
  // vérification locale (NAYA_SANS_TACHES_DE_FOND=1) ne démarrent de tâche de fond.
  const raison = raisonSansTachesDeFond();
  if (raison) console.warn(`[naya] aucune tâche de fond démarrée : ${raison}`);
  else demarrerTachesDeFond();

  // Après toutes les routes : une adresse d'API inconnue répond 404 (et non la page de l'app).
  app.use("/api", apiIntrouvable);

  app.use(erreurFinale);

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // Serve the app on the configured port
  const port = parseInt(process.env.PORT || "3000", 10);
  server.listen(port, "0.0.0.0", () => {
    log(`serving on port ${port}`);
  });
  // 100 s : moins que le délai laissé par l'hébergeur (railway.toml, drainingSeconds).
  installerArretPropre({ serveur: server, pool, delaiMs: 100_000 });
})();

// Toutes les tâches de fond du serveur (planificateur, publication, prospection, veille…).
function demarrerTachesDeFond() {
  // Start the daily auto-planner (generates tasks at 06:00 UTC for all users)
  scheduleAutoPlanner();
  // Reprise de minuit (Paris) : ce qui n'est pas fait de la journée repart, jamais avant minuit.
  scheduleEndOfDayRollover();
  // Chef d'orchestre, étape 5 : la revue de la semaine, le dimanche à partir de 20 h (Paris).
  import("./services/orchestre/revue-semaine-run")
    .then(({ scheduleRevueSemaine }) => scheduleRevueSemaine())
    .catch((e: any) => console.error("[orchestre] revue de la semaine non démarrée :", e?.message));
  // Re-tassage intra-journee : ARRETE (arbitrage de Jeanne, 17 septembre 2026).
  //
  // Il deplacait toutes les 15 minutes, de 7h a 22h, chaque tache dont l'heure etait depassee
  // de 10 min sans etre cochee — et pouvait la pousser au lendemain EN PLEINE JOURNEE, avant
  // que l'utilisatrice ait eu l'occasion de cocher quoi que ce soit.
  //
  // Deux degats. Le planning valsait sans raison visible. Et surtout le signal
  // « prevue a 10h, faite a 11h30 » etait detruit avant d'exister : la tache etait
  // re-horodatee, donc Naya ne pouvait plus rien apprendre du decalage entre le moment prevu
  // et le moment reel.
  //
  // Une tache reste desormais a son heure toute la journee, meme depassee. Le report a lieu
  // une fois, a minuit (Paris). L'evaluation de pertinence que ce worker portait a ete DEPLACEE
  // dans rolloverStaleTasks, pas supprimee.
  // End-of-day reflection: comprend pourquoi des tâches ont glissé et prépare une question
  // Companion pour le lendemain (23 h 45 à Paris, avant la reprise de minuit).
  scheduleEndOfDayReflection();

  // ─── Cron hebdomadaire : intelligence analytics (dimanche ~23h UTC) ───────────
  scheduleWeeklyIntelligence();

  // ─── La revue du matin : l'espace de lecture (chaque jour, 05:00 UTC) ─────────
  scheduleReadingRoom();

  // Renouvellement des jetons reseaux sociaux (toutes les 6 h).
  //
  // Existe parce que les deux comptes de la production etaient morts depuis 56 et 26 jours
  // sans que rien ne tente de les renouveler ni ne le signale. Google Calendar avait son
  // rafraichissement depuis toujours ; les reseaux sociaux, non.
  scheduleTokenRefresh();

  // ─── Worker d'auto-publication des posts programmés (chaque minute) ───────────
  scheduleSocialPublisher();

  // ─── Autolistes : les 7 prochains jours de chaque liste posés en posts programmés (chaque heure) ──
  // Les posts posés sont publiés par le worker ci-dessus, comme tout post programmé.
  scheduleAutolistes();

  // ─── Communauté (chantier 4) : commentaires et messages Instagram (COMMUNAUTE_USERS) ──
  scheduleCommunaute();

  // ─── Posts programmés hors de Naya : suivi Metricool à 8 h, 13 h, 19 h Paris (METRICOOL_SUIVI_USERS) ──
  scheduleSuiviMetricool();

  // ─── Stories publiées : à 6 h et 8 h Paris, celles du jour suivent ce qui est sorti (METRICOOL_SUIVI_USERS) ──
  scheduleStoriesPubliees();

  // ─── L'édito : de 6 h 15 à 9 h Paris en semaine, le tour des magazines puis les sujets (EDITION_USERS) ──
  scheduleEdition();
  scheduleReelsEdito();
  import("./services/edition/reels/envoi-deps")
    .then(({ scheduleEnvoiReels }) => scheduleEnvoiReels())
    .catch((e) => console.error("[edito/reels] démarrage :", e?.message ?? e));

  // ─── Envoi des posts validés à Metricool : rattrapage toutes les 2 min (METRICOOL_ENVOI_USERS) ──
  import("./services/metricool/envoi/deps")
    .then(({ scheduleEnvoiMetricool }) => scheduleEnvoiMetricool())
    .catch((e) => console.error("[metricool/envoi] démarrage :", e?.message ?? e));

  // ─── Worker d'envoi des séquences de prospection (inerte tant que non activé) ──
  scheduleProspectionSender();

  // ─── Indexeur de la recherche par sens de l'agent (un lot toutes les 2 min) ─────
  demarrerIndexeur();

  // ─── Préparation automatique des prospects dès leur arrivée (toutes les 5 min, aucun envoi) ──
  import("./services/prospection/preparation-auto")
    .then(({ schedulePreparationProspects }) => schedulePreparationProspects())
    .catch((e: any) => console.error("[prospection/preparation] non démarrée :", e?.message));

  // ─── Poller Unipile : acceptation d'invitation LinkedIn (lecture seule, chaque 15 min) ──
  scheduleLinkedInSync();

  // ─── Webhooks Unipile (réception des réponses) : créés s'ils manquent ──────────
  const urlWebhooks = baseWebhooks(process.env);
  if (linkedinConfigured() && process.env.UNIPILE_WEBHOOK_SECRET && urlWebhooks) {
    ensureWebhooks(urlWebhooks, process.env.UNIPILE_WEBHOOK_SECRET)
      .catch((e: any) => console.warn(`[unipile] ensureWebhooks : ${String(e?.message || e).slice(0, 120)}`));
  } else if (linkedinConfigured()) {
    console.warn("[unipile] UNIPILE_WEBHOOK_SECRET ou APP_URL absent : les réponses des prospects ne seront pas reçues");
  }

  // ─── Routines planifiées (sourcing quotidien des prospects par campagne active…) ──
  scheduleRoutines();

  // ─── Profils de veille : rattachement, collecte (lun/mer/ven), analyse (dim), tri (chaque tour) ──
  scheduleProfilsVeille();

  // ─── Veille des appels d'offres publics (BOAMP + TED), chaque jour à 06:49 Paris ──
  // Seulement pour les ids listés dans VEILLE_AO_USERS (inertes sinon).
  scheduleVeilleAO();
}
