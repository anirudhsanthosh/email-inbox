'use client';

/**
 * Component to view messages for a specific account
 */

import { useState, useId } from 'react';
import { useApp } from '@/lib/context';
import type { EmailAccount } from '@/lib/storage';
import type { EmailMessage } from '@/lib/types';
import { useMessages, useMessage, useSearchMessages, useRefreshMessages, useMailboxes } from '@/lib/queries';
import MessageList from './MessageList';
import MessageView from './MessageView';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface AccountViewProps {
  account: EmailAccount;
  accounts: EmailAccount[];
  onBack: () => void;
  onAccountChange: (account: EmailAccount) => void;
}

export default function AccountView({ account, accounts, onBack, onAccountChange }: AccountViewProps) {
  const { passphrase } = useApp();
  const limitId = useId();
  const unreadId = useId();
  const sinceId = useId();
  const mailboxId = useId();
  const [selectedMessage, setSelectedMessage] = useState<EmailMessage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMailbox, setSelectedMailbox] = useState('INBOX');
  const [options, setOptions] = useState({
    limit: 50,
    unread: false,
    since: '',
    mailbox: 'INBOX',
  });
  
  // Fetch mailboxes for this account
  const { data: mailboxes = [], isLoading: loadingMailboxes } = useMailboxes(account, !!passphrase);

  // Use TanStack Query hooks
  const refreshMutation = useRefreshMessages();
  const isSearching = !!searchQuery.trim();
  
  // Update options when mailbox changes
  const currentOptions = { ...options, mailbox: selectedMailbox };
  
  // Always call both hooks (React hooks must be called unconditionally)
  const messagesQuery = useMessages(account, currentOptions, !!passphrase && !isSearching);
  const searchQuery_result = useSearchMessages(account, searchQuery, { limit: options.limit, mailbox: selectedMailbox }, !!passphrase && isSearching);
  
  // Use the appropriate query result
  const { data: messages = [], isLoading: loading, error } = isSearching ? searchQuery_result : messagesQuery;

  // Fetch selected message
  const { data: messageData, isLoading: loadingMessage } = useMessage(
    account,
    selectedMessage?.uid || null,
    selectedMailbox,
    !!selectedMessage && !!passphrase
  );
  
  // Handle mailbox change
  const handleMailboxChange = (mailbox: string) => {
    setSelectedMailbox(mailbox);
    setOptions({ ...options, mailbox });
    setSelectedMessage(null); // Clear selected message when switching mailboxes
  };

  const handleRefresh = async () => {
    await refreshMutation.mutateAsync({ accountId: account.id });
  };

  const handleSelectMessage = (message: EmailMessage) => {
    setSelectedMessage(message);
  };

  const handleClearSearch = () => {
    setSearchQuery('');
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      {/* Header - All in Single Line */}
      <div className="pb-3 border-b">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Back Button */}
          <Button onClick={onBack} variant="outline" size="sm">
            ← Back
          </Button>
          
          {/* Account Select */}
          <Select
            value={account.id}
            onValueChange={(value) => {
              const selectedAccount = accounts.find(a => a.id === value);
              if (selectedAccount) {
                setSelectedMessage(null); // Clear selected message when switching accounts
                setSelectedMailbox('INBOX'); // Reset to INBOX when switching accounts
                onAccountChange(selectedAccount);
              }
            }}
          >
            <SelectTrigger className="w-[200px] h-8 text-sm">
              <SelectValue placeholder="Select account" />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((acc) => (
                <SelectItem key={acc.id} value={acc.id}>
                  {acc.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          
          {/* Mailbox Select */}
          <Select
            value={selectedMailbox}
            onValueChange={handleMailboxChange}
            disabled={loadingMailboxes}
          >
            <SelectTrigger className="w-[180px] h-8 text-sm">
              <SelectValue placeholder="Select mailbox" />
            </SelectTrigger>
            <SelectContent>
              {loadingMailboxes ? (
                <SelectItem value="loading" disabled>Loading...</SelectItem>
              ) : mailboxes.length > 0 ? (
                mailboxes.map((box) => (
                  <SelectItem key={box.name} value={box.name}>
                    {box.name}
                  </SelectItem>
                ))
              ) : (
                <SelectItem value="INBOX">INBOX</SelectItem>
              )}
            </SelectContent>
          </Select>
          
          {/* Refresh */}
          <Button
            onClick={handleRefresh}
            disabled={loading || refreshMutation.isPending}
            size="sm"
          >
            {loading || refreshMutation.isPending ? 'Refreshing...' : 'Refresh'}
          </Button>
          
          <div className="w-px h-6 bg-border" /> {/* Separator */}
          
          {/* Search */}
          <div className="flex gap-1 flex-1 min-w-[150px]">
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="flex-1 h-8 text-xs"
            />
              {searchQuery && (
                <Button
                  onClick={handleClearSearch}
                  variant="outline"
                  size="sm"
                  className="h-8 px-2"
                >
                  ✕
                </Button>
              )}
          </div>
          
          <div className="w-px h-6 bg-border" /> {/* Separator */}
          
          {/* Filters */}
          <div className="flex items-center gap-2">
            <Label htmlFor={limitId} className="text-xs whitespace-nowrap">Limit:</Label>
            <Input
              id={limitId}
              type="number"
              value={options.limit}
              onChange={(e) =>
                setOptions({ ...options, limit: parseInt(e.target.value) || 50 })
              }
              className="w-14 h-8 text-xs"
            />
          </div>
          
          <div className="flex items-center gap-1.5">
            <Checkbox
              id={unreadId}
              checked={options.unread}
              onCheckedChange={(checked) =>
                setOptions({ ...options, unread: checked === true })
              }
            />
            <Label htmlFor={unreadId} className="cursor-pointer text-xs whitespace-nowrap">Unread</Label>
          </div>
          
          <div className="flex items-center gap-2">
            <Label htmlFor={sinceId} className="text-xs whitespace-nowrap">Since:</Label>
            <Input
              id={sinceId}
              type="date"
              value={options.since}
              onChange={(e) =>
                setOptions({ ...options, since: e.target.value })
              }
              className="h-8 text-xs w-36"
            />
          </div>
        </div>
      </div>

      {/* Split Screen Layout */}
      <div className="flex flex-1 gap-4 overflow-hidden mt-4">
        {/* Left Sidebar - Message List */}
        <div className="w-1/3 border-r pr-4 flex flex-col overflow-hidden">
          {/* Message List */}
          <div className="flex-1 overflow-y-auto">
            {error && (
              <div className="p-4 text-sm text-destructive bg-destructive/10 rounded mb-2">
                {error instanceof Error ? error.message : 'Failed to load messages'}
              </div>
            )}
            <MessageList
              messages={messages}
              onSelectMessage={handleSelectMessage}
              loading={loading}
              selectedMessageId={selectedMessage?.id}
            />
          </div>
        </div>

        {/* Right Panel - Email View */}
        <div className="flex-1 overflow-hidden flex flex-col">
          {selectedMessage ? (
            <MessageView
              message={selectedMessage}
              account={account}
              mailbox={selectedMailbox}
              messageData={messageData || null}
              loading={loadingMessage}
              onClose={() => {
                setSelectedMessage(null);
              }}
            />
          ) : (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <div className="text-center">
                <p className="text-lg mb-2">Select a message to view</p>
                <p className="text-sm">Choose an email from the list on the left</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

