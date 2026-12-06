export interface ApproachOption {
  id: string;
  label: string;
  blurb: string;
  /** Selecting this clears the other choices. */
  exclusive?: boolean;
}

export const APPROACHES: ApproachOption[] = [
  { id: 'auto', label: 'Let AI pick', blurb: 'One solution. The model chooses the approach.', exclusive: true },
  { id: 'several', label: 'Show several', blurb: 'A few different approaches, back to back.', exclusive: true },
  { id: 'brute-force', label: 'Brute force', blurb: 'Check the obvious search space.' },
  { id: 'two-pointers', label: 'Two pointers', blurb: 'Walk inward or in a window from both ends.' },
  { id: 'hash-map', label: 'Hash map', blurb: 'Remember what you have already seen.' },
  { id: 'sliding-window', label: 'Sliding window', blurb: 'Grow and shrink a contiguous range.' },
  { id: 'binary-search', label: 'Binary search', blurb: 'Cut a sorted range in half.' },
  { id: 'bfs-dfs', label: 'BFS / DFS', blurb: 'Walk a grid, tree, or graph.' },
  { id: 'dp', label: 'Dynamic programming', blurb: 'Fill a table from smaller subproblems.' },
  { id: 'greedy', label: 'Greedy', blurb: 'Take the local choice that stays correct.' },
];

export function approachById(id: string): ApproachOption | undefined {
  return APPROACHES.find((item) => item.id === id);
}

/**
 * Chips for the home page. Model suggestions replace the generic technique list.
 * The generic list is only for when that call fails.
 */
export function pickerOptions(suggested: ApproachOption[] | null): ApproachOption[] {
  if (!suggested || suggested.length < 2) return APPROACHES;
  return [APPROACHES[0], { ...APPROACHES[1], blurb: 'The suggested approaches, back to back.' }, ...suggested];
}

/** Turn the picker selection into concrete generation requests. */
export function expandApproaches(ids: string[], suggestedIds: string[] = []): string[] {
  if (ids.includes('several')) {
    const concrete = suggestedIds.filter((id) => id !== 'auto' && id !== 'several' && id !== 'optimal');
    if (concrete.length >= 2) return concrete.slice(0, 3);
    return ['brute-force', 'optimal'];
  }
  if (ids.includes('auto') || ids.length === 0) return ['auto'];
  return ids.filter((id) => id !== 'several' && id !== 'auto').slice(0, 3);
}

export function approachBrief(id: string): string {
  switch (id) {
    case 'auto':
      return 'Choose the approach that will make the clearest correct visualization. Set approachId to a specific slug such as "hash-map" or "dp".';
    case 'optimal':
      return 'Use an optimal solution, not brute force. Set approachId to the specific technique slug, such as "hash-map", "dp", or "binary-search".';
    case 'brute-force':
      return 'Use a straightforward brute-force solution and set approachId to "brute-force".';
    case 'two-pointers':
      return 'Use two pointers and set approachId to "two-pointers".';
    case 'hash-map':
      return 'Use a hash map or set and set approachId to "hash-map".';
    case 'sliding-window':
      return 'Use a sliding window and set approachId to "sliding-window".';
    case 'binary-search':
      return 'Use binary search and set approachId to "binary-search".';
    case 'bfs-dfs':
      return 'Use BFS or DFS and set approachId to "bfs-dfs".';
    case 'dp':
      return 'Use dynamic programming and set approachId to "dp".';
    case 'greedy':
      return 'Use a greedy approach and set approachId to "greedy".';
    default:
      return `Use the ${id} approach and set approachId to "${id}".`;
  }
}

export function approachBriefWithNote(id: string, note?: string): string {
  const brief = approachBrief(id);
  if (!note?.trim()) return brief;
  return `${brief} ${note.trim()}`;
}
