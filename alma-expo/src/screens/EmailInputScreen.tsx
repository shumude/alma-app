import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Image,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { spacing, fontSize } from '../utils/responsive';
import { authService } from '../services/auth';
import { EmailInputScreenProps } from '../types/navigation';

// Common school email domains
const SCHOOL_EMAIL_DOMAINS = [
  '.edu',
  '.ac.uk',
  '.school',
  '.edu.au',
  '.ac.in',
  '.edu.br',
  '.edu.mx',
  '.ac.jp',
  '.ac.nz',
  '.edu.sg',
];

function isSchoolEmail(email: string): boolean {
  const emailLower = email.toLowerCase().trim();
  return SCHOOL_EMAIL_DOMAINS.some(domain => emailLower.endsWith(domain));
}

export default function EmailInputScreen({ navigation }: EmailInputScreenProps) {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('.edu');
  const [emailInput, setEmailInput] = useState('.edu');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [gradientRotation, setGradientRotation] = useState(0);

  const isSchool = useMemo(() => isSchoolEmail(email), [email]);

  // Track what user actually typed
  const handleEmailChange = (text: string) => {
    setEmailInput(text);
    setError('');
    setEmail(text);
  };

  // Simple smooth animation
  useEffect(() => {
    const interval = setInterval(() => {
      setGradientRotation(prev => (prev + 2) % 360);
    }, 30); // ~33fps

    return () => clearInterval(interval);
  }, []);

  const handleSendCode = async () => {
    // Validate display name
    if (!displayName.trim()) {
      setError('Please enter your name');
      return;
    }

    if (displayName.trim().length < 2) {
      setError('Name must be at least 2 characters');
      return;
    }

    const finalEmail = email.trim().toLowerCase();

    if (!finalEmail) {
      setError('Please enter your email address');
      return;
    }

    if (!finalEmail.includes('@')) {
      setError('Please enter a valid email address');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const result = await authService.signInWithOtp(finalEmail);

      if (result.success) {
        // Navigate to OTP verification with email and name as parameters
        navigation.navigate('OtpVerification', {
          email: finalEmail,
          displayName: displayName.trim(),
        });
      } else {
        setError(result.error || 'Failed to send verification code');
      }
    } catch (err) {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <LinearGradient
      colors={[theme.colors.background, theme.colors.backgroundLight]}
      style={styles.container}
    >
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardView}
        >
          <View style={styles.content}>
            <View style={styles.header}>
              <Image
                source={require('../../assets/alma-logo-transparent.png')}
                style={styles.logo}
                resizeMode="contain"
              />
              <Text style={styles.title}>Let's Get Started</Text>
              <Text style={styles.subtitle}>
                Enter your name and email
              </Text>
              <Text style={styles.encouragementText}>
                Pro tip: Use your school email for the best experience
              </Text>
            </View>

            <View style={styles.form}>
              <TextInput
                style={styles.input}
                placeholder="Your name"
                placeholderTextColor={theme.colors.text.tertiary}
                value={displayName}
                onChangeText={(text) => {
                  setDisplayName(text);
                  setError('');
                }}
                maxLength={50}
                editable={!loading}
                autoFocus={true}
              />

              <View style={styles.emailInputContainer}>
                <TextInput
                  style={styles.input}
                  placeholder="Email address"
                  placeholderTextColor={theme.colors.text.tertiary}
                  value={emailInput}
                  onChangeText={handleEmailChange}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
                  scrollEnabled={true}
                />
              </View>

              {error ? (
                <View style={styles.errorContainer}>
                  <Ionicons name="warning" size={16} color={theme.colors.error} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <TouchableOpacity
                style={[styles.buttonWrapper, loading && styles.buttonWrapperDisabled]}
                onPress={handleSendCode}
                disabled={loading}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={['#9B7EDE', '#0EA5E9', '#9B7EDE']}
                  start={{
                    x: 0 + 0.3 * Math.sin(gradientRotation * Math.PI / 180),
                    y: 0 + 0.3 * Math.cos(gradientRotation * Math.PI / 180)
                  }}
                  end={{
                    x: 1 - 0.3 * Math.sin(gradientRotation * Math.PI / 180),
                    y: 1 - 0.3 * Math.cos(gradientRotation * Math.PI / 180)
                  }}
                  style={styles.buttonGradient}
                >

                  <View style={styles.buttonContent}>
                    {loading ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <>
                        <Text style={styles.buttonText}>Continue</Text>
                        <Ionicons
                          name="arrow-forward"
                          size={18}
                          color="#FFFFFF"
                          style={styles.buttonIcon}
                        />
                      </>
                    )}
                  </View>
                </LinearGradient>
              </TouchableOpacity>

              <Text style={styles.infoText}>
                We'll send you a verification code to sign in
              </Text>

              <Text style={styles.termsText}>
                By continuing, you agree to our{' '}
                <Text
                  style={styles.termsLink}
                  onPress={() => Linking.openURL('https://almaapp.xyz/terms-of-service')}
                >
                  Terms of Service
                </Text>
                {' '}and{' '}
                <Text
                  style={styles.termsLink}
                  onPress={() => Linking.openURL('https://almaapp.xyz/privacy-policy')}
                >
                  Privacy Policy
                </Text>
              </Text>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing(32),
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing(48),
  },
  logo: {
    width: 120,
    height: 120,
    marginBottom: spacing(16),
  },
  icon: {
    marginBottom: spacing(16),
  },
  title: {
    fontSize: fontSize(32),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
    marginBottom: spacing(8),
  },
  subtitle: {
    fontSize: fontSize(16),
    color: theme.colors.text.secondary,
    textAlign: 'center',
    marginBottom: spacing(12),
  },
  encouragementText: {
    fontSize: fontSize(13),
    color: theme.colors.accent,
    textAlign: 'center',
    fontWeight: theme.typography.fontWeight.semibold,
  },
  form: {
    width: '100%',
  },
  emailInputContainer: {
    position: 'relative',
    marginBottom: spacing(16),
  },
  input: {
    backgroundColor: theme.colors.backgroundLight,
    borderRadius: 12,
    paddingHorizontal: spacing(16),
    paddingVertical: spacing(16),
    fontSize: fontSize(16),
    color: theme.colors.text.primary,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  autofillSuggestion: {
    position: 'absolute',
    left: spacing(16),
    top: spacing(16),
    fontSize: fontSize(16),
    color: theme.colors.text.tertiary,
    pointerEvents: 'none',
  },
  schoolEmailContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing(16),
    gap: spacing(8),
    backgroundColor: `${theme.colors.accent}15`,
    paddingHorizontal: spacing(12),
    paddingVertical: spacing(10),
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.accent,
  },
  schoolEmailText: {
    fontSize: fontSize(14),
    color: theme.colors.accent,
    flex: 1,
    fontWeight: theme.typography.fontWeight.semibold,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing(16),
    gap: spacing(8),
  },
  errorText: {
    fontSize: fontSize(14),
    color: theme.colors.error,
    flex: 1,
  },
  buttonWrapper: {
    marginBottom: spacing(16),
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 8,
    },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 12,
  },
  buttonWrapperDisabled: {
    opacity: 0.6,
  },
  buttonGradient: {
    paddingVertical: spacing(16),
    paddingHorizontal: spacing(24),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(8),
  },
  buttonText: {
    fontSize: fontSize(18),
    fontWeight: theme.typography.fontWeight.bold,
    color: '#FFFFFF',
  },
  buttonIcon: {
    marginLeft: spacing(4),
  },
  iridiscentOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  infoText: {
    fontSize: fontSize(14),
    color: theme.colors.text.tertiary,
    textAlign: 'center',
    marginBottom: spacing(12),
  },
  termsText: {
    fontSize: fontSize(11),
    color: theme.colors.text.tertiary,
    textAlign: 'center',
    lineHeight: fontSize(16),
    marginTop: spacing(8),
  },
  termsLink: {
    color: theme.colors.text.tertiary,
    textDecorationLine: 'underline',
  },
});
