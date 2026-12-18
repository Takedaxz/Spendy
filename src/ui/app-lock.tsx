import {
  createContext,
  use,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  phaseZeroNative,
  type AppLockState,
} from '../services/phase-zero/native';

const AppLockContext = createContext<{
  state: AppLockState | undefined;
  unavailable: boolean;
}>({ state: undefined, unavailable: false });

export function AppLockProvider({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  const [state, setState] = useState<AppLockState>();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    function receive(next: AppLockState): void {
      if (!active) return;
      setState((current) =>
        !current || next.revision >= current.revision ? next : current,
      );
      setUnavailable(false);
    }
    const module = phaseZeroNative();
    const subscription = module.addListener('appLockChanged', receive);
    void module.getAppLockState().then(receive, () => {
      if (active) setUnavailable(true);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return (
    <AppLockContext.Provider value={{ state, unavailable }}>
      {children}
    </AppLockContext.Provider>
  );
}

export function useAppLock(): {
  state: AppLockState | undefined;
  unavailable: boolean;
} {
  return use(AppLockContext);
}

export function useRevealAppContent(revision: number | undefined): void {
  useEffect(() => {
    if (revision === undefined) return;
    const frame = requestAnimationFrame(() => {
      void phaseZeroNative()
        .revealAppContent(revision)
        .catch(() => {
          // Keep the native privacy cover visible if the acknowledgment fails.
        });
    });
    return () => cancelAnimationFrame(frame);
  }, [revision]);
}
