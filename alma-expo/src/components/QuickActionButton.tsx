import React from 'react';
import { Text, TouchableOpacity, StyleSheet } from 'react-native';

interface QuickActionButtonProps {
  title: string;
  onPress: () => void;
}

export const QuickActionButton: React.FC<QuickActionButtonProps> = ({
  title,
  onPress,
}) => {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
      <Text style={styles.text}>{title}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  text: {
    color: '#8E8E93',
    fontSize: 14,
    fontWeight: '500',
  },
});