/**
 * IndexedDB storage wrapper for encrypted email account credentials
 * Uses idb library for a simpler Promise-based API
 */

import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { encrypt, decrypt } from './crypto';

export interface EmailAccount {
  id: string;
  email: string;
  name?: string; // Display name for the account
  tags?: string[]; // Tags for organizing accounts
  host?: string; // IMAP host
  port?: number; // IMAP port
  protocol: 'imap' | 'pop';
  smtpHost?: string; // SMTP host
  smtpPort?: number; // SMTP port
  smtpSecure?: boolean; // SMTP secure (TLS/SSL)
  encryptedCreds: string; // Base64-encoded encrypted JSON: { user, pass }
  createdAt: number;
  updatedAt: number;
}

interface AccountsDB extends DBSchema {
  accounts: {
    key: string; // account id
    value: EmailAccount;
    indexes: { 'by-email': string };
  };
}

const DB_NAME = 'email-inbox-db';
const DB_VERSION = 1;
const STORE_NAME = 'accounts';

let dbPromise: Promise<IDBPDatabase<AccountsDB>> | null = null;

function getDB(): Promise<IDBPDatabase<AccountsDB>> {
  if (!dbPromise) {
    dbPromise = openDB<AccountsDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const store = db.createObjectStore(STORE_NAME, {
          keyPath: 'id',
        });
        store.createIndex('by-email', 'email');
      },
    });
  }
  return dbPromise;
}

/**
 * Stores an account with encrypted credentials
 */
export async function saveAccount(
  account: Omit<EmailAccount, 'id' | 'encryptedCreds' | 'createdAt' | 'updatedAt'> & {
    password: string;
  },
  passphrase: string
): Promise<string> {
  const db = await getDB();
  
  // Encrypt credentials
  const credsJson = JSON.stringify({
    user: account.email,
    pass: account.password,
  });
  const encryptedCreds = await encrypt(credsJson, passphrase);

  const now = Date.now();
  const accountData: EmailAccount = {
    id: crypto.randomUUID(),
    email: account.email,
    name: account.name,
    tags: account.tags,
    host: account.host,
    port: account.port,
    protocol: account.protocol,
    smtpHost: account.smtpHost,
    smtpPort: account.smtpPort,
    smtpSecure: account.smtpSecure,
    encryptedCreds,
    createdAt: now,
    updatedAt: now,
  };

  await db.put(STORE_NAME, accountData);
  return accountData.id;
}

/**
 * Updates an existing account
 */
export async function updateAccount(
  id: string,
  updates: Partial<Omit<EmailAccount, 'id' | 'createdAt'>> & {
    password?: string;
  },
  passphrase: string
): Promise<void> {
  const db = await getDB();
  const existing = await db.get(STORE_NAME, id);
  
  if (!existing) {
    throw new Error('Account not found');
  }

  const accountData: EmailAccount = {
    ...existing,
    email: updates.email !== undefined ? updates.email : existing.email,
    name: updates.name !== undefined ? updates.name : existing.name,
    tags: updates.tags !== undefined ? updates.tags : existing.tags,
    host: updates.host !== undefined ? updates.host : existing.host,
    port: updates.port !== undefined ? updates.port : existing.port,
    protocol: updates.protocol !== undefined ? updates.protocol : existing.protocol,
    smtpHost: updates.smtpHost !== undefined ? updates.smtpHost : existing.smtpHost,
    smtpPort: updates.smtpPort !== undefined ? updates.smtpPort : existing.smtpPort,
    smtpSecure: updates.smtpSecure !== undefined ? updates.smtpSecure : existing.smtpSecure,
    encryptedCreds: existing.encryptedCreds, // Keep existing encrypted creds by default
    updatedAt: Date.now(),
  };

  // If password is provided and not empty, re-encrypt credentials
  if (updates.password !== undefined && updates.password.trim() !== '') {
    const credsJson = JSON.stringify({
      user: accountData.email,
      pass: updates.password,
    });
    accountData.encryptedCreds = await encrypt(credsJson, passphrase);
  }
  // If password is empty/undefined, keep existing encryptedCreds (already set above)

  await db.put(STORE_NAME, accountData);
}

/**
 * Gets all accounts (without decrypting credentials)
 */
export async function getAllAccounts(): Promise<EmailAccount[]> {
  const db = await getDB();
  return db.getAll(STORE_NAME);
}

/**
 * Gets a single account by ID
 */
export async function getAccount(id: string): Promise<EmailAccount | undefined> {
  const db = await getDB();
  return db.get(STORE_NAME, id);
}

/**
 * Deletes an account
 */
export async function deleteAccount(id: string): Promise<void> {
  const db = await getDB();
  await db.delete(STORE_NAME, id);
}

/**
 * Decrypts credentials for an account
 */
export async function decryptCredentials(
  account: EmailAccount,
  passphrase: string
): Promise<{ user: string; pass: string }> {
  const credsJson = await decrypt(account.encryptedCreds, passphrase);
  return JSON.parse(credsJson);
}

/**
 * Exports all accounts as JSON (encrypted credentials included)
 */
export async function exportAccounts(): Promise<string> {
  const accounts = await getAllAccounts();
  return JSON.stringify(accounts, null, 2);
}

