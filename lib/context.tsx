'use client';

/**
 * React context for managing passphrase and account state
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { EmailAccount, getAllAccounts, decryptCredentials } from './storage';

interface AppContextType {
  passphrase: string | null;
  setPassphrase: (phrase: string | null) => void;
  accounts: EmailAccount[];
  refreshAccounts: () => Promise<void>;
  getDecryptedCreds: (account: EmailAccount) => Promise<{ user: string; pass: string }>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [passphrase, setPassphraseState] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<EmailAccount[]>([]);

  const refreshAccounts = useCallback(async () => {
    const all = await getAllAccounts();
    setAccounts(all);
  }, []);

  // Load accounts on mount (client-side only)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      refreshAccounts();
    }
  }, [refreshAccounts]);

  const setPassphrase = useCallback((phrase: string | null) => {
    setPassphraseState(phrase);
    // Store in sessionStorage for convenience (cleared on browser close)
    if (typeof window !== 'undefined') {
      if (phrase) {
        sessionStorage.setItem('email-inbox-passphrase', phrase);
      } else {
        sessionStorage.removeItem('email-inbox-passphrase');
      }
    }
  }, []);

  // Load passphrase from sessionStorage on mount (client-side only)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = sessionStorage.getItem('email-inbox-passphrase');
      if (stored) {
        setPassphraseState(stored);
      }
    }
  }, []);

  const getDecryptedCreds = useCallback(
    async (account: EmailAccount): Promise<{ user: string; pass: string }> => {
      if (!passphrase) {
        throw new Error('Passphrase required');
      }
      return decryptCredentials(account, passphrase);
    },
    [passphrase]
  );

  return (
    <AppContext.Provider
      value={{
        passphrase,
        setPassphrase,
        accounts,
        refreshAccounts,
        getDecryptedCreds,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within AppProvider');
  }
  return context;
}

