/**
 * IndexedDB storage wrapper for encrypted email account credentials
 * Uses idb library for a simpler Promise-based API
 */

import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { encrypt, decrypt } from './crypto';

export interface EmailAccount {
  id: string;
  email: string;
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

