import { ClerkOfflineError } from '@clerk/react/errors';
import { useAuth, useClerk } from '@clerk/react';
import { useEffect, type ReactNode } from 'react';
import { setAuthTokenGetter } from './token.js';
import { AuthContext } from './state.js';

export function ClerkBridge({ children }: { children: ReactNode }) {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const clerk = useClerk();
  useEffect(() => {
    setAuthTokenGetter(async () => {
      try {
        return await getToken();
      } catch (error) {
        if (ClerkOfflineError.is(error)) return null;
        throw error;
      }
    });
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
