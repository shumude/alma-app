import React, { createContext, useContext, useState, useCallback } from 'react';
import { UploadPolicy } from '../services/networkSettings';
import AlmaAlert from '../components/AlmaAlert';

interface UploadPolicyContextType {
  showUploadPolicyPrompt: (fileSize: number, onDecision: (policy: UploadPolicy) => void) => void;
}

const UploadPolicyContext = createContext<UploadPolicyContextType | null>(null);

export const useUploadPolicy = () => {
  const context = useContext(UploadPolicyContext);
  if (!context) {
    throw new Error('useUploadPolicy must be used within UploadPolicyProvider');
  }
  return context;
};

interface PromptState {
  visible: boolean;
  fileSize: number;
  onDecision?: (policy: UploadPolicy) => void;
}

export const UploadPolicyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [promptState, setPromptState] = useState<PromptState>({
    visible: false,
    fileSize: 0,
  });

  const showUploadPolicyPrompt = useCallback(
    (fileSize: number, onDecision: (policy: UploadPolicy) => void) => {
      console.log('📡 Showing upload policy prompt');
      setPromptState({
        visible: true,
        fileSize,
        onDecision,
      });
    },
    []
  );

  const handlePolicyDecision = (policy: UploadPolicy) => {
    console.log(`📡 User chose policy: ${policy}`);
    promptState.onDecision?.(policy);
    setPromptState({ visible: false, fileSize: 0 });
  };

  return (
    <UploadPolicyContext.Provider value={{ showUploadPolicyPrompt }}>
      {children}

      {/* Upload Policy Prompt Alert */}
      <AlmaAlert
        visible={promptState.visible}
        title="Upload Over Cellular?"
        message={`This is a large file (${(promptState.fileSize / 1024 / 1024).toFixed(1)}MB) and requires upload.\n\nWhat's your preference?`}
        icon="cloud-upload"
        iconColor="#FF9500"
        onDismiss={() => setPromptState({ visible: false, fileSize: 0 })}
        actions={[
          {
            text: 'WiFi Only',
            style: 'default',
            onPress: () => handlePolicyDecision('wifi-only'),
          },
          {
            text: 'Allow Cellular',
            style: 'default',
            onPress: () => handlePolicyDecision('cellular-allowed'),
          },
          {
            text: 'Ask Each Time',
            style: 'cancel',
            onPress: () => handlePolicyDecision('ask-me'),
          },
        ]}
      />
    </UploadPolicyContext.Provider>
  );
};
