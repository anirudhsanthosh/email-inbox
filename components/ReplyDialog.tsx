'use client';

/**
 * Dialog component for replying to an email
 */

import { useState, useEffect } from 'react';
import { useApp } from '@/lib/context';
import { SendMailRequest, FetchMessageResponse } from '@/lib/types';
import type { EmailAccount } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface ReplyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  message: {
    from: string;
    subject: string;
    accountEmail: string;
    date: string;
  };
  messageData: FetchMessageResponse | null;
  account: EmailAccount | null;
}

/**
 * Extract email address from a string like "Name <email@example.com>" or just "email@example.com"
 */
function extractEmail(emailString: string): string {
  // Match email in angle brackets: "Name <email@example.com>"
  const bracketMatch = emailString.match(/<([^>]+)>/);
  if (bracketMatch) {
    return bracketMatch[1].trim();
  }
  
  // If no brackets, check if it's already an email
  if (emailString.includes('@')) {
    return emailString.trim();
  }
  
  return emailString.trim();
}

export default function ReplyDialog({
  open,
  onOpenChange,
  message,
  messageData,
  account,
}: ReplyDialogProps) {
  const { accounts, getDecryptedCreds, passphrase } = useApp();
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [html, setHtml] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Find the account that received this email
  const replyAccount = account || accounts.find((a) => a.email === message.accountEmail) || null;

  // Initialize form when dialog opens
  useEffect(() => {
    if (open && message) {
      // Extract email from "Name <email@example.com>" format
      const senderEmail = extractEmail(message.from);
      setTo(senderEmail);
      
      // Prepend "Re: " to subject if not already present
      const replySubject = message.subject.startsWith('Re: ') 
        ? message.subject 
        : `Re: ${message.subject}`;
      setSubject(replySubject);
      
      // Include original message in reply body (user can edit/remove it)
      let replyBody = '';
      if (messageData) {
        const originalText = messageData.body.text || 
                           (messageData.body.html ? messageData.body.html.replace(/<[^>]*>/g, '').trim() : '');
        const originalDate = new Date(message.date).toLocaleString();
        const originalFrom = message.from;
        
        // Create quoted original message
        replyBody = `\n\n--- Original Message ---\nFrom: ${originalFrom}\nDate: ${originalDate}\nSubject: ${message.subject}\n\n${originalText}\n`;
      }
      
      setHtml(replyBody);
      setError(null);
      setSuccess(false);
    }
  }, [open, message, messageData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (!to || !subject || !html.trim()) {
      setError('Please fill in all required fields');
      return;
    }

    if (!passphrase) {
      setError('Passphrase required');
      return;
    }

    if (!replyAccount) {
      setError('Account not found for replying');
      return;
    }

    setLoading(true);

    try {
      const creds = await getDecryptedCreds(replyAccount);

      // Use stored SMTP settings from account, with fallback to defaults
      const host = replyAccount.smtpHost || getDefaultSMTP(replyAccount.email);
      const port = replyAccount.smtpPort || (host.includes('gmail') ? 465 : 587);
      const secure = replyAccount.smtpSecure !== undefined ? replyAccount.smtpSecure : port === 465;

      // Extract Message-ID from original message headers
      let messageId: string | undefined;
      let references: string | undefined;
      
      if (messageData?.headers) {
        // Get Message-ID header
        const msgIdHeader = messageData.headers['message-id'] || 
                           messageData.headers['Message-ID'] ||
                           messageData.headers['Message-Id'];
        
        if (msgIdHeader) {
          messageId = Array.isArray(msgIdHeader) ? msgIdHeader[0] : msgIdHeader;
          
          // Build References header (includes original Message-ID and any existing References)
          const existingReferences = messageData.headers['references'] || 
                                     messageData.headers['References'] ||
                                     messageData.headers['Reference'];
          
          if (existingReferences) {
            const refs = Array.isArray(existingReferences) ? existingReferences[0] : existingReferences;
            references = `${refs} ${messageId}`;
          } else {
            references = messageId;
          }
        }
      }

      // Process HTML: wrap each line in <p> tags and replace empty newlines with <br>
      // Also quote the original message properly
      const lines = html.split('\n');
      let inQuotedSection = false;
      let quotedStartIndex = -1;
      
      const processedHtml = lines
        .map((line, index) => {
          const trimmed = line.trim();
          
          // Detect start of quoted section
          if (trimmed.includes('--- Original Message ---')) {
            inQuotedSection = true;
            quotedStartIndex = index;
            return `<div style="border-left: 3px solid #ccc; padding-left: 1em; margin-top: 1em; color: #666; font-size: 0.9em;"><p><strong>--- Original Message ---</strong></p>`;
          }
          
          // If we're in quoted section, format accordingly
          if (inQuotedSection) {
            if (trimmed.startsWith('From:') || trimmed.startsWith('Date:') || trimmed.startsWith('Subject:')) {
              return `<p style="margin: 0.25em 0;">${trimmed}</p>`;
            }
            if (trimmed === '') {
              return '<br>';
            }
            // Content after the header lines
            if (index > quotedStartIndex + 3) {
              return `<p style="margin: 0.5em 0;">${trimmed}</p>`;
            }
          }
          
          // Regular content (before quoted section)
          if (trimmed === '') {
            return '<br>';
          }
          
          return `<p>${trimmed}</p>`;
        })
        .join('');
      
      // Close the quoted div if we opened one
      const finalHtml = inQuotedSection ? `${processedHtml}</div>` : processedHtml;

      // Format from field: "Name <email@example.com>" if name exists, otherwise just email
      const fromField = replyAccount.name 
        ? `${replyAccount.name} <${replyAccount.email}>`
        : replyAccount.email;

      const request: SendMailRequest = {
        smtp: {
          host,
          port,
          secure,
        },
        from: fromField,
        to: to.split(',').map((email) => email.trim()),
        subject,
        html: finalHtml,
        auth: creds,
        headers: messageId ? {
          'In-Reply-To': messageId,
          'References': references || messageId,
        } : undefined,
      };

      const response = await fetch('/api/send-mail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        const errorMsg = result.error || `Failed to send email: ${response.status} ${response.statusText}`;
        throw new Error(errorMsg);
      }

      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        onOpenChange(false);
      }, 1500);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to send email';
      setError(errorMsg);
      console.error('Send email error:', err);
    } finally {
      setLoading(false);
    }
  };

  function getDefaultSMTP(email: string): string {
    const domain = email.split('@')[1]?.toLowerCase();
    if (domain?.includes('gmail')) {
      return 'smtp.gmail.com';
    }
    if (domain?.includes('outlook') || domain?.includes('hotmail')) {
      return 'smtp-mail.outlook.com';
    }
    if (domain?.includes('yahoo')) {
      return 'smtp.mail.yahoo.com';
    }
    return `smtp.${domain || 'localhost'}`;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Reply</DialogTitle>
          <DialogDescription>
            Replying from: {replyAccount?.email || 'Unknown account'}
          </DialogDescription>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="flex flex-col space-y-4 flex-1 overflow-hidden">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {success && (
            <Alert className="bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800">
              <AlertDescription className="text-green-800 dark:text-green-200">
                Reply sent successfully!
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label htmlFor="reply-to" className="text-sm">To</Label>
            <Input
              id="reply-to"
              type="text"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              required
              className="h-9"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="reply-subject" className="text-sm">Subject</Label>
            <Input
              id="reply-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              className="h-9"
            />
          </div>

          <div className="flex-1 flex flex-col space-y-2 min-h-0">
            <div className="flex items-center justify-between">
              <Label htmlFor="reply-body">Message</Label>
              <p className="text-xs text-muted-foreground">
                Lines wrapped in &lt;p&gt; tags. Empty lines become &lt;br&gt;
              </p>
            </div>
            <Textarea
              id="reply-body"
              value={html}
              onChange={(e) => setHtml(e.target.value)}
              className="flex-1 min-h-[200px] resize-none"
              placeholder="Enter your reply message here..."
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? 'Sending...' : 'Send Reply'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

