import React, { useState, useRef, useEffect, useMemo } from 'react';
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
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { spacing, fontSize } from '../utils/responsive';
import { authService } from '../services/auth';
import { OtpVerificationScreenProps } from '../types/navigation';

// --- Reviewer-specific configuration ---
// IMPORTANT: The email used here MUST match the test user you create in Supabase.
const REVIEWER_EMAIL = (process.env.EXPO_PUBLIC_REVIEWER_EMAIL || '').toLowerCase();
// -----------------------------------------

export default function OtpVerificationScreen({
  route,
  navigation,
}: OtpVerificationScreenProps) {
  const email = route.params.email;
  const displayName = route.params.displayName;

  const isReviewerMode = useMemo(() => !!REVIEWER_EMAIL && email.toLowerCase() === REVIEWER_EMAIL, [email]);

  // State for OTP
  const [otpCode, setOtpCode] = useState(['', '', '', '', '', '']);
  const inputRefs = useRef<(TextInput | null)[]>([]);

  // State for Password (Reviewer Mode)
  const [password, setPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resending, setResending] = useState(false);
  const [gradientRotation, setGradientRotation] = useState(0);

  // Simple smooth gradient animation
  useEffect(() => {
    const interval = setInterval(() => {
      setGradientRotation(prev => (prev + 2) % 360);
    }, 30); // ~33fps

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!isReviewerMode) {
      inputRefs.current[0]?.focus();
    }
  }, [isReviewerMode]);

  const handleOtpChange = (text: string, index: number) => {
    setError('');
    if (text && !/^\d+$/.test(text)) return;

    const newCode = [...otpCode];
    newCode[index] = text;
    setOtpCode(newCode);

    if (text && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

    if (text && index === 5 && newCode.every((digit) => digit !== '')) {
      handleVerify(newCode.join(''));
    }
  };

  const handleKeyPress = (key: string, index: number) => {
    if (key === 'Backspace' && !otpCode[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerify = async (codeOrPassword?: string) => {
    const finalInput = codeOrPassword || (isReviewerMode ? password : otpCode.join(''));

    if (isReviewerMode && finalInput.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    } else if (!isReviewerMode && finalInput.length !== 6) {
      setError('Please enter the complete 6-digit code');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const result = isReviewerMode
        ? await authService.login(email, finalInput)
        : await authService.verifyOtp(email, finalInput);

      if (!result.success) {
        setError(result.error || (isReviewerMode ? 'Invalid credentials' : 'Invalid or expired code'));
        if (isReviewerMode) {
          setPassword('');
        } else {
          setOtpCode(['', '', '', '', '', '']);
          inputRefs.current[0]?.focus();
        }
      } else {
        const newUser = authService.getCurrentUser();
        if (newUser?.id) {
          await authService.clearUserDataIfDifferentUser(newUser.id);
        }

        if (!isReviewerMode) {
          try {
            await authService.updateDisplayName(displayName);
          } catch (nameErr) {
            console.error('Failed to save display name:', nameErr);
          }
        }

        navigation.getParent()?.reset({
          index: 0,
          routes: [{ name: 'Main' }],
        });
      }
    } catch (err) {
      setError('Something went wrong. Please try again.');
      isReviewerMode ? setPassword('') : setOtpCode(['', '', '', '', '', '']);
      if (!isReviewerMode) inputRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (isReviewerMode) {
      Alert.alert("Resend not available in reviewer mode.");
      return;
    }
    setError('');
    setResending(true);

    try {
      const result = await authService.signInWithOtp(email);
      if (result.success) {
        setOtpCode(['', '', '', '', '', '']);
        inputRefs.current[0]?.focus();
      } else {
        setError(result.error || 'Failed to resend code');
      }
    } catch (err) {
      setError('Failed to resend code. Please try again.');
    } finally {
      setResending(false);
    }
  };

  const renderOtpInput = () => (
    <View style={styles.codeContainer}>
      {otpCode.map((digit, index) => (
        <TextInput
          key={index}
          ref={(ref) => { if (ref) inputRefs.current[index] = ref; }}
          style={[styles.codeInput, digit !== '' && styles.codeInputFilled]}
          value={digit}
          onChangeText={(text) => handleOtpChange(text, index)}
          onKeyPress={({ nativeEvent: { key } }) => handleKeyPress(key, index)}
          keyboardType="number-pad"
          maxLength={1}
          selectTextOnFocus
          editable={!loading}
        />
      ))}
    </View>
  );

  const renderPasswordInput = () => (
    <TextInput
      style={styles.passwordInput}
      placeholder="Enter Password"
      placeholderTextColor={theme.colors.text.secondary}
      value={password}
      onChangeText={setPassword}
      secureTextEntry
      autoCapitalize="none"
      editable={!loading}
    />
  );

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
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => navigation.goBack()}
              disabled={loading}
              activeOpacity={0.8}
            >
              <Ionicons name="arrow-back" size={24} color={theme.colors.text.primary} />
            </TouchableOpacity>

            <View style={styles.header}>
              <Image
                source={require('../../assets/alma-logo-transparent.png')}
                style={styles.logo}
                resizeMode="contain"
              />
              <Text style={styles.title}>{isReviewerMode ? 'Reviewer Sign-In' : 'Check your email'}</Text>
              {isReviewerMode ? (
                <Text style={styles.subtitle}>
                  Please enter the password provided for the reviewer account.
                </Text>
              ) : (
                <Text style={styles.subtitle}>
                  We sent a verification code to
                  <Text style={styles.email}>{`\n${email}`}</Text>
                </Text>
              )}
            </View>

            <View style={styles.form}>
              {isReviewerMode ? renderPasswordInput() : renderOtpInput()}

              {error ? (
                <View style={styles.errorContainer}>
                  <Ionicons name="warning" size={16} color={theme.colors.error} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <TouchableOpacity
                style={[styles.buttonWrapper, loading && styles.buttonWrapperDisabled]}
                onPress={() => handleVerify()}
                disabled={loading}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={['#9B7EDE', '#0EA5E9', '#9B7EDE']}
                  start={{ x: 0 + 0.3 * Math.sin(gradientRotation * Math.PI / 180), y: 0 + 0.3 * Math.cos(gradientRotation * Math.PI / 180) }}
                  end={{ x: 1 - 0.3 * Math.sin(gradientRotation * Math.PI / 180), y: 1 - 0.3 * Math.cos(gradientRotation * Math.PI / 180) }}
                  style={styles.buttonGradient}
                >
                  <View style={styles.buttonContent}>
                    {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Verify</Text>}
                  </View>
                </LinearGradient>
              </TouchableOpacity>

              {!isReviewerMode && (
                <View style={styles.resendContainer}>
                  <Text style={styles.resendText}>Didn't receive the code? </Text>
                  <TouchableOpacity onPress={handleResend} disabled={resending || loading} activeOpacity={0.8}>
                    {resending ? <ActivityIndicator size="small" color={theme.colors.accent} /> : <Text style={styles.resendLink}>Resend</Text>}
                  </TouchableOpacity>
                </View>
              )}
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
  backButton: {
    position: 'absolute',
    top: spacing(16),
    left: spacing(16),
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.backgroundLight,
    alignItems: 'center',
    justifyContent: 'center',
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
  title: {
    fontSize: fontSize(32),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
    marginBottom: spacing(12),
  },
  subtitle: {
    fontSize: fontSize(16),
    color: theme.colors.text.secondary,
    textAlign: 'center',
    lineHeight: fontSize(22),
  },
  email: {
    color: theme.colors.accent,
    fontWeight: theme.typography.fontWeight.semibold,
  },
  form: {
    width: '100%',
  },
  codeContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing(24),
    gap: spacing(8),
  },
  codeInput: {
    flex: 1,
    aspectRatio: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 12,
    fontSize: fontSize(24),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
    textAlign: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  codeInputFilled: {
    borderColor: theme.colors.accent,
    backgroundColor: 'rgba(155, 126, 222, 0.15)',
  },
  passwordInput: {
    height: 50,
    backgroundColor: theme.colors.backgroundLight,
    borderRadius: 12,
    paddingHorizontal: spacing(16),
    fontSize: fontSize(16),
    color: theme.colors.text.primary,
    borderWidth: 2,
    borderColor: theme.colors.border,
    marginBottom: spacing(24),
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
    shadowOffset: { width: 0, height: 8 },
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
  resendContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  resendText: {
    fontSize: fontSize(14),
    color: theme.colors.text.tertiary,
  },
  resendLink: {
    fontSize: fontSize(14),
    color: theme.colors.accent,
    fontWeight: theme.typography.fontWeight.semibold,
  },
});
