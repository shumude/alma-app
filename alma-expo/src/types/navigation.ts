import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { CompositeScreenProps } from '@react-navigation/native';

// Auth Navigator Params
export type AuthStackParamList = {
  EmailInput: undefined;
  OtpVerification: { email: string; displayName: string };
  DisplayNameOnboarding: undefined;
};

// Root Navigator Params
export type RootStackParamList = {
  Welcome: undefined;
  Auth: undefined;
  Main: undefined;
  AddContent: { fromOnboarding?: boolean } | undefined;
  Practice: undefined;
};

// Tab Navigator Params
export type MainTabsParamList = {
  Library: undefined;
  Focus: undefined;
  Capture: undefined;
  Settings: undefined;
};

// Screen Props Types
export type WelcomeScreenProps = NativeStackScreenProps<RootStackParamList, 'Welcome'>;
export type EmailInputScreenProps = NativeStackScreenProps<AuthStackParamList, 'EmailInput'>;
export type OtpVerificationScreenProps = NativeStackScreenProps<AuthStackParamList, 'OtpVerification'>;
export type DisplayNameOnboardingScreenProps = NativeStackScreenProps<AuthStackParamList, 'DisplayNameOnboarding'>;

export type LibraryScreenProps = CompositeScreenProps<
  BottomTabScreenProps<MainTabsParamList, 'Library'>,
  NativeStackScreenProps<RootStackParamList>
>;

export type FocusScreenProps = CompositeScreenProps<
  BottomTabScreenProps<MainTabsParamList, 'Focus'>,
  NativeStackScreenProps<RootStackParamList>
>;

export type CaptureScreenProps = CompositeScreenProps<
  BottomTabScreenProps<MainTabsParamList, 'Capture'>,
  NativeStackScreenProps<RootStackParamList>
>;

export type SettingsScreenProps = CompositeScreenProps<
  BottomTabScreenProps<MainTabsParamList, 'Settings'>,
  NativeStackScreenProps<RootStackParamList>
>;

export type AddContentScreenProps = NativeStackScreenProps<RootStackParamList, 'AddContent'>;
export type PracticeScreenProps = NativeStackScreenProps<RootStackParamList, 'Practice'>;
