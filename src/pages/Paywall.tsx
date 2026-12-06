export function Paywall({
  billingEnabled,
  onUpgrade,
  onClose,
}: {
  billingEnabled: boolean;
  onUpgrade: () => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-back">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="paywall-title">
        <p className="kicker">Pro</p>
        <h2 id="paywall-title">$9.99 a month</h2>
        <p>100 hosted generations each week, resetting Monday 00:00 UTC. Cancel anytime.</p>
        <p className="hint">The current period is not refunded, except where the law requires it. Cached reels stay free.</p>
        <div className="modal-actions">
          <button type="button" className="primary" disabled={!billingEnabled} onClick={onUpgrade}>
            {billingEnabled ? 'Continue to checkout' : 'Pro coming soon'}
          </button>
          <button type="button" onClick={onClose}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
