import { useState } from 'react';
import { clearAttempts, loadAttempts, summarize } from '../scorecard.js';

export function ScorecardPage() {
  const [rows, setRows] = useState(() => summarize(loadAttempts()));
  return (
    <main className="page">
      <p className="kicker">Scorecard</p>
      <h1>Which models actually verify</h1>
      <p className="lede">
        Local only. A pass means the sandbox accepted the tests. First try means the retry was not needed. Latency includes a retry when there was one. Step count is the length of the animation.
      </p>
      {rows.length === 0 ? (
        <p>No generations yet. Demos do not count, because no model was called.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th>Attempts</th>
              <th>Passes</th>
              <th>First try</th>
              <th>Retries</th>
              <th>Avg latency</th>
              <th>Avg steps</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.provider}/${row.model}`}>
                <td>
                  {row.provider}/{row.model}
                </td>
                <td>{row.attempts}</td>
                <td>{row.passes}</td>
                <td>{row.firstTryPasses}</td>
                <td>{row.retries}</td>
                <td>{(row.avgLatencyMs / 1000).toFixed(1)}s</td>
                <td>{row.avgSteps}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length > 0 && (
        <button
          type="button"
          onClick={() => {
            clearAttempts();
            setRows([]);
          }}
        >
          Clear scorecard
        </button>
      )}
    </main>
  );
}
