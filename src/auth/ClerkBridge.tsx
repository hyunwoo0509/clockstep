import { useAuth, useClerk } from '@clerk/clerk-react';
import { useEffect, type ReactNode } from 'react';
import { setAuthTokenGetter } from './token.js';
import { AuthContext } from './state.js';

export function ClerkBridge({ children }: { children: ReactNode }) {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const clerk = useClerk();
  useEffect(() => {
    setAuthTokenGetter(() => getToken());
    return () => setAuthTokenGetter(null);
  }, [getToken]);
  return (
    <AuthContext.Provider
      value={{
        enabled: true,
        loaded: isLoaded,
        signedIn: Boolean(isSignedIn),
        openSignIn: () => {
          void clerk.openSignIn({});
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
