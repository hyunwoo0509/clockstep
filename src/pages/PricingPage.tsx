export function PricingPage({
  billingEnabled,
  onUpgrade,
  onHome,
}: {
  billingEnabled: boolean;
  onUpgrade: () => void;
  onHome: () => void;
}) {
  return (
    <main className="page">
      <p className="kicker">Pricing</p>
      <h1>10 free generations, then Pro</h1>
      <p className="lede">Hosted reels use Clockstep’s model. Bring your own key under Advanced with no cap and no account.</p>
      <div className="price-grid">
        <article className="player-card">
          <p className="kicker">Free</p>
          <h2>$0</h2>
          <p>10 generations for the life of the account. Cached problems are free for everyone.</p>
          <button type="button" onClick={onHome}>
            Start on the home page
          </button>
        </article>
        <article className="player-card">
          <p className="kicker">Pro</p>
          <h2>$9.99/month</h2>
          <p>100 generations each week. The week resets Monday 00:00 UTC. Cancel anytime.</p>
          <button type="button" className="primary" disabled={!billingEnabled} onClick={onUpgrade}>
            {billingEnabled ? 'Upgrade' : 'Pro coming soon'}
          </button>
        </article>
      </div>
      <p className="hint">
        Pro renews monthly until you cancel from Manage billing. The current period is not refunded, except where the law requires it.
      </p>
    </main>
  );
}
