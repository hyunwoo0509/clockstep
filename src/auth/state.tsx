import { createContext, useContext } from 'react';

export interface AuthState {
  enabled: boolean;
  loaded: boolean;
  signedIn: boolean;
  openSignIn: () => void;
}

const defaultState: AuthState = {
  enabled: false,
  loaded: true,
  signedIn: false,
  openSignIn: () => undefined,
};

export const AuthContext = createContext<AuthState>(defaultState);

export function useAuthState(): AuthState {
  return useContext(AuthContext);
}
