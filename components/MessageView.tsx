'use client';

/**
 * Component to display a full email message with body and raw source option
 * Now used in split-screen layout (not a modal)
 */

import { useState } from 'react';
import { FetchMessageResponse } from '@/lib/types';
import type { EmailAccount } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { useQueryClient } from '@tanstack/react-query';
import { emailKeys } from '@/lib/queries';
import ReplyDialog from './ReplyDialog';

interface MessageViewProps {
  message: {
    uid: number;
    accountEmail: string;
    from: string;
    to: string | string[];
    subject: string;
    date: string;
    unread?: boolean;
  };
  account: EmailAccount | null;
  mailbox?: string;
  messageData: FetchMessageResponse | null;
  loading: boolean;
  onClose: () => void;
}

export default function MessageView({
  message,
  account,
  mailbox = 'INBOX',
  messageData,
  loading,
  onClose,
}: MessageViewProps) {
  const [showRaw, setShowRaw] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const queryClient = useQueryClient();

  const handleMarkAsRead = async () => {
    if (!account || !message.unread) return;

    setMarkingRead(true);
    try {
      const passphrase = sessionStorage.getItem('email-inbox-passphrase');
      if (!passphrase) throw new Error('Passphrase required');

      const { decryptCredentials } = await import('@/lib/storage');
      const creds = await decryptCredentials(account, passphrase);

      const response = await fetch('/api/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: account.email,
          host: account.host,
          port: account.port,
          mailbox: mailbox || 'INBOX',
          creds,
          uid: message.uid,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to mark as read');
      }

      // Only invalidate the specific account's list queries (not all accounts)
      await queryClient.invalidateQueries({ 
        queryKey: emailKeys.list(account.id),
        exact: false, // Match all queries for this account (with different options)
      });

      // Update unified inbox cache directly instead of invalidating all unified queries
      // This prevents refetching all accounts and hitting rate limits
      queryClient.setQueriesData(
        { queryKey: emailKeys.unified(), exact: false },
        (oldData: any) => {
          if (!oldData || !Array.isArray(oldData)) return oldData;
          
          // Find and update the message in the unified inbox cache
          return oldData.map((msg: any) => {
            // Match by account email and UID
            if (msg.accountEmail === account.email && msg.uid === message.uid) {
              return { ...msg, unread: false };
            }
            return msg;
          });
        }
      );
    } catch (err) {
      console.error('Failed to mark as read:', err);
      alert(err instanceof Error ? err.message : 'Failed to mark as read');
    } finally {
      setMarkingRead(false);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between pb-3 mb-1 flex-shrink-0">
        <div className="flex-1 min-w-0 pr-4">
          {/* Subject with Reply, Mark Read, and Source Toggle */}
          <div className="flex items-center gap-2 mb-2">
            <h3 className="text-base font-semibold truncate flex-1">{message.subject}</h3>
            {account && (
              <Button
                onClick={() => setReplyOpen(true)}
                variant="default"
                size="sm"
                className="shrink-0"
              >
                Reply
              </Button>
            )}
            {message.unread && account && (
              <Button
                onClick={handleMarkAsRead}
                disabled={markingRead}
                variant="outline"
                size="sm"
                className="shrink-0 text-xs"
              >
                {markingRead ? '...' : 'Mark Read'}
              </Button>
            )}
            <Button
              onClick={() => setShowRaw(!showRaw)}
              variant="outline"
              size="sm"
              className="shrink-0"
            >
              {showRaw ? 'Formatted' : 'Source'}
            </Button>
          </div>
          
          {/* Accordion with From as label */}
          <Accordion type="single" collapsible className="flex-1">
            <AccordionItem value="details" className="border-none">
              <AccordionTrigger className="text-sm py-1 h-auto hover:no-underline">
                <span className="text-muted-foreground">{message.from}</span>
              </AccordionTrigger>
              <AccordionContent className="text-xs text-muted-foreground space-y-1 pt-1">
                <div>
                  <strong>To:</strong>{' '}
                  {Array.isArray(message.to)
                    ? message.to.join(', ')
                    : message.to}
                </div>
                <div>
                  <strong>Date:</strong> {new Date(message.date).toLocaleString()}
                </div>
                {messageData && (
                  <div>
                    <strong>Message ID:</strong> {message.uid}
                  </div>
                )}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
        <Button
          onClick={onClose}
          variant="ghost"
          size="sm"
          className="flex-shrink-0"
        >
          ✕
        </Button>
      </div>

      <Separator className="mb-3 flex-shrink-0" />

      {/* Content - Scrollable */}
      <div className="flex-1 overflow-hidden w-full">
        {loading ? (
          <div className="text-center text-muted-foreground py-8">Loading message...</div>
        ) : messageData ? (
          <>
            {showRaw ? (
              <div className="h-full overflow-auto">
                <pre className="bg-muted p-4 rounded overflow-x-auto text-xs font-mono whitespace-pre-wrap">
                  {messageData.raw}
                </pre>
              </div>
            ) : messageData.body.html ? (
              <iframe
                className="w-full h-full border-0 bg-white"
                sandbox="allow-same-origin"
                title="Email content"
                srcDoc={`<!DOCTYPE html><html><head><style>body { background-color: white; color: black; margin: 0; padding: 16px; }</style></head><body>${messageData.body.html}</body></html>`}
                style={{ minHeight: '100%' }}
              />
            ) : messageData.body.text ? (
              <div className="h-full overflow-auto">
                <pre className="whitespace-pre-wrap font-sans bg-muted p-4 rounded">
                  {messageData.body.text}
                </pre>
              </div>
            ) : (
              <div className="text-muted-foreground text-center py-8">
                No message body available
              </div>
            )}
          </>
        ) : (
          <div className="text-center text-muted-foreground py-8">
            Failed to load message
          </div>
        )}
      </div>
      
      {/* Reply Dialog */}
      {account && (
        <ReplyDialog
          open={replyOpen}
          onOpenChange={setReplyOpen}
          message={message}
          messageData={messageData}
          account={account}
        />
      )}
    </div>
  );
}

