import React, { useState, useMemo } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { spacing, fontSize } from '../utils/responsive';
import { authService } from '../services/auth';
import { DisplayNameOnboardingScreenProps } from '../types/navigation';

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

export default function DisplayNameOnboardingScreen({
  navigation,
}: DisplayNameOnboardingScreenProps) {
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Get email from auth state to check if it's a school email
  const userEmail = useMemo(() => {
    const user = authService.getCurrentUser();
    return user?.email || '';
  }, []);

  const isSchool = useMemo(() => isSchoolEmail(userEmail), [userEmail]);

  const handleContinue = async () => {
    if (!displayName.trim()) {
      setError('Please enter your name');
      return;
    }

    if (displayName.trim().length < 2) {
      setError('Name must be at least 2 characters');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const result = await authService.updateDisplayName(displayName.trim());

      if (result.success) {
        // Display name has been saved, navigate to home
        // The app's navigation will handle routing based on auth state
        navigation.getParent()?.reset({
          index: 0,
          routes: [{ name: 'Main' }],
        });
      } else {
        setError(result.error || 'Failed to save your name');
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
              <Text style={styles.title}>What's your name?</Text>
              <Text style={styles.subtitle}>
                Help us personalize your learning experience
              </Text>

              {isSchool ? (
                <View style={styles.schoolEmailBadge}>
                  <Ionicons name="school" size={16} color={theme.colors.accent} />
                  <Text style={styles.schoolEmailBadgeText}>
                    Thanks for using your school email!
                  </Text>
                </View>
              ) : (
                <View style={styles.encouragementBadge}>
                  <Ionicons name="rocket" size={16} color={theme.colors.accent} />
                  <Text style={styles.encouragementText}>
                    Ready to level up your learning?
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.form}>
              <TextInput
                style={styles.input}
                placeholder="Enter your name"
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

              <Text style={styles.characterCount}>
                {displayName.length}/50
              </Text>

              {error ? (
                <View style={styles.errorContainer}>
                  <Ionicons name="warning" size={16} color={theme.colors.error} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <TouchableOpacity
                style={[
                  styles.button,
                  (loading || !displayName.trim()) && styles.buttonDisabled,
                ]}
                onPress={handleContinue}
                disabled={loading || !displayName.trim()}
                activeOpacity={0.8}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.buttonText}>Get Started</Text>
                )}
              </TouchableOpacity>

              <Text style={styles.infoText}>
                You can update this later in your settings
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
  },
  schoolEmailBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing(16),
    paddingHorizontal: spacing(12),
    paddingVertical: spacing(8),
    backgroundColor: `${theme.colors.accent}15`,
    borderRadius: 8,
    gap: spacing(8),
  },
  schoolEmailBadgeText: {
    fontSize: fontSize(14),
    color: theme.colors.accent,
    fontWeight: theme.typography.fontWeight.semibold,
  },
  encouragementBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing(16),
    paddingHorizontal: spacing(12),
    paddingVertical: spacing(8),
    backgroundColor: `${theme.colors.accent}15`,
    borderRadius: 8,
    gap: spacing(8),
  },
  encouragementText: {
    fontSize: fontSize(14),
    color: theme.colors.accent,
    fontWeight: theme.typography.fontWeight.semibold,
  },
  form: {
    width: '100%',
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
    marginBottom: spacing(8),
  },
  characterCount: {
    fontSize: fontSize(12),
    color: theme.colors.text.tertiary,
    textAlign: 'right',
    marginBottom: spacing(16),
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
  button: {
    backgroundColor: theme.colors.accent,
    borderRadius: 12,
    paddingVertical: spacing(16),
    alignItems: 'center',
    marginBottom: spacing(16),
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    fontSize: fontSize(16),
    fontWeight: theme.typography.fontWeight.semibold,
    color: '#FFFFFF',
  },
  infoText: {
    fontSize: fontSize(14),
    color: theme.colors.text.tertiary,
    textAlign: 'center',
  },
});
