'use client';

/**
 * Component for sending emails via SMTP
 */

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { useApp } from '@/lib/context';
import { SendMailRequest } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Check, ChevronsUpDown, X } from 'lucide-react';
import { useState } from 'react';
import { useLocalStorage } from 'usehooks-ts';

export default function SendMailForm() {
  const { accounts, getDecryptedCreds, passphrase } = useApp();
  const [fromAccount, setFromAccount] = useLocalStorage('send-mail-from-account', '', { initializeWithValue: false });
  const [to, setTo] = useLocalStorage("send-mail-to", '', { initializeWithValue: false });
  const [subject, setSubject] = useLocalStorage('send-mail-subject', '', { initializeWithValue: false });
  const [html, setHtml] = useLocalStorage('send-mail-content', '', { initializeWithValue: false });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [accountPopoverOpen, setAccountPopoverOpen] = useState(false);

  const handleClear = () => {
    setTo('');
    setSubject('');
    setHtml('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (!fromAccount || !to || !subject || !html.trim()) {
      setError('Please fill in all required fields');
      return;
    }

    if (!passphrase) {
      setError('Passphrase required');
      return;
    }

    const account = accounts.find((a) => a.id === fromAccount);
    if (!account) {
      setError('Selected account not found');
      return;
    }

    setLoading(true);

    try {
      const creds = await getDecryptedCreds(account);

      // Use stored SMTP settings from account, with fallback to defaults
      const host = account.smtpHost || getDefaultSMTP(account.email);
      const port = account.smtpPort || (host.includes('gmail') ? 465 : 587);
      const secure = account.smtpSecure !== undefined ? account.smtpSecure : port === 465;

      // Process HTML: wrap each line in <p> tags and replace empty newlines with <br>
      const processedHtml = html
        .split('\n')
        .map((line) => {
          const trimmed = line.trim();
          if (trimmed === '') {
            return '<br>';
          }
          return `<p>${trimmed}</p>`;
        })
        .join('');

      // Format from field: "Name <email@example.com>" if name exists, otherwise just email
      const fromField = account.name 
        ? `${account.name} <${account.email}>`
        : account.email;

      const request: SendMailRequest = {
        smtp: {
          host,
          port,
          secure,
        },
        from: fromField,
        to: to.split(',').map((email) => email.trim()),
        subject,
        html: processedHtml,
        auth: creds,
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
      // setTo(''); // Only clear "To" field after sending
      setTimeout(() => setSuccess(false), 3000);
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
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      <Card className="flex-1 flex flex-col overflow-hidden gap-2">
        <CardHeader className="pb-2 flex-shrink-0">
          <CardTitle className="text-lg">Send Email</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 flex flex-col overflow-hidden pt-0">
          <form onSubmit={handleSubmit} className="flex-1 flex flex-col space-y-2 overflow-hidden">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {success && (
            <Alert className="bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800">
              <AlertDescription className="text-green-800 dark:text-green-200">
                Email sent successfully!
              </AlertDescription>
            </Alert>
          )}

          <div className="flex gap-3">
            <div className="space-y-1.5 min-w-[300px]">
              <Label htmlFor="fromAccount" className="text-xs">From Account</Label>
              <Popover open={accountPopoverOpen} onOpenChange={setAccountPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    id="fromAccount"
                    variant="outline"
                    role="combobox"
                    aria-expanded={accountPopoverOpen}
                    className="h-8 w-full justify-between text-sm font-normal"
                  >
                    {fromAccount
                      ? (() => {
                          const selected = accounts.find(a => a.id === fromAccount);
                          if (!selected) return 'Select account...';
                          return selected.name 
                            ? `${selected.name} (${selected.email})`
                            : selected.email;
                        })()
                      : 'Select account...'}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[450px] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search accounts..." />
                    <CommandList>
                      <CommandEmpty>No account found.</CommandEmpty>
                      <CommandGroup>
                        {accounts.map((account) => {
                          const smtpHost = account.smtpHost || getDefaultSMTP(account.email);
                          const isSelected = fromAccount === account.id;
                          return (
                            <CommandItem
                              key={account.id}
                              value={`${account.name || ''} ${account.email} ${smtpHost} ${account.tags?.join(' ') || ''}`}
                              onSelect={() => {
                                setFromAccount(account.id);
                                setAccountPopoverOpen(false);
                              }}
                              className="py-2.5"
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  isSelected ? "opacity-100" : "opacity-0"
                                )}
                              />
                              <div className="flex flex-col gap-1.5 w-full">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-sm">
                                    {account.name || account.email}
                                  </span>
                                  {account.name && (
                                    <span className="text-xs text-muted-foreground">
                                      {account.email}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                                  <span>SMTP: {smtpHost}</span>
                                  {account.tags && account.tags.length > 0 && (
                                    <span className="flex items-center gap-1 flex-wrap">
                                      • Tags:
                                      {account.tags.map((tag, idx) => (
                                        <span key={idx} className="px-1.5 py-0.5 rounded text-xs font-medium bg-primary/10 text-primary">
                                          {tag}
                                        </span>
                                      ))}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            <div className="flex-1 space-y-1.5 w-full">
              <Label htmlFor="to" className="text-xs">To (comma-separated)</Label>
              <Input
                id="to"
                type="text"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                required
                placeholder="recipient@example.com"
                className="h-8"
              />
            </div>
            <div className='flex items-end gap-3'>

            <Button type="submit" disabled={loading} size="sm" className="shrink-0 h-8">
                {loading ? 'Sending...' : 'Send'}
              </Button>

              <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleClear}
                  className="shrink-0 h-8"
                  title="Clear form"
                >
                  <X className="h-3.5 w-3.5 mr-1" />
                  Clear
                </Button>
            </div>
          </div>

          <div className="space-y-1.5 flex-shrink-0">
            <Label htmlFor="subject" className="text-xs">Subject</Label>
            <div className="flex gap-2">
              <Input
                id="subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                className="flex-1 h-8"
                placeholder="Subject"
              />
              
            </div>
          </div>

          <div className="flex-1 flex flex-col space-y-2 min-h-0">
            <div className="flex items-center justify-between">
              <Label htmlFor="htmlBody">Email Body</Label>
              <div className="flex items-center gap-2">
                <p className="text-xs text-muted-foreground">
                  Lines wrapped in &lt;p&gt; tags. Empty lines become &lt;br&gt;
                </p>
                
              </div>
            </div>
            <Textarea
              id="htmlBody"
              value={html}
              onChange={(e) => setHtml(e.target.value)}
              className="flex-1 min-h-0 resize-none"
              placeholder="Enter your email message here..."
              required
            />
          </div>
        </form>
      </CardContent>
    </Card>
    </div>
  );
}

