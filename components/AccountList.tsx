'use client';

/**
 * Component to list all configured email accounts
 */

import { EmailAccount } from '@/lib/storage';
import { useApp } from '@/lib/context';
import { deleteAccount } from '@/lib/storage';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface AccountListProps {
  onSelectAccount: (account: EmailAccount) => void;
  onEditAccount?: (account: EmailAccount) => void;
}

export default function AccountList({ onSelectAccount, onEditAccount }: AccountListProps) {
  const { accounts, refreshAccounts } = useApp();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this account?')) {
      return;
    }

    setDeletingId(id);
    try {
      await deleteAccount(id);
      await refreshAccounts();
    } catch (err) {
      alert('Failed to delete account: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setDeletingId(null);
    }
  };

  if (accounts.length === 0) {
    return (
      <div className="p-4 text-muted-foreground">
        No accounts configured. Add an account to get started.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {accounts.map((account) => (
        <Card
          key={account.id}
          onClick={() => onSelectAccount(account)}
          className="cursor-pointer hover:bg-accent transition-colors"
        >
          <CardContent className=" flex items-center justify-between">
            <div className='space-x-4'>
              <span className="font-medium">{account.email}</span>
              <span className="text-sm text-muted-foreground">
                {account.protocol.toUpperCase()} • {account.host || 'Auto-detected'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {onEditAccount && (
                <Button
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditAccount(account);
                  }}
                  variant="outline"
                  size="sm"
                >
                  Edit
                </Button>
              )}
              <Button
                onClick={(e) => handleDelete(account.id, e)}
                disabled={deletingId === account.id}
                variant="destructive"
                size="sm"
              >
                {deletingId === account.id ? 'Deleting...' : 'Delete'}
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