/**
 * Validates accounts from JSON and checks passphrase compatibility
 * Returns preview of which accounts can be imported
 */
export async function validateImportAccounts(
  jsonData: string,
  passphrase: string,
  oldPassphrase?: string
): Promise<{
  valid: Array<{ email: string; name?: string; tags?: string[] }>;
  invalid: Array<{ email: string; error: string }>;
  existing: Array<{ email: string; name?: string }>;
}> {
  let accountsToImport: EmailAccount[];
  
  try {
    accountsToImport = JSON.parse(jsonData);
  } catch (error) {
    throw new Error('Invalid JSON format');
  }

  if (!Array.isArray(accountsToImport)) {
    throw new Error('Expected an array of accounts');
  }

  const existingAccounts = await getAllAccounts();
  const existingEmails = new Set(existingAccounts.map(a => a.email.toLowerCase()));
  
  const valid: Array<{ email: string; name?: string; tags?: string[] }> = [];
  const invalid: Array<{ email: string; error: string }> = [];
  const existing: Array<{ email: string; name?: string }> = [];

  for (const account of accountsToImport) {
    // Validate account structure
    if (!account.email || !account.encryptedCreds) {
      invalid.push({
        email: account.email || 'unknown',
        error: 'Missing required fields (email or encryptedCreds)',
      });
      continue;
    }

    // Check if account already exists (by email)
    if (existingEmails.has(account.email.toLowerCase())) {
      existing.push({
        email: account.email,
        name: account.name,
      });
      continue;
    }

    // Try to decrypt credentials
    try {
      if (oldPassphrase) {
        // Try with old passphrase
        await decryptCredentials(account as EmailAccount, oldPassphrase);
      } else {
        // Try with current passphrase
        await decryptCredentials(account as EmailAccount, passphrase);
      }
      
      // If decryption succeeds, account is valid
      valid.push({
        email: account.email,
        name: account.name,
        tags: account.tags,
      });
    } catch (e) {
      const errorMsg = oldPassphrase
        ? 'Cannot be decrypted with old passphrase'
        : 'Cannot be decrypted with current passphrase';
      invalid.push({
        email: account.email,
        error: errorMsg,
      });
    }
  }

  return { valid, invalid, existing };
}

/**
 * Imports accounts from JSON
 * Validates the structure and saves accounts
 * If oldPassphrase is provided, decrypts with old passphrase and re-encrypts with current passphrase
 */
export async function importAccounts(
  jsonData: string,
  passphrase: string,
  oldPassphrase?: string
): Promise<{ imported: number; skipped: number; errors: string[] }> {
  let accountsToImport: EmailAccount[];
  
  try {
    accountsToImport = JSON.parse(jsonData);
  } catch (error) {
    throw new Error('Invalid JSON format');
  }

  if (!Array.isArray(accountsToImport)) {
    throw new Error('Expected an array of accounts');
  }

  const existingAccounts = await getAllAccounts();
  const existingEmails = new Set(existingAccounts.map(a => a.email.toLowerCase()));
  
  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const account of accountsToImport) {
    try {
      // Validate account structure
      if (!account.email || !account.encryptedCreds) {
        errors.push(`Account missing required fields: ${account.email || 'unknown'}`);
        continue;
      }

      // Check if account already exists (by email)
      if (existingEmails.has(account.email.toLowerCase())) {
        skipped++;
        continue;
      }

      let encryptedCreds: string;
      
      if (oldPassphrase) {
        // Decrypt with old passphrase and re-encrypt with current passphrase
        try {
          const decryptedCreds = await decryptCredentials(account as EmailAccount, oldPassphrase);
          // Re-encrypt with current passphrase
          const credsJson = JSON.stringify(decryptedCreds);
          encryptedCreds = await encrypt(credsJson, passphrase);
        } catch (e) {
          errors.push(`Account ${account.email}: Credentials cannot be decrypted with old passphrase`);
          continue;
        }
      } else {
        // Validate encrypted credentials can be decrypted with current passphrase
        try {
          await decryptCredentials(account as EmailAccount, passphrase);
          encryptedCreds = account.encryptedCreds; // Keep encrypted credentials as-is
        } catch (e) {
          errors.push(`Account ${account.email}: Credentials cannot be decrypted with current passphrase. If these accounts were encrypted with a different passphrase, please provide the old passphrase.`);
          continue;
        }
      }

      // Create new account with imported data
      const accountData: EmailAccount = {
        id: crypto.randomUUID(), // Generate new ID
        email: account.email,
        name: account.name,
        tags: account.tags,
        host: account.host,
        port: account.port,
        protocol: account.protocol || 'imap',
        smtpHost: account.smtpHost,
        smtpPort: account.smtpPort,
        smtpSecure: account.smtpSecure,
        encryptedCreds: encryptedCreds,
        createdAt: account.createdAt || Date.now(),
        updatedAt: Date.now(),
      };

      const db = await getDB();
      await db.put(STORE_NAME, accountData);
      existingEmails.add(account.email.toLowerCase()); // Track newly imported
      imported++;
    } catch (error) {
      errors.push(`Account ${account.email || 'unknown'}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  return { imported, skipped, errors };
}

