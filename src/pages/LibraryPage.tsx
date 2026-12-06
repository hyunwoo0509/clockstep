import { useEffect, useState } from 'react';
import { bestOf } from '../cache/policy.js';
import type { CachedGeneration, GenerationCache } from '../cache/types.js';

export function LibraryPage({ cache, onOpen }: { cache: GenerationCache | null; onOpen: (entries: CachedGeneration[]) => void }) {
  const [entries, setEntries] = useState<CachedGeneration[]>([]);
  useEffect(() => {
    if (!cache) return;
    let cancel = false;
    cache.list().then((rows) => {
      if (!cancel) setEntries(rows);
    });
    return () => {
      cancel = true;
    };
  }, [cache]);

  const groups = new Map<string, CachedGeneration[]>();
  for (const entry of entries) {
    const list = groups.get(entry.problemId) ?? [];
    list.push(entry);
    groups.set(entry.problemId, list);
  }

  return (
    <main className="page">
      <p className="kicker">Library</p>
      <h1>Verified traces on this browser</h1>
      <p className="lede">
        Each row is a solution that passed its tests. The trace is stored, not the video, so a later export can change the end card. The best-scoring version of an approach is marked default.
      </p>
      {[...groups.entries()].map(([problemId, group]) => (
        <section key={problemId} className="library-group">
          <header>
            <h2>{group[0].problemTitle}</h2>
            <button type="button" onClick={() => onOpen(group)}>
              Open all
            </button>
          </header>
          <table>
            <thead>
              <tr>
                <th>Approach</th>
                <th>Model</th>
                <th>Steps</th>
                <th>Tests</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {group
                .slice()
                .sort((a, b) => b.score - a.score)
                .map((entry) => {
                  const peers = group.filter((item) => item.approachId === entry.approachId);
                  const isDefault = bestOf(peers)?.id === entry.id;
                  const passed = entry.tests.filter((test) => test.passed).length;
                  return (
                    <tr key={entry.id}>
                      <td>
                        {entry.approachLabel} {isDefault && <span className="badge">Default</span>}
                      </td>
                      <td>
                        {entry.provider}/{entry.model}
                      </td>
                      <td>{entry.steps}</td>
                      <td>
                        {passed}/{entry.tests.length}
                      </td>
                      <td>
                        <button type="button" onClick={() => onOpen([entry])}>
                          Play
                        </button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </section>
      ))}
      {entries.length === 0 && <p>The library is empty until the demo seed finishes.</p>}
    </main>
  );
}
