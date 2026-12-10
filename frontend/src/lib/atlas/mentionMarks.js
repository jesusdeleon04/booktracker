export function mentionSheetMarks(mentions, length) {
  if (!mentions?.length) return []
  return mentions.filter(([a, b]) => b > a && a >= 0 && b <= length).map(([a, b]) => ({ start: a, end: b, className: 'atlas-mention-hit' }))
}
