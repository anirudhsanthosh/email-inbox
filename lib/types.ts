/**
 * Shared TypeScript types for API requests and responses
 */

export interface EmailMessage {
  id: string; // Unique identifier (uid + accountEmail)
  uid: number; // IMAP UID
  accountEmail: string;
  from: string;
  to: string | string[];
  subject: string;
  date: string; // ISO date string
  snippet: string; // Preview text
  unread?: boolean;
}

export interface FetchMailRequest {
  provider: 'imap' | 'pop';
  email: string;
  host?: string;
  port?: number;
  mailbox?: string; // Mailbox/folder name (default: 'INBOX')
  creds: {
    user: string;
    pass: string;
  };
  options?: {
    limit?: number;
    since?: string; // ISO date string
    unread?: boolean;
  };
}

export interface FetchMailResponse {
  meta: {
    count: number;
  };
  messages: EmailMessage[];
}

export interface FetchMessageRequest {
  email: string;
  host?: string;
  port?: number;
  mailbox?: string; // Mailbox/folder name (default: 'INBOX')
  creds: {
    user: string;
    pass: string;
  };
  uid: number;
}

export interface FetchMessageResponse {
  body: {
    text?: string;
    html?: string;
  };
  raw: string; // RFC822 raw source
  headers: Record<string, string | string[]>;
}

export interface SearchMailRequest {
  email: string;
  host?: string;
  port?: number;
  mailbox?: string; // Mailbox/folder name (default: 'INBOX')
  creds: {
    user: string;
    pass: string;
  };
  query: string;
  options?: {
    limit?: number;
  };
}

export interface SearchMailResponse {
  meta: {
    count: number;
  };
  messages: EmailMessage[];
}

export interface SendMailRequest {
  smtp: {
    host: string;
    port: number;
    secure: boolean; // true for TLS/SSL
  };
  from: string;
  to: string[];
  subject: string;
  html?: string;
  text?: string;
  auth: {
    user: string;
    pass: string;
  };
  headers?: {
    'In-Reply-To'?: string;
    'References'?: string;
  };
}

export interface SendMailResponse {
  success: boolean;
  messageId?: string;
  error?: string;
}

