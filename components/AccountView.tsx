'use client';

/**
 * Component to view messages for a specific account
 */

import { useState, useId, useEffect, useMemo } from 'react';
import { useLocalStorage } from 'usehooks-ts';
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
import { Card, CardContent } from '@/components/ui/card';
import { Mail, Search, X, Filter } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MultiSelect } from '@/components/ui/multi-select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Tag, Globe, Network } from 'lucide-react';

interface AccountViewProps {
  account: EmailAccount;
  accounts: EmailAccount[];
  onBack: () => void;
  onAccountChange: (account: EmailAccount) => void;
}

interface SavedFilters {
  searchQuery: string;
  selectedMailbox: string;
  options: {
    limit: number;
    unread: boolean;
    since: string;
  };
}

const defaultFilters: SavedFilters = {
  searchQuery: '',
  selectedMailbox: 'INBOX',
  options: {
    limit: 50,
    unread: false,
    since: '',
  },
};

export default function AccountView({ account, accounts, onBack, onAccountChange }: AccountViewProps) {
  const { passphrase } = useApp();
  const limitId = useId();
  const unreadId = useId();
  const sinceId = useId();
  const [selectedMessage, setSelectedMessage] = useState<EmailMessage | null>(null);
  const [accountSearchQuery, setAccountSearchQuery] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  
  // Use dynamic key based on account ID for per-account filter persistence
  const storageKey = useMemo(() => `account-view-filters-${account.id}`, [account.id]);
  const accountFiltersStorageKey = useMemo(() => `account-list-filters`, []);
  
  const [savedFilters, setSavedFilters] = useLocalStorage<SavedFilters>(
    storageKey,
    defaultFilters,
    { initializeWithValue: false }
  );
  
  // Account list filters (tags, domains, hosts)
  const [selectedTags, setSelectedTags] = useLocalStorage<string[]>(
    `${accountFiltersStorageKey}-tags`,
    [],
    { initializeWithValue: false }
  );
  const [selectedDomains, setSelectedDomains] = useLocalStorage<string[]>(
    `${accountFiltersStorageKey}-domains`,
    [],
    { initializeWithValue: false }
  );
  const [selectedHosts, setSelectedHosts] = useLocalStorage<string[]>(
    `${accountFiltersStorageKey}-hosts`,
    [],
    { initializeWithValue: false }
  );
  
  const [searchQuery, setSearchQuery] = useState(savedFilters.searchQuery);
  const [selectedMailbox, setSelectedMailbox] = useState(savedFilters.selectedMailbox);
  const [options, setOptions] = useState({
    limit: savedFilters.options.limit,
    unread: savedFilters.options.unread,
    since: savedFilters.options.since,
    mailbox: savedFilters.selectedMailbox,
  });
  
  // Load filters when account changes (storageKey changes trigger savedFilters update)
  useEffect(() => {
    setSearchQuery(savedFilters.searchQuery);
    setSelectedMailbox(savedFilters.selectedMailbox);
    setOptions({
      limit: savedFilters.options.limit,
      unread: savedFilters.options.unread,
      since: savedFilters.options.since,
      mailbox: savedFilters.selectedMailbox,
    });
  }, [savedFilters]);
  
  // Save filters whenever they change
  useEffect(() => {
    setSavedFilters({
      searchQuery,
      selectedMailbox,
      options: {
        limit: options.limit,
        unread: options.unread,
        since: options.since,
      },
    });
  }, [searchQuery, selectedMailbox, options.limit, options.unread, options.since, setSavedFilters]);
  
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

  // Get all unique tags, domains, and hosts from accounts as MultiSelect options
  const tagOptions = useMemo(() => {
    const tagsSet = new Set<string>();
    accounts.forEach(account => {
      account.tags?.forEach(tag => {
        tagsSet.add(tag);
      });
    });
    return Array.from(tagsSet).sort().map(tag => ({
      label: tag,
      value: tag,
      icon: Tag,
    }));
  }, [accounts]);

  const domainOptions = useMemo(() => {
    const domainsSet = new Set<string>();
    accounts.forEach(account => {
      const domain = account.email.split('@')[1];
      if (domain) {
        domainsSet.add(domain.toLowerCase());
      }
    });
    return Array.from(domainsSet).sort().map(domain => ({
      label: domain,
      value: domain,
      icon: Globe,
    }));
  }, [accounts]);

  const hostOptions = useMemo(() => {
    const hostsSet = new Set<string>();
    accounts.forEach(account => {
      if (account.host) {
        hostsSet.add(account.host);
      } else {
        hostsSet.add('Auto-detected');
      }
    });
    return Array.from(hostsSet).sort().map(host => ({
      label: host,
      value: host,
      icon: Network,
    }));
  }, [accounts]);

  // Filter accounts based on search query and filters
  const filteredAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      // Search filter
      const matchesSearch = !accountSearchQuery.trim() || (() => {
        const query = accountSearchQuery.toLowerCase();
        const matchesEmail = acc.email.toLowerCase().includes(query);
        const matchesName = acc.name?.toLowerCase().includes(query);
        const matchesTags = acc.tags?.some(tag => tag.toLowerCase().includes(query));
        const matchesHost = acc.host?.toLowerCase().includes(query);
        const matchesSmtpHost = acc.smtpHost?.toLowerCase().includes(query);
        return matchesEmail || matchesName || matchesTags || matchesHost || matchesSmtpHost;
      })();

      // Tag filter
      const matchesTags = selectedTags.length === 0 || 
        (acc.tags?.some(tag => selectedTags.includes(tag)) ?? false);

      // Domain filter
      const accountDomain = acc.email.split('@')[1]?.toLowerCase();
      const matchesDomain = selectedDomains.length === 0 || 
        (accountDomain && selectedDomains.includes(accountDomain));

      // Host filter
      const accountHost = acc.host || 'Auto-detected';
      const matchesHost = selectedHosts.length === 0 || 
        selectedHosts.includes(accountHost);

      return matchesSearch && matchesTags && matchesDomain && matchesHost;
    });
  }, [accounts, accountSearchQuery, selectedTags, selectedDomains, selectedHosts]);

  // Check if any filters are active
  const hasActiveFilters = selectedTags.length > 0 || selectedDomains.length > 0 || selectedHosts.length > 0;

  const clearFilters = () => {
    setSelectedTags([]);
    setSelectedDomains([]);
    setSelectedHosts([]);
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
        {/* Accounts Sidebar */}
        <div className="w-72 border-r pr-6 flex flex-col overflow-hidden">
          <div className="text-xs font-semibold text-muted-foreground mb-2 px-2">Accounts</div>
          
          {/* Search Bar and Filter */}
          <div className="mb-3 px-2 flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search accounts..."
                value={accountSearchQuery}
                onChange={(e) => setAccountSearchQuery(e.target.value)}
                className="pl-9 pr-8 h-8 text-xs"
              />
              {accountSearchQuery && (
                <button
                  type="button"
                  onClick={() => setAccountSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            
            {/* Filter Button */}
            <Popover open={isFilterOpen} onOpenChange={setIsFilterOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant={hasActiveFilters ? "default" : "outline"}
                  size="sm"
                  className={cn(
                    "h-8 px-2 shrink-0",
                    hasActiveFilters && "bg-primary text-primary-foreground"
                  )}
                >
                  <Filter className="h-3.5 w-3.5" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-80 p-4" align="start">
                <div className="space-y-4 w-full">
                  <div className="flex items-center justify-between w-full">
                    <h4 className="font-semibold text-sm">Filter Accounts</h4>
                    {hasActiveFilters && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={clearFilters}
                        className="h-7 px-2 text-xs"
                      >
                        <X className="h-3 w-3 mr-1.5" />
                        Clear
                      </Button>
                    )}
                  </div>
                  
                  {/* Tags Filter */}
                  {tagOptions.length > 0 && (
                    <div className="space-y-2 w-full">
                      <Label className="text-xs text-muted-foreground">Tags</Label>
                      <MultiSelect
                        options={tagOptions}
                        onValueChange={setSelectedTags}
                        defaultValue={selectedTags}
                        placeholder="Select tags..."
                        maxCount={2}
                        className="w-full"
                        autoSize={false}
                      />
                    </div>
                  )}

                  {/* Domains Filter */}
                  {domainOptions.length > 0 && (
                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground">Domains</Label>
                      <MultiSelect
                        options={domainOptions}
                        onValueChange={setSelectedDomains}
                        defaultValue={selectedDomains}
                        placeholder="Select domains..."
                        maxCount={2}
                        className="w-full"
                        autoSize={false}
                      />
                    </div>
                  )}

                  {/* IMAP Hosts Filter */}
                  {hostOptions.length > 0 && (
                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground">IMAP Hosts</Label>
                      <MultiSelect
                        options={hostOptions}
                        onValueChange={setSelectedHosts}
                        defaultValue={selectedHosts}
                        placeholder="Select hosts..."
                        maxCount={2}
                        className="w-full"
                        autoSize={false}
                      />
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1 scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100">
            {filteredAccounts.length === 0 ? (
              <div className="px-2 py-4 text-center text-xs text-muted-foreground">
                No accounts found
              </div>
            ) : (
              filteredAccounts.map((acc) => (
              <Card
                key={acc.id}
                onClick={() => {
                  if (acc.id !== account.id) {
                    setSelectedMessage(null);
                    onAccountChange(acc);
                  }
                }}
                className={cn(
                  "cursor-pointer transition-all hover:shadow-md p-1",
                  acc.id === account.id
                    ? "border-primary bg-primary/5 shadow-sm"
                    : "hover:bg-accent"
                )}
              >
                <CardContent className="p-2">
                  <div className="flex items-start gap-2 mb-2">
                    <Mail className={cn(
                      "h-4 w-4 shrink-0 mt-0.5",
                      acc.id === account.id ? "text-primary" : "text-muted-foreground"
                    )} />
                    <div className="flex-1 min-w-0">
                      {acc.name && (
                        <div className="text-xs font-medium text-muted-foreground truncate mb-0.5">
                          {acc.name}
                        </div>
                      )}
                      <div className={cn(
                        "text-xs font-medium truncate",
                        acc.id === account.id ? "text-primary" : "text-foreground"
                      )}>
                        {acc.email}
                      </div>
                    </div>
                  </div>
                  {acc.tags && acc.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {acc.tags.map((tag) => (
                        <span
                          key={`${acc.id}-${tag}`}
                          className={cn(
                            "inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium",
                            acc.id === account.id
                              ? "bg-primary/20 text-primary"
                              : "bg-primary/10 text-primary"
                          )}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
              ))
            )}
          </div>
        </div>

        {/* Middle Panel - Message List */}
        <div className="w-[28%] border-r pr-4 flex flex-col overflow-hidden">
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

