'use client';

/**
 * Unified inbox component that aggregates messages from all accounts
 */

import { useState, useId } from 'react';
import { useApp } from '@/lib/context';
import type { EmailMessage } from '@/lib/types';
import { useUnifiedInbox, useUnifiedSearch, useMessage, useRefreshMessages } from '@/lib/queries';
import MessageList from './MessageList';
import MessageView from './MessageView';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';

export default function UnifiedInbox() {
  const { accounts, passphrase } = useApp();
  const limitId = useId();
  const unreadId = useId();
  const sinceId = useId();
  const [selectedMessage, setSelectedMessage] = useState<EmailMessage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [options, setOptions] = useState({
    limit: 50,
    unread: false,
    since: '',
  });
  
  const refreshMutation = useRefreshMessages();
  const isSearching = !!searchQuery.trim();
  
  // Always call both hooks (React hooks must be called unconditionally)
  const unifiedQuery = useUnifiedInbox(accounts, options, !!passphrase && !isSearching);
  const searchQuery_result = useUnifiedSearch(accounts, searchQuery, { limit: options.limit }, !!passphrase && isSearching);
  
  // Use the appropriate query result
  const { data: messages = [], isLoading: loading, error } = isSearching ? searchQuery_result : unifiedQuery;

  // Find account for selected message
  const accountForMessage = selectedMessage
    ? accounts.find((a) => a.email === selectedMessage.accountEmail) || null
    : null;

  // Fetch selected message
  const { data: messageData, isLoading: loadingMessage } = useMessage(
    accountForMessage,
    selectedMessage?.uid || null,
    'INBOX',
    !!selectedMessage && !!passphrase
  );

  const handleRefresh = async () => {
    await refreshMutation.mutateAsync({});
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
          {/* Title */}
          <h2 className="text-lg font-semibold">Unified Inbox</h2>
          
          {/* Refresh */}
          <Button
            onClick={handleRefresh}
            disabled={loading || refreshMutation.isPending}
            size="sm"
          >
            {loading || refreshMutation.isPending ? 'Refreshing...' : 'Refresh All'}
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
              account={accountForMessage}
              mailbox="INBOX"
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

