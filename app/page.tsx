'use client';

/**
 * Main dashboard page for the email inbox application
 */

import { useState, useEffect } from 'react';
import { useApp } from '@/lib/context';
import { EmailAccount } from '@/lib/storage';
import AddAccountForm from '@/components/AddAccountForm';
import AccountList from '@/components/AccountList';
import UnifiedInbox from '@/components/UnifiedInbox';
import AccountView from '@/components/AccountView';
import SendMailForm from '@/components/SendMailForm';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Plus, Download, MoreVertical, LogOut, Wrench, ArrowUp } from 'lucide-react';
import ImportExportDialog from '@/components/ImportExportDialog';
import PostalSetupVerifier from '@/components/PostalSetupVerifier';
import EmailDomainVerifier from '@/components/EmailDomainVerifier';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

type View = 'dashboard' | 'unified' | 'account' | 'send' | 'tools';
type ToolView = 'postal-setup' | 'email-domain' | null;

export default function Home() {
  const { passphrase, setPassphrase, accounts } = useApp();
  const [view, setView] = useState<View>('dashboard');
  const [toolView, setToolView] = useState<ToolView>(null);
  const [selectedAccount, setSelectedAccount] = useState<EmailAccount | null>(null);
  const [passphraseInput, setPassphraseInput] = useState('');
  const [addAccountOpen, setAddAccountOpen] = useState(false);
  const [accountToEdit, setAccountToEdit] = useState<EmailAccount | null>(null);
  const [importExportOpen, setImportExportOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  // Ensure component only renders on client to prevent SSR issues
  useEffect(() => {
    setMounted(true);
  }, []);

  // Handle scroll to show/hide scroll-to-top button
  useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 300);
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSetPassphrase = () => {
    if (passphraseInput.trim()) {
      setPassphrase(passphraseInput);
      setPassphraseInput('');
    }
  };

  const handleSelectAccount = (account: EmailAccount) => {
    setSelectedAccount(account);
    setView('account');
  };

  // Prevent hydration mismatch by not rendering until mounted
  if (!mounted) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (!passphrase) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-background">
        <Card className="max-w-md w-full">
          <CardHeader>
            <CardTitle className="text-2xl">Email Toolkit</CardTitle>
            <CardDescription>
              Enter a passphrase to encrypt your email account credentials.
              This passphrase is never sent to the server and is stored only in your browser.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="passphrase">Encryption Passphrase</Label>
              <Input
                id="passphrase"
                type="password"
                value={passphraseInput}
                onChange={(e) => setPassphraseInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSetPassphrase()}
                placeholder="Enter passphrase..."
                autoFocus
              />
            </div>
            <Button onClick={handleSetPassphrase} className="w-full">
              Set Passphrase
            </Button>
            <p className="text-xs text-muted-foreground">
              Note: For Gmail, you'll need to use an App Password instead of your regular password.
              Generate one at: Google Account → Security → App Passwords
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <nav className="border-b bg-card">
        <div className="max-w-7xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold">Email Toolkit</h1>
            <div className="flex items-center gap-2">
              <Button
                onClick={() => {
                  setAccountToEdit(null);
                  setAddAccountOpen(true);
                }}
                variant="default"
                size="sm"
              >
                <Plus className="mr-2 h-4 w-4" />
                Add Account
              </Button>
              <Button
                onClick={() => setView('dashboard')}
                variant={view === 'dashboard' ? 'default' : 'ghost'}
                size="sm"
              >
                Dashboard
              </Button>
              <Button
                onClick={() => setView('unified')}
                variant={view === 'unified' ? 'default' : 'ghost'}
                size="sm"
              >
                Unified Inbox
              </Button>
              <Button
                onClick={() => setView('send')}
                variant={view === 'send' ? 'default' : 'ghost'}
                size="sm"
              >
                Send Mail
              </Button>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant={view === 'tools' ? 'default' : 'outline'} size="sm">
                    <Wrench className="mr-2 h-4 w-4" />
                    Tools
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-56 p-2" align="end">
                  <div className="space-y-1">
                    <Button
                      onClick={() => {
                        setView('tools');
                        setToolView('postal-setup');
                      }}
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start"
                    >
                      Postal Setup Verification
                    </Button>
                    <Button
                      onClick={() => {
                        setView('tools');
                        setToolView('email-domain');
                      }}
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start"
                    >
                      Email Domain Verification
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm">
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-56 p-2" align="end">
                  <div className="space-y-1">
                    <Button
                      onClick={() => {
                        setImportExportOpen(true);
                      }}
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start"
                    >
                      <Download className="mr-2 h-4 w-4" />
                      Import/Export
                    </Button>
                    <Button
                      onClick={() => {
                        setPassphrase(null);
                        setView('dashboard');
                      }}
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start text-destructive hover:text-destructive"
                    >
                      <LogOut className="mr-2 h-4 w-4" />
                      Clear Passphrase
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-6">
        {view === 'dashboard' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-semibold mb-4">Accounts</h2>
              <AccountList 
                onSelectAccount={handleSelectAccount}
                onEditAccount={(account) => {
                  setAccountToEdit(account);
                  setAddAccountOpen(true);
                }}
              />
            </div>
          </div>
        )}

        {view === 'unified' && <UnifiedInbox />}

        {view === 'account' && selectedAccount && (
          <AccountView
            account={selectedAccount}
            accounts={accounts}
            onBack={() => {
              setView('dashboard');
              setSelectedAccount(null);
            }}
            onAccountChange={(account) => {
              setSelectedAccount(account);
            }}
          />
        )}

        {view === 'send' && <SendMailForm />}

        {view === 'tools' && (
          <div className="space-y-6">
            <div>
              <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
                <h2 className="text-xl font-semibold">DNS Verification Tools</h2>
                <div className="flex gap-2">
                  <Button
                    onClick={() => setToolView('postal-setup')}
                    variant={toolView === 'postal-setup' ? 'default' : 'outline'}
                    size="sm"
                  >
                    Postal Setup Verification
                  </Button>
                  <Button
                    onClick={() => setToolView('email-domain')}
                    variant={toolView === 'email-domain' ? 'default' : 'outline'}
                    size="sm"
                  >
                    Email Domain Verification
                  </Button>
                </div>
              </div>
              {toolView === 'postal-setup' && <PostalSetupVerifier />}
              {toolView === 'email-domain' && <EmailDomainVerifier />}
              {!toolView && (
                <Card>
                  <CardContent className="pt-6">
                    <p className="text-muted-foreground text-center">
                      Select a verification tool from above to get started.
                    </p>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        )}
      </main>

      <AddAccountForm 
        open={addAccountOpen} 
        onOpenChange={(open) => {
          setAddAccountOpen(open);
          if (!open) {
            setAccountToEdit(null);
          }
        }}
        accountToEdit={accountToEdit}
      />

      <ImportExportDialog
        open={importExportOpen}
        onOpenChange={setImportExportOpen}
        onAccountsImported={() => {
          // Accounts will be refreshed automatically via context
        }}
      />

      {/* Scroll to Top Button */}
      {showScrollTop && (
        <Button
          onClick={scrollToTop}
          className="fixed bottom-8 right-8 rounded-full h-12 w-12 shadow-lg z-50 hover:scale-110 transition-transform"
          size="icon"
        >
          <ArrowUp className="h-5 w-5" />
        </Button>
      )}
    </div>
  );
}
