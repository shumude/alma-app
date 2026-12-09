import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../styles/theme';
import { spacing, fontSize } from '../../utils/responsive';

interface ModalHeaderProps {
  title: string;
  onLeftPress?: () => void;
  onRightPress?: () => void;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  leftText?: string;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  rightText?: string;
  rightDisabled?: boolean;
  leftDisabled?: boolean;
  style?: ViewStyle;
  titleStyle?: TextStyle;
  leftStyle?: ViewStyle;
  rightStyle?: ViewStyle;
}

export function ModalHeader({
  title,
  onLeftPress,
  onRightPress,
  leftIcon = 'chevron-back',
  leftText,
  rightIcon,
  rightText = 'Done',
  rightDisabled = false,
  leftDisabled = false,
  style,
  titleStyle,
  leftStyle,
  rightStyle,
}: ModalHeaderProps) {
  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView style={[styles.container, style]} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, spacing(8)) }]}>
        <View style={styles.leftContainer}>
          {onLeftPress && (
            <TouchableOpacity
              onPress={onLeftPress}
              disabled={leftDisabled}
              style={[
                styles.button,
                styles.leftButton,
                leftDisabled && styles.buttonDisabled,
                leftStyle,
              ]}
              activeOpacity={0.7}
            >
              {leftIcon && (
                <Ionicons
                  name={leftIcon}
                  size={28}
                  color={
                    leftDisabled
                      ? theme.colors.text.tertiary
                      : theme.colors.text.primary
                  }
                />
              )}
              {leftText && (
                <Text
                  style={[
                    styles.buttonText,
                    leftDisabled && styles.buttonTextDisabled,
                  ]}
                >
                  {leftText}
                </Text>
              )}
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.titleContainer}>
          <Text
            style={[styles.title, titleStyle]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {title}
          </Text>
        </View>

        <View style={styles.rightContainer}>
          {onRightPress && (
            <TouchableOpacity
              onPress={onRightPress}
              disabled={rightDisabled}
              style={[
                styles.button,
                styles.rightButton,
                !rightDisabled && styles.primaryButton,
                rightDisabled && styles.buttonDisabled,
                rightStyle,
              ]}
              activeOpacity={0.7}
            >
              {rightText && (
                <Text
                  style={[
                    styles.buttonText,
                    !rightDisabled && styles.primaryButtonText,
                    rightDisabled && styles.buttonTextDisabled,
                  ]}
                >
                  {rightText}
                </Text>
              )}
              {rightIcon && (
                <Ionicons
                  name={rightIcon}
                  size={24}
                  color={
                    rightDisabled
                      ? theme.colors.text.tertiary
                      : !rightDisabled
                      ? theme.colors.text.inverse
                      : theme.colors.text.primary
                  }
                />
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: theme.colors.background,
    borderBottomWidth: 0.5,
    borderBottomColor: theme.colors.divider,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing(16),
    paddingBottom: spacing(16),
    minHeight: spacing(56),
  },
  leftContainer: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
  titleContainer: {
    flex: 2,
    alignItems: 'center',
    paddingHorizontal: spacing(16),
  },
  rightContainer: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  title: {
    fontSize: fontSize(17),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.primary,
    textAlign: 'center',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing(12),
    paddingVertical: spacing(8),
    borderRadius: theme.borderRadius.md,
    minHeight: spacing(44),
    minWidth: spacing(44),
  },
  leftButton: {
    marginLeft: -spacing(8),
  },
  rightButton: {
    marginRight: -spacing(8),
    paddingHorizontal: spacing(16),
  },
  primaryButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.full,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    fontSize: fontSize(15),
    fontWeight: theme.typography.fontWeight.medium,
    color: theme.colors.text.primary,
    marginLeft: spacing(4),
  },
  primaryButtonText: {
    color: theme.colors.text.inverse,
    fontWeight: theme.typography.fontWeight.semibold,
  },
  buttonTextDisabled: {
    color: theme.colors.text.tertiary,
  },
});