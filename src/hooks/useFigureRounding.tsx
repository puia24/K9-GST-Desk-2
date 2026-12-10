import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import {
  FigureRoundMode,
  getActiveFigureRoundMode,
  setActiveFigureRoundMode,
} from '../data/indianStates';

interface FigureRoundingContextValue {
  roundMode: FigureRoundMode;
  setRoundMode: (mode: FigureRoundMode) => void;
}

const FigureRoundingContext = createContext<FigureRoundingContextValue>({
  roundMode: 'exact',
  setRoundMode: () => {},
});

export function FigureRoundingProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [roundMode, setRoundModeState] = useState<FigureRoundMode>(() =>
    getActiveFigureRoundMode()
  );

  const setRoundMode = useCallback((nextMode: FigureRoundMode) => {
    setActiveFigureRoundMode(nextMode);
    setRoundModeState(nextMode);
  }, []);

  const value = useMemo(
    () => ({
      roundMode,
      setRoundMode,
    }),
    [roundMode, setRoundMode]
  );

  return (
    <FigureRoundingContext.Provider value={value}>
      {children}
    </FigureRoundingContext.Provider>
  );
}

export function useFigureRounding() {
  return useContext(FigureRoundingContext);
}
