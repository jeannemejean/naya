// Pipeline prospection (10 étapes) — extrait tel quel de l'ancien outreach.tsx:37-51 (git show
// 80a5a90) pour être partagé entre PipelineBoard (colonnes) et LeadCard (hint étape). Couleurs et
// libellés inchangés (comportement de migration, pas de refonte de la logique de stage).
export const STAGES = [
  { key: 'identified', label: 'Identifié', color: 'var(--etape-1)', bg: 'bg-naya-olive-10 ' },
  { key: 'messages_ready', label: 'Messages prêts', color: 'var(--etape-2)', bg: 'bg-[rgb(var(--ton-rose-rgb)/0.12)] ' },
  { key: 'connection_sent', label: 'Contacté', color: 'var(--etape-3)', bg: 'bg-[rgb(var(--ton-bleu-rgb)/0.12)] ' },
  { key: 'connected', label: 'Connecté', color: 'var(--etape-4)', bg: 'bg-[rgb(var(--ton-bleu-rgb)/0.12)] ' },
  { key: 'followup1_sent', label: 'Suivi 1 envoyé', color: 'var(--etape-5)', bg: 'bg-[rgb(var(--ton-jaune-rgb)/0.12)] ' },
  { key: 'followup2_sent', label: 'Suivi 2 envoyé', color: 'var(--etape-6)', bg: 'bg-[rgb(var(--ton-jaune-rgb)/0.12)] ' },
  { key: 'in_discussion', label: 'En discussion', color: 'var(--etape-7)', bg: 'bg-[rgb(var(--ton-rose-rgb)/0.12)] ' },
  { key: 'proposal_sent', label: 'Proposition', color: 'var(--etape-8)', bg: 'bg-[rgb(var(--ton-rose-rgb)/0.12)] ' },
  { key: 'signed', label: 'Signé ✓', color: 'var(--etape-9)', bg: 'bg-naya-olive-06 ' },
  { key: 'no_follow', label: 'Sans suite', color: 'var(--etape-10)', bg: 'bg-naya-olive-10 ' },
] as const;

export type StageKey = typeof STAGES[number]['key'];

export const STAGE_MAP = Object.fromEntries(STAGES.map((s) => [s.key, s])) as Record<
  StageKey,
  typeof STAGES[number]
>;
