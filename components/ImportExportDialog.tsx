'use client';

/**
 * Dialog component for importing and exporting email accounts
 */

import { useState, useRef } from 'react';
import { useApp } from '@/lib/context';
import { exportAccounts, importAccounts, validateImportAccounts } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Download, Upload, Eye, EyeOff, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';

interface ImportExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAccountsImported?: () => void;
}

export default function ImportExportDialog({
  open,
  onOpenChange,
  onAccountsImported,
}: ImportExportDialogProps) {
  const { passphrase, refreshAccounts } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [oldPassphrase, setOldPassphrase] = useState('');
  const [showOldPassphrase, setShowOldPassphrase] = useState(false);
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [validationResult, setValidationResult] = useState<{
    valid: Array<{ email: string; name?: string; tags?: string[] }>;
    invalid: Array<{ email: string; error: string }>;
    existing: Array<{ email: string; name?: string }>;
  } | null>(null);
  const [importResult, setImportResult] = useState<{
    imported: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  const handleExport = async () => {
    if (!passphrase) {
      setError('Passphrase required for export');
      return;
    }

    setExporting(true);
    setError(null);
    setSuccess(null);

    try {
      const jsonData = await exportAccounts();
      
      // Create blob and download
      const blob = new Blob([jsonData], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `email-accounts-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setSuccess('Accounts exported successfully!');
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export accounts');
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!passphrase) {
      setError('Passphrase required for import');
      return;
    }

    setValidating(true);
    setError(null);
    setSuccess(null);
    setValidationResult(null);
    setImportResult(null);

    try {
      const text = await file.text();
      setFileContent(text);
      
      // Validate accounts and check passphrase compatibility
      const validation = await validateImportAccounts(
        text,
        passphrase,
        oldPassphrase.trim() || undefined
      );
      
      setValidationResult(validation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to validate import file');
      setFileContent(null);
    } finally {
      setValidating(false);
    }
  };

  const handleStartImport = async () => {
    if (!fileContent || !passphrase) {
      setError('File content or passphrase missing');
      return;
    }

    setImporting(true);
    setError(null);
    setSuccess(null);
    setImportResult(null);

    try {
      const result = await importAccounts(
        fileContent,
        passphrase,
        oldPassphrase.trim() || undefined
      );

      setImportResult(result);
      
      if (result.imported > 0) {
        setSuccess(`Successfully imported ${result.imported} account(s)`);
        refreshAccounts();
        if (onAccountsImported) {
          onAccountsImported();
        }
        // Reset validation state after successful import
        setValidationResult(null);
        setFileContent(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      } else if (result.skipped > 0) {
        setSuccess(`No new accounts imported. ${result.skipped} account(s) already exist.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import accounts');
    } finally {
      setImporting(false);
    }
  };

  const handleFileSelect = () => {
    fileInputRef.current?.click();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle>Import / Export Accounts</DialogTitle>
          <DialogDescription>
            Export your accounts as JSON for backup, or import accounts from a JSON file.
            Note: Accounts are exported with encrypted credentials. You'll need the same passphrase to import them.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 overflow-y-auto flex-1 min-h-0 pr-2">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {success && (
            <Alert className="bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800">
              <AlertDescription className="text-green-800 dark:text-green-200">
                {success}
              </AlertDescription>
            </Alert>
          )}

          {importResult && importResult.errors.length > 0 && (
            <Alert variant="destructive">
              <AlertDescription>
                <div className="font-semibold mb-2">Import Errors:</div>
                <ul className="list-disc list-inside space-y-1 text-sm">
                  {importResult.errors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          {/* Export Section */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">Export Accounts</h3>
            <p className="text-sm text-muted-foreground">
              Download all your accounts as a JSON file for backup.
            </p>
            <Button
              onClick={handleExport}
              disabled={exporting || !passphrase}
              className="w-full"
            >
              <Download className="mr-2 h-4 w-4" />
              {exporting ? 'Exporting...' : 'Export Accounts'}
            </Button>
          </div>

          <div className="border-t pt-6">
            {/* Import Section */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold">Import Accounts</h3>
              <p className="text-sm text-muted-foreground">
                Import accounts from a JSON file. Accounts with existing emails will be skipped.
                If the accounts were encrypted with a different passphrase, provide it below.
              </p>
              
              <div className="space-y-2">
                <Label htmlFor="oldPassphrase" className="text-xs">
                  Old Passphrase (optional)
                </Label>
                <div className="relative">
                  <Input
                    id="oldPassphrase"
                    type={showOldPassphrase ? 'text' : 'password'}
                    value={oldPassphrase}
                    onChange={(e) => setOldPassphrase(e.target.value)}
                    placeholder="Enter passphrase used to encrypt the imported accounts"
                    className="pr-10"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                    onClick={() => setShowOldPassphrase(!showOldPassphrase)}
                    tabIndex={-1}
                  >
                    {showOldPassphrase ? (
                      <EyeOff className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <Eye className="h-4 w-4 text-muted-foreground" />
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Leave empty if accounts use the same passphrase as current application.
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={handleFileChange}
                disabled={validating || importing}
              />
              <Button
                onClick={handleFileSelect}
                disabled={validating || importing || !passphrase}
                variant="outline"
                className="w-full"
              >
                <Upload className="mr-2 h-4 w-4" />
                {validating ? 'Validating...' : 'Select File to Validate'}
              </Button>

              {/* Validation Preview */}
              {validationResult && (
                <div className="space-y-3 mt-4 p-4 border rounded-lg bg-muted/50">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-sm font-semibold">Validation Results</h4>
                    <Button
                      onClick={() => {
                        setValidationResult(null);
                        setFileContent(null);
                        if (fileInputRef.current) {
                          fileInputRef.current.value = '';
                        }
                      }}
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                    >
                      Clear
                    </Button>
                  </div>

                  {validationResult.valid.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm text-green-600 dark:text-green-400">
                        <CheckCircle2 className="h-4 w-4" />
                        <span className="font-medium">
                          {validationResult.valid.length} account(s) ready to import
                        </span>
                      </div>
                      <div className="max-h-32 overflow-y-auto space-y-1">
                        {validationResult.valid.map((acc, idx) => (
                          <div key={idx} className="text-xs text-muted-foreground ml-6">
                            • {acc.name || acc.email} {acc.name && `(${acc.email})`}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {validationResult.existing.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm text-yellow-600 dark:text-yellow-400">
                        <AlertCircle className="h-4 w-4" />
                        <span className="font-medium">
                          {validationResult.existing.length} account(s) already exist (will be skipped)
                        </span>
                      </div>
                      <div className="max-h-32 overflow-y-auto space-y-1">
                        {validationResult.existing.map((acc, idx) => (
                          <div key={idx} className="text-xs text-muted-foreground ml-6">
                            • {acc.name || acc.email} {acc.name && `(${acc.email})`}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {validationResult.invalid.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400">
                        <XCircle className="h-4 w-4" />
                        <span className="font-medium">
                          {validationResult.invalid.length} account(s) cannot be imported
                        </span>
                      </div>
                      <div className="max-h-32 overflow-y-auto space-y-1">
                        {validationResult.invalid.map((acc, idx) => (
                          <div key={idx} className="text-xs text-muted-foreground ml-6">
                            • {acc.email}: {acc.error}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {validationResult.valid.length > 0 && (
                    <Button
                      onClick={handleStartImport}
                      disabled={importing}
                      className="w-full mt-4"
                    >
                      {importing ? 'Importing...' : `Import ${validationResult.valid.length} Account(s)`}
                    </Button>
                  )}

                  {validationResult.valid.length === 0 && (
                    <Alert className="mt-4">
                      <AlertDescription className="text-sm">
                        No accounts can be imported. Please check the passphrase or file content.
                      </AlertDescription>
                    </Alert>
                  )}
                </div>
              )}
            </div>
          </div>

        </div>

        <div className="flex justify-end gap-2 pt-2 border-t flex-shrink-0">
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
              setError(null);
              setSuccess(null);
              setImportResult(null);
              setValidationResult(null);
              setFileContent(null);
              setOldPassphrase('');
              setShowOldPassphrase(false);
              if (fileInputRef.current) {
                fileInputRef.current.value = '';
              }
            }}
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

