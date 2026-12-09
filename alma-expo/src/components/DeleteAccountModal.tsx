import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  StyleSheet,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { authService } from '../services/auth';
import { supabase } from '../config/supabase';

interface DeleteAccountModalProps {
  visible: boolean;
  onClose: () => void;
}

type Step = 'warning' | 'otp-sent' | 'verify-otp' | 'deleting';

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({ visible, onClose }) => {
  const [step, setStep] = useState<Step>('warning');
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [canResend, setCanResend] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(30);
  const otpInputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (visible) {
      // Reset state when modal opens
      setStep('warning');
      setOtp('');
      setLoading(false);
      setCanResend(false);
      setResendCountdown(30);
      loadUserEmail();
    }
  }, [visible]);

  useEffect(() => {
    if (step === 'verify-otp' && resendCountdown > 0 && !canResend) {
      const timer = setTimeout(() => {
        setResendCountdown(resendCountdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    } else if (resendCountdown === 0 && !canResend) {
      setCanResend(true);
    }
  }, [step, resendCountdown, canResend]);

  const loadUserEmail = async () => {
    const user = await authService.getCurrentUser();
    if (user?.email) {
      setEmail(user.email);
    }
  };

  const handleSendOTP = async () => {
    setLoading(true);
    try {
      const user = await authService.getCurrentUser();
      if (!user?.email) {
        Alert.alert('Error', 'No email found for this account');
        return;
      }

      // Request an OTP for verification purposes (not sign in)
      const { error } = await supabase.auth.signInWithOtp({
        email: user.email,
        options: {
          shouldCreateUser: false,
        },
      });

      if (error) throw error;

      setStep('verify-otp');
      setCanResend(false);
      setResendCountdown(30);
      // Focus on OTP input after a short delay
      setTimeout(() => {
        otpInputRef.current?.focus();
      }, 300);
    } catch (error: any) {
      console.error('Error sending OTP:', error);
      Alert.alert('Error', 'Failed to send verification code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOTP = async () => {
    setCanResend(false);
    setResendCountdown(30);
    setOtp('');
    await handleSendOTP();
  };

  const handleVerifyAndDelete = async () => {
    if (otp.length !== 6) {
      Alert.alert('Invalid Code', 'Please enter a valid 6-digit code');
      return;
    }

    setLoading(true);
    try {
      const user = await authService.getCurrentUser();
      if (!user?.email) {
        Alert.alert('Error', 'No email found for this account');
        return;
      }

      // Verify the OTP
      const { error: verifyError } = await supabase.auth.verifyOtp({
        email: user.email,
        token: otp,
        type: 'email',
      });

      if (verifyError) {
        Alert.alert('Invalid Code', 'The verification code is incorrect or has expired.');
        setLoading(false);
        return;
      }

      // OTP verified, now get the current session and proceed with deletion
      setStep('deleting');
      
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session) {
        Alert.alert('Error', 'No active session found.');
        setStep('verify-otp');
        setLoading(false);
        return;
      }

      console.log('Session token:', session.access_token.substring(0, 20) + '...');
      
      try {
        // Call the edge function with the current session token
        const { data, error } = await supabase.functions.invoke('delete-account', {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });

        if (error) {
          console.error('Account deletion error:', error);
          Alert.alert(
            'Error',
            'Failed to delete account. Please try again.'
          );
          setStep('verify-otp');
          setLoading(false);
          return;
        }

        if (!data?.success) {
          Alert.alert(
            'Error',
            data?.error || 'Failed to delete account. Please try again.'
          );
          setStep('verify-otp');
          setLoading(false);
          return;
        }

        // Clear local storage
        try {
          const AsyncStorage = require('@react-native-async-storage/async-storage').default;
          await AsyncStorage.clear();
        } catch (storageError) {
          console.warn('Failed to clear local storage:', storageError);
        }

        // Sign out
        await supabase.auth.signOut();
        
        Alert.alert(
          'Account Deleted',
          'Your account has been successfully deleted.',
          [{ text: 'OK', onPress: onClose }]
        );
      } catch (innerError) {
        console.error('Error during deletion:', innerError);
        Alert.alert(
          'Error',
          'An unexpected error occurred during account deletion.'
        );
        setStep('verify-otp');
        setLoading(false);
      }
    } catch (error) {
      console.error('Failed to verify OTP:', error);
      Alert.alert(
        'Error',
        'An unexpected error occurred. Please try again.'
      );
      setStep('verify-otp');
    } finally {
      setLoading(false);
    }
  };

  const renderWarningStep = () => (
    <View style={styles.modalContent}>
      <View style={styles.modalHeader}>
        <Ionicons name="warning" size={48} color="#FF6B6B" />
        <Text style={styles.modalTitle}>Delete Account</Text>
      </View>

      <Text style={styles.modalDescription}>
        Permanently delete your account and all associated data. This action cannot be undone.
      </Text>

      <Text style={styles.warningTitle}>This will delete:</Text>
      <View style={styles.warningList}>
        <Text style={styles.warningItem}>• All your study materials and sources</Text>
        <Text style={styles.warningItem}>• Your notes and documents</Text>
        <Text style={styles.warningItem}>• Generated podcasts and audio files</Text>
        <Text style={styles.warningItem}>• Your groups and collections</Text>
        <Text style={styles.warningItem}>• Usage data and preferences</Text>
      </View>

      <View style={styles.modalActions}>
        <TouchableOpacity
          style={styles.cancelButton}
          onPress={onClose}
          activeOpacity={0.8}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={styles.continueButton}
          onPress={handleSendOTP}
          disabled={loading}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.continueButtonText}>Continue</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderOTPStep = () => (
    <View style={styles.modalContent}>
      <View style={styles.modalHeader}>
        <Ionicons name="mail" size={48} color="#A9F3FF" />
        <Text style={styles.modalTitle}>Verify Your Email</Text>
      </View>

      <Text style={styles.modalDescription}>
        We've sent a 6-digit verification code to:
      </Text>
      <Text style={styles.emailText}>{email}</Text>

      <View style={styles.otpInputContainer}>
        <TextInput
          ref={otpInputRef}
          style={styles.otpInput}
          value={otp}
          onChangeText={setOtp}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="000000"
          placeholderTextColor="rgba(169, 243, 255, 0.3)"
          autoFocus
        />
      </View>

      <TouchableOpacity
        style={styles.resendButton}
        onPress={handleResendOTP}
        disabled={!canResend || loading}
        activeOpacity={0.7}
      >
        <Text style={[styles.resendText, !canResend && styles.resendTextDisabled]}>
          {canResend ? 'Resend Code' : `Resend in ${resendCountdown}s`}
        </Text>
      </TouchableOpacity>

      <View style={styles.modalActions}>
        <TouchableOpacity
          style={styles.cancelButton}
          onPress={onClose}
          activeOpacity={0.8}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={[styles.deleteButton, otp.length !== 6 && styles.deleteButtonDisabled]}
          onPress={handleVerifyAndDelete}
          disabled={loading || otp.length !== 6}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.deleteButtonText}>Delete Account</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderDeletingStep = () => (
    <View style={styles.modalContent}>
      <View style={styles.modalHeader}>
        <ActivityIndicator size="large" color="#FF6B6B" />
        <Text style={styles.modalTitle}>Deleting Account...</Text>
      </View>
      <Text style={styles.modalDescription}>
        Please wait while we delete your account and all associated data.
      </Text>
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.modalOverlay}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => {
            if (step === 'warning' || step === 'verify-otp') {
              Keyboard.dismiss();
              onClose();
            }
          }}
        />
        <View style={styles.modalContainer}>
          <View style={styles.modalInner}>
            {step === 'warning' && renderWarningStep()}
            {(step === 'otp-sent' || step === 'verify-otp') && renderOTPStep()}
            {step === 'deleting' && renderDeletingStep()}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  modalContainer: {
    width: '90%',
    maxWidth: 400,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  modalInner: {
    padding: 28,
  },
  modalContent: {
    alignItems: 'center',
  },
  modalHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: '#FFFFFF',
    marginTop: 16,
    textAlign: 'center',
  },
  modalDescription: {
    fontSize: 15,
    color: '#999999',
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 22,
  },
  emailText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 20,
  },
  warningTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 12,
    alignSelf: 'flex-start',
  },
  warningList: {
    alignSelf: 'stretch',
    marginBottom: 28,
  },
  warningItem: {
    fontSize: 14,
    color: '#888888',
    marginBottom: 8,
    lineHeight: 20,
  },
  otpInputContainer: {
    width: '100%',
    marginBottom: 16,
  },
  otpInput: {
    backgroundColor: '#242424',
    borderRadius: 16,
    padding: 18,
    fontSize: 28,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
    letterSpacing: 10,
    borderWidth: 1,
    borderColor: '#333333',
  },
  resendButton: {
    marginBottom: 20,
    paddingVertical: 8,
  },
  resendText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#888888',
    textAlign: 'center',
  },
  resendTextDisabled: {
    color: '#555555',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#2a2a2a',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#333333',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  continueButton: {
    flex: 1,
    backgroundColor: '#dc2626',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    borderWidth: 0,
  },
  continueButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  deleteButton: {
    flex: 1,
    backgroundColor: '#dc2626',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    borderWidth: 0,
  },
  deleteButtonDisabled: {
    opacity: 0.4,
  },
  deleteButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
