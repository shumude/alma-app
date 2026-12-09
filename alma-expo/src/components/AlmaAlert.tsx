import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

export interface AlertAction {
  text: string;
  onPress: () => void;
  style?: 'default' | 'cancel' | 'destructive';
}

interface AlmaAlertProps {
  visible: boolean;
  title?: string;
  message: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  onDismiss: () => void;
  actions?: AlertAction[];
}

export default function AlmaAlert({
  visible,
  title,
  message,
  icon = 'alert-circle',
  iconColor = '#98DDE4',
  onDismiss,
  actions,
}: AlmaAlertProps) {
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.9);

  useEffect(() => {
    if (visible) {
      opacity.value = withTiming(1, { duration: 200 });
      scale.value = withTiming(1, { duration: 200 });
    } else {
      opacity.value = withTiming(0, { duration: 150 });
      scale.value = withTiming(0.9, { duration: 150 });
    }
  }, [visible]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={onDismiss}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onDismiss} />

        <Animated.View style={[styles.alertContainer, animatedStyle]}>
          {/* Alert Card */}
          <View style={styles.alertCard}>
            {/* Icon */}
            {icon && (
              <View style={[styles.iconContainer, { backgroundColor: `${iconColor}10` }]}>
                <Ionicons name={icon} size={18} color={iconColor} />
              </View>
            )}

            {/* Content */}
            <View style={styles.contentContainer}>
              {title && <Text style={styles.title}>{title}</Text>}
              <Text style={styles.message}>{message}</Text>
            </View>

            {/* Buttons */}
            {actions && actions.length > 0 ? (
              <View style={styles.buttonsContainer}>
                {actions.map((action, index) => (
                  <TouchableOpacity
                    key={index}
                    style={[
                      styles.actionButton,
                      action.style === 'cancel' && styles.cancelButton,
                      action.style === 'destructive' && styles.destructiveButton,
                    ]}
                    onPress={() => {
                      action.onPress();
                      onDismiss();
                    }}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.actionButtonText,
                        action.style === 'cancel' && styles.cancelButtonText,
                        action.style === 'destructive' && styles.destructiveButtonText,
                      ]}
                    >
                      {action.text}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              /* OK Button (default) */
              <TouchableOpacity style={styles.okButton} onPress={onDismiss} activeOpacity={0.8}>
                <Text style={styles.okButtonText}>OK</Text>
              </TouchableOpacity>
            )}

            {/* Subtle fog overlay */}
            <View style={styles.fogOverlay} pointerEvents="none" />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  alertContainer: {
    width: '85%',
    maxWidth: 340,
  },
  alertCard: {
    position: 'relative',
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.15)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 5,
  },
  fogOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    pointerEvents: 'none',
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.15)',
  },
  contentContainer: {
    marginBottom: 24,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255, 255, 255, 0.8)',
    textAlign: 'center',
  },
  okButton: {
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    alignItems: 'center',
  },
  okButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#98DDE4',
    letterSpacing: 0.3,
  },
  buttonsContainer: {
    flexDirection: 'column',
    gap: 10,
  },
  actionButton: {
    width: '100%',
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#98DDE4',
    letterSpacing: 0.3,
  },
  cancelButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  cancelButtonText: {
    color: 'rgba(255, 255, 255, 0.6)',
  },
  destructiveButton: {
    backgroundColor: 'rgba(255, 59, 48, 0.15)',
    borderColor: 'rgba(255, 59, 48, 0.3)',
  },
  destructiveButtonText: {
    color: '#FF3B30',
  },
});
