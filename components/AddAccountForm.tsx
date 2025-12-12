'use client';

/**
 * Form component for adding a new email account (Dialog version)
 */

import { useState, useEffect } from 'react';
import { saveAccount, updateAccount, EmailAccount } from '@/lib/storage';
import { useApp } from '@/lib/context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { Eye, EyeOff } from 'lucide-react';

interface AddAccountFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountToEdit?: EmailAccount | null;
}

export default function AddAccountForm({ open, onOpenChange, accountToEdit }: AddAccountFormProps) {
  const { passphrase, refreshAccounts, getDecryptedCreds } = useApp();
  const isEditMode = !!accountToEdit;
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [tags, setTags] = useState('');
  const [password, setPassword] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('993');
  const [protocol, setProtocol] = useState<'imap' | 'pop'>('imap');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('465');
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message?: string; error?: string; results?: any } | null>(null);

  const handleTestConnection = async () => {
    if (!email || !password) {
      setTestResult({
        success: false,
        error: 'Please enter email and password first',
      });
      return;
    }

    setTesting(true);
    setTestResult(null);
    setError(null);

    try {
      // Determine IMAP host/port
      const domain = email.split('@')[1]?.toLowerCase();
      let defaultIMAPHost = '';
      let defaultSMTPHost = '';
      
      if (domain?.includes('gmail')) {
        defaultIMAPHost = 'imap.gmail.com';
        defaultSMTPHost = 'smtp.gmail.com';
      } else if (domain?.includes('outlook') || domain?.includes('hotmail')) {
        defaultIMAPHost = 'outlook.office365.com';
        defaultSMTPHost = 'smtp-mail.outlook.com';
      } else if (domain?.includes('yahoo')) {
        defaultIMAPHost = 'imap.mail.yahoo.com';
        defaultSMTPHost = 'smtp.mail.yahoo.com';
      } else {
        defaultIMAPHost = `imap.${domain || 'localhost'}`;
        defaultSMTPHost = `smtp.${domain || 'localhost'}`;
      }

      const testIMAPHost = host || defaultIMAPHost;
      const testIMAPPort = parseInt(port) || 993;
      
      const testSMTPHost = smtpHost || defaultSMTPHost;
      const testSMTPPort = parseInt(smtpPort) || 465;
      const testSMTPSecure = smtpSecure !== undefined ? smtpSecure : testSMTPPort === 465;

      const response = await fetch('/api/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          host: testIMAPHost,
          port: testIMAPPort,
          smtpHost: testSMTPHost,
          smtpPort: testSMTPPort,
          smtpSecure: testSMTPSecure,
          creds: {
            user: email,
            pass: password,
          },
        }),
      });

      const result = await response.json();

      if (result.success) {
        const messages: string[] = [];
        if (result.results?.imap?.success) {
          messages.push('IMAP: ✓');
        }
        if (result.results?.smtp?.success) {
          messages.push('SMTP: ✓');
        }
        setTestResult({
          success: true,
          message: result.message || `Connection successful! ${messages.join(' ')}`,
          results: result.results,
        });
      } else {
        const errors: string[] = [];
        if (result.results?.imap && !result.results.imap.success) {
          errors.push(`IMAP: ${result.results.imap.error || 'Failed'}`);
        }
        if (result.results?.smtp && !result.results.smtp.success) {
          errors.push(`SMTP: ${result.results.smtp.error || 'Failed'}`);
        }
        setTestResult({
          success: false,
          error: result.error || errors.join('; ') || 'Connection failed',
          results: result.results,
        });
      }
    } catch (err) {
      setTestResult({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to test connection',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    setTestResult(null);

    if (!passphrase) {
      setError('Please set a passphrase first');
      return;
    }

    if (!email) {
      setError('Email is required');
      return;
    }

    if (!isEditMode && !password) {
      setError('Password is required');
      return;
    }

    // In edit mode, password is optional - if not provided, keep existing password

    setLoading(true);

    try {
      // Parse tags from comma-separated string
      const tagsArray = tags.trim() 
        ? tags.split(',').map(t => t.trim()).filter(t => t.length > 0)
        : undefined;

      if (isEditMode && accountToEdit) {
        // Update existing account
        await updateAccount(
          accountToEdit.id,
          {
            email,
            name: name.trim() || undefined,
            tags: tagsArray,
            password: password.trim() !== '' ? password : undefined, // Only update password if provided
            host: host || undefined,
            port: port ? parseInt(port) : undefined,
            protocol,
            smtpHost: smtpHost || undefined,
            smtpPort: smtpPort ? parseInt(smtpPort) : undefined,
            smtpSecure: smtpSecure,
          },
          passphrase
        );
      } else {
        // Create new account
        await saveAccount(
          {
            email,
            name: name.trim() || undefined,
            tags: tagsArray,
            password,
            host: host || undefined,
            port: port ? parseInt(port) : undefined,
            protocol,
            smtpHost: smtpHost || undefined,
            smtpPort: smtpPort ? parseInt(smtpPort) : undefined,
            smtpSecure: smtpSecure,
          },
          passphrase
        );
      }

      setSuccess(true);
      setTestResult(null);
      await refreshAccounts();
      
      // Close dialog after successful save
      setTimeout(() => {
        setSuccess(false);
        onOpenChange(false);
      }, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${isEditMode ? 'update' : 'save'} account`);
    } finally {
      setLoading(false);
    }
  };

  // Load account data when editing
  useEffect(() => {
    if (open && accountToEdit) {
      setEmail(accountToEdit.email);
      setName(accountToEdit.name || '');
      setTags(accountToEdit.tags?.join(', ') || '');
      setHost(accountToEdit.host || '');
      setPort(accountToEdit.port?.toString() || '993');
      setProtocol(accountToEdit.protocol);
      setSmtpHost(accountToEdit.smtpHost || '');
      setSmtpPort(accountToEdit.smtpPort?.toString() || '465');
      setSmtpSecure(accountToEdit.smtpSecure !== undefined ? accountToEdit.smtpSecure : true);
      setPassword(''); // Don't pre-fill password for security
      setShowPassword(false);
      setError(null);
      setSuccess(false);
      setTestResult(null);
    } else if (!open) {
      // Reset form when dialog closes
      setEmail('');
      setName('');
      setTags('');
      setPassword('');
      setHost('');
      setPort('993');
      setSmtpHost('');
      setSmtpPort('465');
      setSmtpSecure(true);
      setShowPassword(false);
      setError(null);
      setSuccess(false);
      setTestResult(null);
    }
  }, [open, accountToEdit]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEditMode ? 'Edit Email Account' : 'Add Email Account'}</DialogTitle>
          <DialogDescription>
            {isEditMode 
              ? 'Update email account settings. Leave password blank to keep existing password.'
              : 'Add a new email account. Credentials will be encrypted and stored locally in your browser.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          
          {success && (
            <Alert className="bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800">
              <AlertDescription className="text-green-800 dark:text-green-200">
                Account {isEditMode ? 'updated' : 'added'} successfully!
              </AlertDescription>
            </Alert>
          )}

          {testResult && (
            <Alert
              variant={testResult.success ? 'default' : 'destructive'}
              className={testResult.success ? 'bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800' : ''}
            >
              <AlertDescription
                className={testResult.success ? 'text-green-800 dark:text-green-200' : 'text-destructive'}
              >
                {testResult.success ? (
                  testResult.message
                ) : (
                  <div className="space-y-2">
                    <div className="font-semibold">{testResult.error}</div>
                    {testResult.results && (
                      <div className="text-sm space-y-1 mt-2">
                        {testResult.results.imap && !testResult.results.imap.success && (
                          <div>
                            <strong>IMAP Error:</strong> {testResult.results.imap.error || 'Connection failed'}
                          </div>
                        )}
                        {testResult.results.smtp && !testResult.results.smtp.success && (
                          <div>
                            <strong>SMTP Error:</strong> {testResult.results.smtp.error || 'Connection failed'}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="name">Name (optional)</Label>
            <Input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Display name for sending emails"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="tags">Tags (optional, comma-separated)</Label>
            <Input
              id="tags"
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="e.g., work, personal, client"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">
              Password / App Password {isEditMode && '(leave blank to keep existing)'}
            </Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!isEditMode}
                placeholder="Use app password for Gmail"
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <Eye className="h-4 w-4 text-muted-foreground" />
                )}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="protocol">Protocol</Label>
            <Select value={protocol} onValueChange={(value) => setProtocol(value as 'imap' | 'pop')}>
              <SelectTrigger id="protocol">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="imap">IMAP</SelectItem>
                <SelectItem value="pop">POP3</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="host">Host (optional - auto-detected)</Label>
            <Input
              id="host"
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="e.g., imap.gmail.com"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="port">IMAP Port</Label>
            <Select value={port} onValueChange={setPort}>
              <SelectTrigger id="port">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="993">993 (SSL/TLS)</SelectItem>
                <SelectItem value="143">143 (STARTTLS)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="border-t pt-4 space-y-4">
            <h3 className="font-semibold text-sm">SMTP Settings (for sending emails)</h3>
            
            <div className="space-y-2">
              <Label htmlFor="smtpHost">SMTP Host (optional - auto-detected)</Label>
              <Input
                id="smtpHost"
                type="text"
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="e.g., smtp.gmail.com"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="smtpPort">SMTP Port</Label>
              <Select 
                value={smtpPort} 
                onValueChange={(value) => {
                  setSmtpPort(value);
                  // Auto-set secure based on port (465 = SSL, 587 = STARTTLS)
                  setSmtpSecure(value === '465');
                }}
              >
                <SelectTrigger id="smtpPort">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="465">465 (SSL/TLS)</SelectItem>
                  <SelectItem value="587">587 (STARTTLS)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || !email || !password}
              variant="outline"
              className="flex-1"
            >
              {testing ? 'Testing...' : 'Test Connection'}
            </Button>
            <Button type="submit" disabled={loading || testing} className="flex-1">
              {loading ? (isEditMode ? 'Updating...' : 'Saving...') : (isEditMode ? 'Update Account' : 'Add Account')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

