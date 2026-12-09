import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { Source } from '../types';

type FocusMode = 'main' | 'focus';
type FocusTab = 'reader' | 'study' | 'practice';

interface NavigationContextType {
  focusHasContent: boolean;
  setFocusHasContent: (hasContent: boolean) => void;
  focusMode: FocusMode;
  setFocusMode: (mode: FocusMode) => void;
  activeFocusTab: FocusTab;
  setActiveFocusTab: (tab: FocusTab) => void;
  isAskViewOpen: boolean;
  setIsAskViewOpen: (isOpen: boolean) => void;
  currentSource: Source | null;
  setCurrentSource: (source: Source | null) => void;
  hasTranscript: boolean;
  setHasTranscript: (hasTranscript: boolean) => void;
  showTabBarBackdrop: boolean;
  setShowTabBarBackdrop: (show: boolean) => void;
  tabBarBackdropMultiplier: number;
  setTabBarBackdropMultiplier: (multiplier: number) => void;
}

const NavigationContext = createContext<NavigationContextType | undefined>(undefined);

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const [focusHasContent, setFocusHasContent] = useState(false);
  const [focusMode, setFocusMode] = useState<FocusMode>('main');
  const [activeFocusTab, setActiveFocusTab] = useState<FocusTab>('reader');
  const [isAskViewOpen, setIsAskViewOpen] = useState(false);
  const [currentSource, setCurrentSource] = useState<Source | null>(null);
  const [hasTranscript, setHasTranscript] = useState(false);
  const [showTabBarBackdrop, setShowTabBarBackdrop] = useState(false);
  const [tabBarBackdropMultiplier, setTabBarBackdropMultiplier] = useState(2.3);

  const setFocusHasContentCallback = useCallback((hasContent: boolean) => {
    setFocusHasContent(hasContent);
  }, []);

  const setFocusModeCallback = useCallback((mode: FocusMode) => {
    setFocusMode(mode);
  }, []);

  const setActiveFocusTabCallback = useCallback((tab: FocusTab) => {
    setActiveFocusTab(tab);
  }, []);

  const setIsAskViewOpenCallback = useCallback((isOpen: boolean) => {
    setIsAskViewOpen(isOpen);
  }, []);

  const setCurrentSourceCallback = useCallback((source: Source | null) => {
    setCurrentSource(source);
  }, []);

  const setHasTranscriptCallback = useCallback((hasTranscript: boolean) => {
    setHasTranscript(hasTranscript);
  }, []);

  const setShowTabBarBackdropCallback = useCallback((show: boolean) => {
    setShowTabBarBackdrop(show);
  }, []);

  const setTabBarBackdropMultiplierCallback = useCallback((multiplier: number) => {
    setTabBarBackdropMultiplier(multiplier);
  }, []);

  const contextValue = useMemo<NavigationContextType>(() => ({
    focusHasContent,
    setFocusHasContent: setFocusHasContentCallback,
    focusMode,
    setFocusMode: setFocusModeCallback,
    activeFocusTab,
    setActiveFocusTab: setActiveFocusTabCallback,
    isAskViewOpen,
    setIsAskViewOpen: setIsAskViewOpenCallback,
    currentSource,
    setCurrentSource: setCurrentSourceCallback,
    hasTranscript,
    setHasTranscript: setHasTranscriptCallback,
    showTabBarBackdrop,
    setShowTabBarBackdrop: setShowTabBarBackdropCallback,
    tabBarBackdropMultiplier,
    setTabBarBackdropMultiplier: setTabBarBackdropMultiplierCallback,
  }), [
    focusHasContent,
    setFocusHasContentCallback,
    focusMode,
    setFocusModeCallback,
    activeFocusTab,
    setActiveFocusTabCallback,
    isAskViewOpen,
    setIsAskViewOpenCallback,
    currentSource,
    setCurrentSourceCallback,
    hasTranscript,
    setHasTranscriptCallback,
    showTabBarBackdrop,
    setShowTabBarBackdropCallback,
    tabBarBackdropMultiplier,
    setTabBarBackdropMultiplierCallback,
  ]);

  return (
    <NavigationContext.Provider value={contextValue}>
      {children}
    </NavigationContext.Provider>
  );
}

export function useNavigation() {
  const context = useContext(NavigationContext);
  if (context === undefined) {
    throw new Error('useNavigation must be used within a NavigationProvider');
  }
  return context;
}
