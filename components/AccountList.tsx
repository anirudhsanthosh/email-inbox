'use client';

/**
 * Component to list all configured email accounts
 */

import { EmailAccount } from '@/lib/storage';
import { useApp } from '@/lib/context';
import { deleteAccount } from '@/lib/storage';
import { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { MultiSelect } from '@/components/ui/multi-select';
import { Search, X, Mail, Server, Edit2, Trash2, Tag, Globe, Network } from 'lucide-react';

interface AccountListProps {
  onSelectAccount: (account: EmailAccount) => void;
  onEditAccount?: (account: EmailAccount) => void;
}

export default function AccountList({ onSelectAccount, onEditAccount }: AccountListProps) {
  const { accounts, refreshAccounts } = useApp();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedDomains, setSelectedDomains] = useState<string[]>([]);
  const [selectedHosts, setSelectedHosts] = useState<string[]>([]);

  // Get all unique tags from accounts as MultiSelect options
  const tagOptions = useMemo(() => {
    const tagsSet = new Set<string>();
    accounts.forEach(account => {
      account.tags?.forEach(tag => tagsSet.add(tag));
    });
    return Array.from(tagsSet).sort().map(tag => ({
      label: tag,
      value: tag,
      icon: Tag,
    }));
  }, [accounts]);

  // Get all unique domains from email addresses as MultiSelect options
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

  // Get all unique IMAP hosts from accounts as MultiSelect options
  const hostOptions = useMemo(() => {
    const hostsSet = new Set<string>();
    accounts.forEach(account => {
      if (account.host) {
        hostsSet.add(account.host);
      } else {
        // For auto-detected hosts, use a default label
        hostsSet.add('Auto-detected');
      }
    });
    return Array.from(hostsSet).sort().map(host => ({
      label: host,
      value: host,
      icon: Network,
    }));
  }, [accounts]);

  // Filter accounts based on search query, tags, domains, and hosts
  const filteredAccounts = useMemo(() => {
    return accounts.filter(account => {
      // Search filter
      const matchesSearch = searchQuery === '' || 
        account.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
        account.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        account.host?.toLowerCase().includes(searchQuery.toLowerCase());

      // Tag filter
      const matchesTags = selectedTags.length === 0 || 
        (account.tags && account.tags.some(tag => selectedTags.includes(tag)));

      // Domain filter
      const accountDomain = account.email.split('@')[1]?.toLowerCase();
      const matchesDomain = selectedDomains.length === 0 || 
        (accountDomain && selectedDomains.includes(accountDomain));

      // Host filter
      const accountHost = account.host || 'Auto-detected';
      const matchesHost = selectedHosts.length === 0 || 
        selectedHosts.includes(accountHost);

      return matchesSearch && matchesTags && matchesDomain && matchesHost;
    });
  }, [accounts, searchQuery, selectedTags, selectedDomains, selectedHosts]);

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedTags([]);
    setSelectedDomains([]);
    setSelectedHosts([]);
  };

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

  const hasActiveFilters = searchQuery !== '' || selectedTags.length > 0 || selectedDomains.length > 0 || selectedHosts.length > 0;

  return (
    <div className="space-y-3">
      {/* Search and Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search accounts by name, email, or host..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-9"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filter Multi-Selects */}
        <div className="flex flex-wrap gap-2 items-center">
          {/* Tags Filter */}
          {tagOptions.length > 0 && (
            <MultiSelect
              options={tagOptions}
              onValueChange={setSelectedTags}
              defaultValue={selectedTags}
              placeholder="Tags"
              maxCount={2}
              className="min-w-[140px]"
              autoSize={true}
            />
          )}

          {/* Domains Filter */}
          {domainOptions.length > 0 && (
            <MultiSelect
              options={domainOptions}
              onValueChange={setSelectedDomains}
              defaultValue={selectedDomains}
              placeholder="Domains"
              maxCount={2}
              className="min-w-[140px]"
              autoSize={true}
            />
          )}

          {/* IMAP Hosts Filter */}
          {hostOptions.length > 0 && (
            <MultiSelect
              options={hostOptions}
              onValueChange={setSelectedHosts}
              defaultValue={selectedHosts}
              placeholder="IMAP Hosts"
              maxCount={2}
              className="min-w-[140px]"
              autoSize={true}
            />
          )}

          {/* Clear Filters Button */}
          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="h-9 px-2 text-xs shrink-0"
            >
              <X className="h-3.5 w-3.5 mr-1.5" />
              Clear
            </Button>
          )}
        </div>
      </div>

      {/* Account Tiles Grid */}
      {filteredAccounts.length === 0 ? (
        <div className="p-4 text-center text-muted-foreground">
          {accounts.length === 0 
            ? 'No accounts configured. Add an account to get started.'
            : hasActiveFilters
              ? 'No accounts match your filters.'
              : 'No accounts found.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredAccounts.map((account) => (
            <Card
              key={account.id}
              onClick={() => onSelectAccount(account)}
              className="cursor-pointer hover:bg-accent hover:shadow-md transition-all flex flex-col h-full"
            >
              <CardContent className="p-4 flex flex-col h-full">
                {/* Header Section */}
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                      <h3 className="font-semibold text-base truncate">
                        {account.name || account.email}
                      </h3>
                    </div>
                    {account.name && (
                      <p className="text-sm text-muted-foreground truncate ml-6">
                        {account.email}
                      </p>
                    )}
                  </div>
                </div>

                {/* Details Section */}
                <div className="space-y-2 mb-3 flex-1">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Server className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {account.protocol.toUpperCase()} • {account.host || 'Auto-detected'}
                    </span>
                  </div>

                  {/* Tags */}
                  {account.tags && account.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {account.tags.map((tag, index) => (
                        <span
                          key={index}
                          className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-primary/10 text-primary"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Actions Section */}
                <div className="flex items-center gap-2 pt-3 border-t">
                  {onEditAccount && (
                    <Button
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditAccount(account);
                      }}
                      variant="outline"
                      size="sm"
                      className="flex-1 h-8 text-xs"
                    >
                      <Edit2 className="h-3.5 w-3.5 mr-1.5" />
                      Edit
                    </Button>
                  )}
                  <Button
                    onClick={(e) => handleDelete(account.id, e)}
                    disabled={deletingId === account.id}
                    variant="destructive"
                    size="sm"
                    className={`${onEditAccount ? 'flex-1' : 'w-full'} h-8 text-xs`}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    {deletingId === account.id ? 'Deleting...' : 'Delete'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

