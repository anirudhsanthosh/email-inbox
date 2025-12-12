/**
 * TanStack Query hooks for email operations
 * Provides caching and automatic refetching for email data
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { EmailAccount } from './storage';
import { EmailMessage, FetchMailRequest, FetchMessageRequest, FetchMessageResponse, FetchMailResponse } from './types';

// Query keys factory
export const emailKeys = {
  all: ['emails'] as const,
  lists: () => [...emailKeys.all, 'list'] as const,
  list: (accountId: string, options?: { limit?: number; unread?: boolean; since?: string; mailbox?: string }) => {
    // Serialize options to ensure stable query keys
    const opts = options ? {
      limit: options.limit,
      unread: options.unread || false,
      since: options.since || '',
      mailbox: options.mailbox || 'INBOX',
    } : { mailbox: 'INBOX' };
    return [...emailKeys.lists(), accountId, opts] as const;
  },
  messages: () => [...emailKeys.all, 'message'] as const,
  message: (accountId: string, uid: number) => 
    [...emailKeys.messages(), accountId, uid] as const,
  search: (accountId: string, query: string) => 
    [...emailKeys.all, 'search', accountId, query] as const,
  unified: (options?: { limit?: number; unread?: boolean; since?: string }) => {
    const opts = options ? {
      limit: options.limit,
      unread: options.unread || false,
      since: options.since || '',
    } : {};
    return [...emailKeys.all, 'unified', opts] as const;
  },
};

/**
 * Fetch messages for a specific account
 */
export function useMessages(
  account: EmailAccount | null,
  options: { limit?: number; unread?: boolean; since?: string; mailbox?: string } = {},
  enabled: boolean = true
) {
  return useQuery<EmailMessage[]>({
    queryKey: emailKeys.list(account?.id || '', options),
    queryFn: async () => {
      if (!account) throw new Error('Account required');
      
      // Get passphrase from sessionStorage
      const passphrase = sessionStorage.getItem('email-inbox-passphrase');
      if (!passphrase) throw new Error('Passphrase required');

      // Decrypt credentials
      const { decryptCredentials } = await import('./storage');
      const creds = await decryptCredentials(account, passphrase);

      const request: FetchMailRequest = {
        provider: account.protocol,
        email: account.email,
        host: account.host,
        port: account.port,
        mailbox: options.mailbox || 'INBOX',
        creds,
        options: {
          limit: options.limit || 50,
          unread: options.unread || undefined,
          since: options.since || undefined,
        },
      };

      const response = await fetch('/api/fetch-mail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Failed to fetch messages: ${response.status}`);
      }

      const result: FetchMailResponse = await response.json();
      
      // Sort by date (newest first)
      const sortedMessages = [...result.messages].sort((a, b) => {
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      });
      
      return sortedMessages;
    },
    enabled: enabled && !!account,
    staleTime: 30 * 1000, // Consider data fresh for 30 seconds
    gcTime: 5 * 60 * 1000, // Keep in cache for 5 minutes
    refetchOnWindowFocus: true, // Refetch when window regains focus
    refetchOnMount: true, // Refetch on component mount
  });
}

/**
 * Fetch a single message by UID
 */
export function useMessage(
  account: EmailAccount | null,
  uid: number | null,
  mailbox: string = 'INBOX',
  enabled: boolean = true
) {
  return useQuery<FetchMessageResponse>({
    queryKey: [...emailKeys.message(account?.id || '', uid || 0), mailbox],
    queryFn: async () => {
      if (!account || !uid) throw new Error('Account and UID required');
      
      const passphrase = sessionStorage.getItem('email-inbox-passphrase');
      if (!passphrase) throw new Error('Passphrase required');

      const { decryptCredentials } = await import('./storage');
      const creds = await decryptCredentials(account, passphrase);

      const request: FetchMessageRequest = {
        email: account.email,
        host: account.host,
        port: account.port,
        mailbox: mailbox || 'INBOX',
        creds,
        uid,
      };

      const response = await fetch('/api/fetch-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Failed to fetch message: ${response.status}`);
      }

      return response.json();
    },
    enabled: enabled && !!account && !!uid,
    staleTime: 5 * 60 * 1000, // Consider message data fresh for 5 minutes
    gcTime: 30 * 60 * 1000, // Keep in cache for 30 minutes
  });
}

/**
 * Search messages for a specific account
 */
