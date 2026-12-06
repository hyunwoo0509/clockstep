export function Paywall({ onUpgrade, onClose }: { onUpgrade: () => void; onClose: () => void }) {
  return (
    <div className="modal-back">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="paywall-title">
        <p className="kicker">Pro</p>
        <h2 id="paywall-title">$9.99 a month</h2>
        <p>100 hosted generations each week, resetting Monday 00:00 UTC. Cancel anytime.</p>
        <p className="hint">The current period is not refunded, except where the law requires it. Cached reels stay free.</p>
        <div className="modal-actions">
          <button type="button" className="primary" onClick={onUpgrade}>
            Continue to checkout
          </button>
          <button type="button" onClick={onClose}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
