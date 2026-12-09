import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { TranscriptionProgress } from '../services/transcriptionManager';

interface TranscriptionContextValue {
  isTranscribing: boolean;
  progress: number;
  status: TranscriptionProgress['status'] | null;
  message: string;
  fileName: string;
  startTranscription: (fileName: string) => void;
  updateProgress: (progress: TranscriptionProgress) => void;
  completeTranscription: () => void;
  cancelTranscription: () => void;
}

const TranscriptionContext = createContext<TranscriptionContextValue | undefined>(undefined);

export function TranscriptionProvider({ children }: { children: ReactNode }) {
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<TranscriptionProgress['status'] | null>(null);
  const [message, setMessage] = useState('');
  const [fileName, setFileName] = useState('');

  const startTranscription = useCallback((name: string) => {
    setIsTranscribing(true);
    setProgress(0);
    setStatus('initializing');
    setMessage('Starting transcription...');
    setFileName(name);
  }, []);

  const updateProgress = useCallback((update: TranscriptionProgress) => {
    setProgress(update.progress);
    setStatus(update.status);
    setMessage(update.message);
    
    // Auto-hide after completion
    if (update.status === 'complete') {
      setTimeout(() => {
        completeTranscription();
      }, 2000);
    }
  }, []);

  const completeTranscription = useCallback(() => {
    setIsTranscribing(false);
    setProgress(0);
    setStatus(null);
    setMessage('');
    setFileName('');
  }, []);

  const cancelTranscription = useCallback(() => {
    setIsTranscribing(false);
    setProgress(0);
    setStatus(null);
    setMessage('Transcription cancelled');
    setFileName('');
    
    // Clear message after a moment
    setTimeout(() => {
      setMessage('');
    }, 2000);
  }, []);

  const value: TranscriptionContextValue = {
    isTranscribing,
    progress,
    status,
    message,
    fileName,
    startTranscription,
    updateProgress,
    completeTranscription,
    cancelTranscription,
  };

  return (
    <TranscriptionContext.Provider value={value}>
      {children}
    </TranscriptionContext.Provider>
  );
}

export function useTranscription() {
  const context = useContext(TranscriptionContext);
  if (!context) {
    throw new Error('useTranscription must be used within TranscriptionProvider');
  }
  return context;
}