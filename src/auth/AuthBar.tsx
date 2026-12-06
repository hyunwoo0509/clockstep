import { UserButton, useAuth, useClerk } from '@clerk/clerk-react';
import { useAuthState } from './state.js';

function SignedInBar() {
  const { isSignedIn } = useAuth();
  const { openSignIn } = useClerk();
  if (!isSignedIn) {
    return (
      <button type="button" className="texty" onClick={() => void openSignIn({})}>
        Sign in
      </button>
    );
  }
  return <UserButton afterSignOutUrl="/" />;
}

export function AuthBar() {
  const auth = useAuthState();
  if (!auth.enabled) return null;
  return <SignedInBar />;
}
