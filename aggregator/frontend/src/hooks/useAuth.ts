// This tab's Internet Identity session. Builds an actor for whichever
// identity is active — anonymous while nobody's logged in (still usable
// for every public query: listGames/getGame/getBanner/getProfile), the
// real principal once a login resolves — and exposes login()/logout(),
// which reload the page on success (the simplest way for a freshly
// authenticated identity to take effect everywhere at once; the same
// approach `@research-ag/duel-game-core/identity.ts` uses for the same reason).

import { useCallback, useEffect, useState } from "react";
import { AuthClient } from "@icp-sdk/auth/client";
import type { Identity } from "@icp-sdk/core/agent";
import {
  type DelegationIdentity,
  isDelegationValid,
} from "@icp-sdk/core/identity";
import type { Principal } from "@icp-sdk/core/principal";

import { createActor } from "../api";
import type { AggregatorActor } from "../types";

// A popup, not a tab: a tab hides this page, Chrome then throttles its
// timers, and the signer's 2 s heartbeat closes Internet Identity
// before it answers.
const POPUP_FEATURES = "toolbar=0,location=0,menubar=0,width=500,height=700";

// A login lasts 30 days (Internet Identity's maximum; the library's default
// is 8 hours), and idleness never signs out: by default the client signs
// out and reloads after 10 minutes without input.
const SESSION_TTL_NS = 30n * 24n * 60n * 60n * 1_000_000_000n;

export interface Auth {
  loading: boolean;
  isLoggedIn: boolean;
  principal?: Principal;
  /// The login's identity, for calls to other canisters (wallet.ts).
  identity?: Identity;
  actor?: AggregatorActor;
  /// Why the last login failed, until the next attempt or a dismiss.
  loginError?: string;
  login(): Promise<void>;
  logout(): Promise<void>;
  dismissLoginError(): void;
}

export function useAuth(): Auth {
  const [loading, setLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [principal, setPrincipal] = useState<Principal | undefined>(undefined);
  const [identity, setIdentity] = useState<Identity | undefined>(undefined);
  const [actor, setActor] = useState<AggregatorActor | undefined>(undefined);
  const [authClient, setAuthClient] = useState<AuthClient | undefined>(
    undefined
  );
  const [loginError, setLoginError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const client = new AuthClient({
        windowOpenerFeatures: POPUP_FEATURES,
        idleOptions: { disableIdle: true },
      });
      if (cancelled) return;
      const loggedIn = client.isAuthenticated();
      const identity = loggedIn ? await client.getIdentity() : undefined;
      const builtActor = await createActor(identity);
      if (cancelled) return;
      setAuthClient(client);
      setIsLoggedIn(loggedIn);
      setPrincipal(identity?.getPrincipal());
      setIdentity(identity);
      setActor(builtActor);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // With idleness off, nothing else notices this tab's login running out:
  // check the delegation its actor holds (the client's storage is shared, so
  // isAuthenticated() can reflect another tab's newer login), and reload once
  // it has expired. Sign out only when no other tab has signed in since.
  useEffect(() => {
    if (!authClient || !identity || !("getDelegation" in identity)) return;
    const chain = (identity as DelegationIdentity).getDelegation();
    const check = () => {
      if (isDelegationValid(chain)) return;
      if (authClient.isAuthenticated()) location.reload();
      // reload even when signing out fails: the reloaded page starts signed out
      else void authClient.signOut().finally(() => location.reload());
    };
    const interval = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
    };
  }, [authClient, identity]);

  const login = useCallback(async () => {
    if (!authClient) return;
    setLoginError(undefined);
    try {
      await authClient.signIn({ maxTimeToLive: SESSION_TTL_NS });
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : String(err));
      return;
    }
    location.reload();
  }, [authClient]);

  const logout = useCallback(async () => {
    if (!authClient) return;
    await authClient.signOut();
    location.reload();
  }, [authClient]);

  const dismissLoginError = useCallback(() => setLoginError(undefined), []);

  return {
    loading,
    isLoggedIn,
    principal,
    identity,
    actor,
    loginError,
    login,
    logout,
    dismissLoginError,
  };
}
