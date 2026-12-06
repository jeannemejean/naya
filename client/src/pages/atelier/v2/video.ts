// Atelier v2 : « Tourné » / « Monté » cochent la tâche, sans jamais la décocher. On décide sur l'état
// FRAIS de la semaine (la tâche a pu être cochée ailleurs entre-temps, ou par un double appui). PUR.
type TacheVideo = { id: number; completed: boolean } | null | undefined;

export function tacheVideoACocher(posts: { id: number; tourner?: TacheVideo; monter?: TacheVideo }[], postId: number, etape: "tourner" | "monter"): number | null {
  const t = posts.find((p) => p.id === postId)?.[etape];
  return t && !t.completed ? t.id : null;
}
