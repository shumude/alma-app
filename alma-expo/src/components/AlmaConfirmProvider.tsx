import React, { useState, useEffect } from 'react';
import AlmaConfirm from './AlmaConfirm';
import { alertService } from '../services/alertService';

type ConfirmState = {
  visible: boolean;
  title?: string;
  message: string;
  cancelText?: string;
  confirmText?: string;
  icon?: any;
  iconColor?: string;
  resolve?: (value: boolean) => void;
};

export default function AlmaConfirmProvider({ children }: { children: React.ReactNode }) {
  const [confirmState, setConfirmState] = useState<ConfirmState>({
    visible: false,
    message: '',
  });

  useEffect(() => {
    // Register the confirm callback with the alert service
    alertService.registerConfirm(async (options) => {
      return new Promise<boolean>((resolve) => {
        setConfirmState({
          visible: true,
          title: options.title,
          message: options.message,
          cancelText: options.cancelText,
          confirmText: options.confirmText,
          icon: options.icon as any,
          iconColor: options.iconColor,
          resolve,
        });
      });
    });
  }, []);

  const handleCancel = () => {
    setConfirmState((prev) => ({ ...prev, visible: false }));
    confirmState.resolve?.(false);
  };

  const handleConfirm = () => {
    setConfirmState((prev) => ({ ...prev, visible: false }));
    confirmState.resolve?.(true);
  };

  return (
    <>
      {children}
      <AlmaConfirm
        visible={confirmState.visible}
        title={confirmState.title}
        message={confirmState.message}
        cancelText={confirmState.cancelText}
        confirmText={confirmState.confirmText}
        icon={confirmState.icon}
        iconColor={confirmState.iconColor}
        onCancel={handleCancel}
        onConfirm={handleConfirm}
      />
    </>
  );
}
