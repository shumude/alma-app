import React, { useEffect, useState, useRef, createContext } from 'react';
import { useNavigation } from '@react-navigation/native';
import { WelcomeGuideModal } from './WelcomeGuideModal';
import { FocusGuideTooltip } from './FocusGuideTooltip';
import { onboardingService } from '../services/onboardingService';

export const FocusGuideContext = createContext<{
  showFocusGuide: boolean;
  setShowFocusGuide: (visible: boolean) => void;
  focusGuideStep: number;
  setFocusGuideStep: (step: number) => void;
  setTabNavigationHandler?: (handler: (tab: 'reader' | 'study' | 'practice') => void) => void;
  checkAndShowWelcomeGuide?: () => Promise<void>;
} | null>(null);

interface OnboardingGuideWrapperProps {
  children: React.ReactNode;
}

/**
 * Wrapper component that shows the welcome guide modal once after onboarding
 * Then navigates to AddContent screen
 */
export function OnboardingGuideWrapper({ children }: OnboardingGuideWrapperProps) {
  const navigation = useNavigation();
  const [showGuide, setShowGuide] = useState(false);
  const [showFocusGuide, setShowFocusGuide] = useState(false);
  const [focusGuideStep, setFocusGuideStep] = useState(0);
  const tabNavigationHandlerRef = useRef<((tab: 'reader' | 'study' | 'practice') => void) | null>(null);
  const hasChecked = useRef(false);

  // Don't auto-show guide on mount - let LibraryScreen trigger it
  // This prevents showing the guide before user completes authentication

  const checkAndShowWelcomeGuide = async () => {
    if (hasChecked.current) return;
    hasChecked.current = true;

    const guideCompleted = await onboardingService.hasCompletedGuide();
    console.log('🎯 [OnboardingGuide] Guide completed?', guideCompleted);

    if (!guideCompleted) {
      console.log('🎯 [OnboardingGuide] Showing guide modal');
      // Small delay for smoother transition
      setTimeout(() => {
        setShowGuide(true);
      }, 500);
    } else {
      console.log('🎯 [OnboardingGuide] Guide already completed, skipping');
    }
  };

  const handleGuideComplete = async () => {
    await onboardingService.markGuideCompleted();
    setShowGuide(false);

    // Navigate to AddContent screen after guide
    setTimeout(() => {
      (navigation as any).navigate('AddContent', { fromOnboarding: true });
    }, 300);
  };

  const handleGuideSkip = async () => {
    await onboardingService.markGuideCompleted();
    setShowGuide(false);
    // Don't navigate when skipping - just dismiss the guide
  };

  const handleNavigateTab = (tab: 'reader' | 'study' | 'practice') => {
    if (tabNavigationHandlerRef.current) {
      tabNavigationHandlerRef.current(tab);
    }
  };

  const setTabNavigationHandler = (handler: (tab: 'reader' | 'study' | 'practice') => void) => {
    tabNavigationHandlerRef.current = handler;
  };

  return (
    <FocusGuideContext.Provider value={{ showFocusGuide, setShowFocusGuide, focusGuideStep, setFocusGuideStep, setTabNavigationHandler, checkAndShowWelcomeGuide }}>
      <>
        {children}
        <WelcomeGuideModal visible={showGuide} onComplete={handleGuideComplete} onSkip={handleGuideSkip} />
        <FocusGuideTooltip
          visible={showFocusGuide}
          onDismiss={() => setShowFocusGuide(false)}
          onNavigate={handleNavigateTab}
          onNavigateToLibrary={() => {
            (navigation as any).navigate('Main', { screen: 'Library' });
          }}
          onNavigateToCapture={() => {
            (navigation as any).navigate('Capture');
          }}
        />
      </>
    </FocusGuideContext.Provider>
  );
}
