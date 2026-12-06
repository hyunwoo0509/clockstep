export interface AccountUsage {
  plan: 'free' | 'pro';
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string | null;
}

export function AccountPage({
  signedIn,
  usage,
  notice,
  billingEnabled,
  onSignIn,
  onUpgrade,
  onManage,
}: {
  signedIn: boolean;
  usage: AccountUsage | null;
  notice: string;
  billingEnabled: boolean;
  onSignIn: () => void;
  onUpgrade: () => void;
  onManage: () => void;
}) {
  return (
    <main className="page">
      <p className="kicker">Account</p>
      <h1>Plan and billing</h1>
      {!signedIn && (
        <>
          <p className="lede">Sign in to use the 10 free hosted generations. Your own API key still works without an account.</p>
          <button type="button" className="primary" onClick={onSignIn}>
            Sign in
          </button>
        </>
      )}
      {signedIn && usage && (
        <>
          <p className="lede">{usage.plan === 'pro' ? 'Pro' : 'Free'} plan</p>
          <p>
            {usage.plan === 'pro'
              ? `${usage.remaining} of ${usage.limit} generations left this week. Resets Monday 00:00 UTC.`
              : `${usage.remaining} of ${usage.limit} free generations left.`}
          </p>
          <p className="hint">Used {usage.used}.</p>
          <div className="modal-actions">
            {usage.plan === 'free' ? (
              <button type="button" className="primary" disabled={!billingEnabled} onClick={onUpgrade}>
                {billingEnabled ? 'Upgrade to Pro, $9.99/month' : 'Pro coming soon'}
              </button>
            ) : (
              <button type="button" className="primary" onClick={onManage}>
                Manage billing
              </button>
            )}
          </div>
        </>
      )}
      {notice && <p className="status">{notice}</p>}
      <p className="hint">
        Pro renews monthly until you cancel. The current period is not refunded, except where the law requires it.
      </p>
    </main>
  );
}
