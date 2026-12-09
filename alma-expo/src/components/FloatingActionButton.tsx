import React from 'react';
import { TouchableOpacity, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { LiquidGlassView } from '@callstack/liquid-glass';
import { useBottomSpacing } from '../utils/useBottomSpacing';
import { LIQUID_GLASS_AVAILABLE } from '../utils/deviceCapabilities';

interface FloatingActionButtonProps {
  onPress: () => void;
}

export const FloatingActionButton: React.FC<FloatingActionButtonProps> = ({
  onPress,
}) => {
  const bottomSpacing = useBottomSpacing();



  return (
    <TouchableOpacity
      style={[styles.fab, { bottom: bottomSpacing + 20 }]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      {LIQUID_GLASS_AVAILABLE ? (
        <LiquidGlassView
          style={styles.blurView}
          effect="regular"
          colorScheme="dark"
          interactive={true}
        >
          <LinearGradient
            colors={['rgba(100, 150, 255, 0.15)', 'rgba(255, 255, 255, 0.05)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.fabContent}
          >
            <Ionicons name="add" size={28} color="#FFFFFF" />
          </LinearGradient>
        </LiquidGlassView>
      ) : (
        <BlurView intensity={40} tint="dark" style={styles.blurView}>
          <LinearGradient
            colors={['rgba(100, 150, 255, 0.15)', 'rgba(255, 255, 255, 0.05)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.fabContent}
          >
            <Ionicons name="add" size={28} color="#FFFFFF" />
          </LinearGradient>
        </BlurView>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
  blurView: {
    width: '100%',
    height: '100%',
    borderRadius: 28,
    overflow: 'hidden',
  },
  fabContent: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 30, 40, 0.4)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 28,
  },
});
