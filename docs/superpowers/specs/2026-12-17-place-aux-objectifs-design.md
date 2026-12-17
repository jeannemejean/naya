# Des journées qui avancent vers les objectifs (17 décembre 2026)

Accord de Jeanne : « Oui, prépare-les » (préparation ; mise en ligne sur un nouveau oui).

## Constat (plan du 17 au 25 décembre)
64 tâches ouvertes, 25 vieilles de plus de deux semaines, 5 reliées à un objectif, et des journées
fermées à la génération parce qu'une tâche d'octobre y avait été déplacée.

## 1. Une journée n'est « déjà préparée » que si elle l'a vraiment été
- Une tâche générée garde le jour pour lequel elle a été écrite : `actionData.genereePour`.
- Un jour est déjà préparé si une tâche a été générée POUR lui, même déplacée, faite ou rangée depuis.
- Les tâches d'avant cette règle (source « auto », sans jour) comptent là où elles sont, tant
  qu'elles ont moins de 14 jours.

## 2. Une place par jour pour un objectif (fil conducteur)
- Jour travaillé sans aucune tâche reliée à un objectif : Naya en écrit une, une seule, pour UN
  objectif choisi (le moins servi de la semaine, puis l'échéance la plus proche). L'objectif est
  choisi avant l'appel : la tâche y est donc toujours reliée. Jamais un objectif dont les étapes
  restantes sont toutes verrouillées.
- Proposée une fois par jour : si elle la range, Naya n'en remet pas.
- La marge des 30 % l'accueille. Journée vraiment pleine : une ou deux tâches souples laissent leur
  place et passent au jour travaillé suivant (jamais un rituel, un post, un rendez-vous, une échéance,
  une tâche critique, liée, ou dont elle a choisi l'heure ; jamais deux fois la même). C'est écrit dans
  « Naya a repris », annulable.
- Ce jour-là, la place vaut une échéance souple : le re-tassage ne l'envoie pas au lendemain.

## 3. Le tri des tâches qui traînent
- Au matin, les tâches « libres » (ni rituel, ni post, ni atelier, ni prospection, ni appel d'offres,
  ni vie perso, ni heure fixe) créées il y a plus de 14 jours. À partir de trois.
- Un appel (pilotage, contexte complet) : garder (reliée à un objectif si elle en sert un),
  regrouper, ranger. Une tâche sans réponse est gardée ; rien d'inventé ne passe.
- UNE proposition, 7 jours. Une seule à la fois ; refusée, elle ne revient pas avant 7 jours.
- Une tâche gardée n'est pas reproposée avant 14 jours, ni au vendredi de la même semaine.
- À l'écran : une ligne dans « Répondre à Naya », trois groupes, un bouton. Chaque ligne « regrouper »
  ou « ranger » peut redevenir « garder » d'un geste.
- À la validation, une tâche faite, rangée ou réécrite entre-temps est laissée telle quelle. Le reste
  passe dans le journal des reprises : chaque geste s'annule. Rien n'est supprimé.

Sans migration : tout tient dans `action_data`, `agent_propositions` et `reprises_taches`.
