'use client';

/**
 * Dialog component for importing and exporting email accounts
 */

import { useState, useRef } from 'react';
import { useApp } from '@/lib/context';
import { exportAccounts, importAccounts } from '@/lib/storage';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Download, Upload } from 'lucide-react';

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
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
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

    setImporting(true);
    setError(null);
    setSuccess(null);
    setImportResult(null);

    try {
      const text = await file.text();
      const result = await importAccounts(text, passphrase);

      setImportResult(result);
      
      if (result.imported > 0) {
        setSuccess(`Successfully imported ${result.imported} account(s)`);
        refreshAccounts();
        if (onAccountsImported) {
          onAccountsImported();
        }
      } else if (result.skipped > 0) {
        setSuccess(`No new accounts imported. ${result.skipped} account(s) already exist.`);
      }

      // Clear file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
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
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import / Export Accounts</DialogTitle>
          <DialogDescription>
            Export your accounts as JSON for backup, or import accounts from a JSON file.
            Note: Accounts are exported with encrypted credentials. You'll need the same passphrase to import them.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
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
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={handleFileChange}
              />
              <Button
                onClick={handleFileSelect}
                disabled={importing || !passphrase}
                variant="outline"
                className="w-full"
              >
                <Upload className="mr-2 h-4 w-4" />
                {importing ? 'Importing...' : 'Select File to Import'}
              </Button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button
              variant="outline"
              onClick={() => {
                onOpenChange(false);
                setError(null);
                setSuccess(null);
                setImportResult(null);
                if (fileInputRef.current) {
                  fileInputRef.current.value = '';
                }
              }}
            >
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

