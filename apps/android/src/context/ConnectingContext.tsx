import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  pingHealthWithRetry,
  setConnectingChangeHandler,
  type ConnectingState,
} from '../lib/api';

interface ConnectingContextValue extends ConnectingState {
  retryNow: () => Promise<boolean>;
}

const ConnectingContext = createContext<ConnectingContextValue>({
  isConnecting: false,
  attempt: 0,
  message: null,
  retryNow: async () => false,
});

export function ConnectingProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ConnectingState>({
    isConnecting: false,
    attempt: 0,
    message: null,
  });

  useEffect(() => {
    setConnectingChangeHandler((next) => {
      setState(next);
    });
    return () => setConnectingChangeHandler(null);
  }, []);

  const retryNow = useCallback(async () => {
    setState({ isConnecting: true, attempt: 1, message: 'Connecting to server...' });
    const ok = await pingHealthWithRetry();
    setState({ isConnecting: false, attempt: 0, message: null });
    return ok;
  }, []);

  const value = useMemo<ConnectingContextValue>(
    () => ({ ...state, retryNow }),
    [state, retryNow],
  );

  return <ConnectingContext.Provider value={value}>{children}</ConnectingContext.Provider>;
}

export function useConnecting(): ConnectingContextValue {
  return useContext(ConnectingContext);
}