export function useSearchMessages(
  account: EmailAccount | null,
  query: string,
  options: { limit?: number; mailbox?: string } = {},
  enabled: boolean = true
) {
  return useQuery<EmailMessage[]>({
    queryKey: [...emailKeys.search(account?.id || '', query), options.mailbox || 'INBOX'],
    queryFn: async () => {
      if (!account || !query.trim()) throw new Error('Account and query required');
      
      const passphrase = sessionStorage.getItem('email-inbox-passphrase');
      if (!passphrase) throw new Error('Passphrase required');

      const { decryptCredentials } = await import('./storage');
      const creds = await decryptCredentials(account, passphrase);

      const response = await fetch('/api/search-mail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: account.email,
          host: account.host,
          port: account.port,
          mailbox: options.mailbox || 'INBOX',
          creds,
          query,
          options: { limit: options.limit || 50 },
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Search failed: ${response.status}`);
      }

      const result = await response.json();
      
      // Sort by date (newest first)
      const sortedMessages = [...result.messages].sort((a, b) => {
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      });
      
      return sortedMessages;
    },
    enabled: enabled && !!account && !!query.trim(),
    staleTime: 1 * 60 * 1000, // Search results fresh for 1 minute
    gcTime: 5 * 60 * 1000,
  });
}

/**
 * Fetch unified inbox (all accounts)
 */
export function useUnifiedInbox(
  accounts: EmailAccount[],
  options: { limit?: number; unread?: boolean; since?: string } = {},
  enabled: boolean = true
) {
  return useQuery<EmailMessage[]>({
    queryKey: [...emailKeys.unified(options), accounts.map(a => a.id).join(',')],
    queryFn: async () => {
      if (accounts.length === 0) return [];
      
      const passphrase = sessionStorage.getItem('email-inbox-passphrase');
      if (!passphrase) throw new Error('Passphrase required');

      const { decryptCredentials } = await import('./storage');
      const allMessages: EmailMessage[] = [];

      await Promise.all(
        accounts.map(async (account) => {
          try {
            const creds = await decryptCredentials(account, passphrase);
            const request: FetchMailRequest = {
              provider: account.protocol,
              email: account.email,
              host: account.host,
              port: account.port,
              creds,
              options: {
                limit: options.limit || 50,
                unread: options.unread || undefined,
                since: options.since || undefined,
              },
            };

            const response = await fetch('/api/fetch-mail', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(request),
            });

            if (response.ok) {
              const result: FetchMailResponse = await response.json();
              allMessages.push(...result.messages);
            }
          } catch (err) {
            console.error(`Failed to fetch from ${account.email}:`, err);
          }
        })
      );

      // Sort by date (newest first)
      allMessages.sort((a, b) => {
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      });

      return allMessages;
    },
    enabled: enabled && accounts.length > 0,
    staleTime: 30 * 1000,
    gcTime: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
  });
}

/**
 * Search unified inbox
 */
export function useUnifiedSearch(
  accounts: EmailAccount[],
  query: string,
  options: { limit?: number } = {},
  enabled: boolean = true
) {
  return useQuery<EmailMessage[]>({
    queryKey: [...emailKeys.unified(), 'search', accounts.map(a => a.id).join(','), query, options],
    queryFn: async () => {
      if (accounts.length === 0 || !query.trim()) return [];
      
      const passphrase = sessionStorage.getItem('email-inbox-passphrase');
      if (!passphrase) throw new Error('Passphrase required');

      const { decryptCredentials } = await import('./storage');
      const allMessages: EmailMessage[] = [];

      await Promise.all(
        accounts.map(async (account) => {
          try {
            const creds = await decryptCredentials(account, passphrase);
            const response = await fetch('/api/search-mail', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                email: account.email,
                host: account.host,
                port: account.port,
                creds,
                query,
                options: { limit: options.limit || 50 },
              }),
            });

            if (response.ok) {
              const result = await response.json();
              allMessages.push(...result.messages);
            }
          } catch (err) {
            console.error(`Search failed for ${account.email}:`, err);
          }
        })
      );

      allMessages.sort((a, b) => {
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      });

      return allMessages;
    },
    enabled: enabled && accounts.length > 0 && !!query.trim(),
    staleTime: 1 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });
}

/**
 * Mutation hook for refreshing messages
 */
export function useRefreshMessages() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ accountId }: { accountId?: string }) => {
      if (accountId) {
        // Invalidate specific account's messages
        await queryClient.invalidateQueries({ 
          queryKey: emailKeys.list(accountId) 
        });
      } else {
        // Invalidate all messages
        await queryClient.invalidateQueries({ 
          queryKey: emailKeys.all 
        });
      }
    },
  });
}

/**
 * Fetch mailboxes/folders for an account
 */
export function useMailboxes(
  account: EmailAccount | null,
  enabled: boolean = true
) {
  return useQuery<Array<{ name: string; delimiter: string; attributes: string[] }>>({
    queryKey: [...emailKeys.all, 'mailboxes', account?.id || ''],
    queryFn: async () => {
      if (!account) throw new Error('Account required');
      
      const passphrase = sessionStorage.getItem('email-inbox-passphrase');
      if (!passphrase) throw new Error('Passphrase required');

      const { decryptCredentials } = await import('./storage');
      const creds = await decryptCredentials(account, passphrase);

      const response = await fetch('/api/list-mailboxes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: account.email,
          host: account.host,
          port: account.port,
          creds,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Failed to list mailboxes: ${response.status}`);
      }

      const result = await response.json();
      return result.mailboxes || [];
    },
    enabled: enabled && !!account,
    staleTime: 5 * 60 * 1000, // Mailboxes don't change often, cache for 5 minutes
    gcTime: 30 * 60 * 1000, // Keep in cache for 30 minutes
  });
}

