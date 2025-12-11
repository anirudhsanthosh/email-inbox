/**
 * POST /api/fetch-mail
 * Fetches email headers/snippets from an IMAP server
 * 
 * SECURITY: Credentials are ephemeral and never logged or persisted.
 * Connection is opened, used, and closed within this request.
 */

import { NextRequest, NextResponse } from 'next/server';
import imaps from 'imap-simple';
import { FetchMailRequest, FetchMailResponse, EmailMessage } from '@/lib/types';

// Simple in-memory rate limiting (for POC)
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW = 60000; // 1 minute
const RATE_LIMIT_MAX = 30; // max requests per window

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const record = rateLimitMap.get(ip);

  if (!record || now > record.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW });
    return true;
  }

  if (record.count >= RATE_LIMIT_MAX) {
    return false;
  }

  record.count++;
  return true;
}

function sanitizeError(error: unknown): string {
  if (!error) return 'Unknown error';
  
  let message = '';
  let details = '';
  
  if (error instanceof Error) {
    message = error.message;
    // Include error code if available (e.g., ECONNREFUSED, ETIMEDOUT)
    if ('code' in error && error.code) {
      details = `Error code: ${error.code}. `;
    }
    // Include error name/type
    if (error.name && error.name !== 'Error') {
      details += `Type: ${error.name}. `;
    }
  } else {
    message = String(error);
  }
  
  // Sanitize credentials but keep error details
  const sanitized = message.replace(/password|pass|auth|credential/gi, '[REDACTED]');
  
  return details ? `${sanitized} (${details.trim()})` : sanitized;
}

export async function POST(request: NextRequest) {
  const clientIp = request.headers.get('x-forwarded-for') || 'unknown';

  // Rate limiting
  if (!checkRateLimit(clientIp)) {
    return NextResponse.json(
      { error: 'Rate limit exceeded' },
      { status: 429 }
    );
  }

  let connection: imaps.ImapSimple | null = null;

  try {
    const body: FetchMailRequest = await request.json();

    // Validate input
    if (!body.email || !body.creds?.user || !body.creds?.pass) {
      return NextResponse.json(
        { error: 'Missing required fields: email, creds.user, creds.pass' },
        { status: 400 }
      );
    }

    // Determine IMAP host/port (defaults for common providers)
    const host = body.host || getDefaultHost(body.email);
    const port = body.port || (host.includes('gmail') ? 993 : 143);
    const secure = port === 993;

    // Configure IMAP connection
    const config = {
      imap: {
        user: body.creds.user,
        password: body.creds.pass,
        host: host,
        port: port,
        tls: secure,
        tlsOptions: { rejectUnauthorized: false }, // For POC; use proper certs in production
        authTimeout: 10000,
      },
    };

    // Connect to IMAP server
    connection = await imaps.connect(config);

    // Open specified mailbox or default to INBOX
    const mailbox = body.mailbox || 'INBOX';
    await connection.openBox(mailbox);

    // Build search criteria
    const searchCriteria: any[] = ['ALL'];
    if (body.options?.since) {
      searchCriteria.push(['SINCE', new Date(body.options.since)]);
    }
    if (body.options?.unread) {
      searchCriteria.push(['UNSEEN']);
    }

    // Limit results
    const limit = body.options?.limit || 50;

    // Search for messages and fetch headers in one call
    const messages = await connection.search(searchCriteria, {
      bodies: 'HEADER',
      struct: true,
    });

    // Limit results
    const limitedMessages = messages.slice(0, limit);

    if (limitedMessages.length === 0) {
      await connection.end();
      return NextResponse.json<FetchMailResponse>({
        meta: { count: 0 },
        messages: [],
      });
    }

    // Parse messages
    const emailMessages: EmailMessage[] = [];

    for (const message of limitedMessages) {
      if (!message) continue;

      // Extract UID and flags from message attributes
      const attributes = (message as any).attributes;
      const uid = attributes?.uid;
      if (!uid) continue;

      // Check if message is unread by examining flags
      // A message is unread if it doesn't have the \Seen flag
      const flags = attributes?.flags || [];
      const isUnread = !flags.some((flag: string) => 
        flag === '\\Seen' || flag === 'SEEN' || flag === 'Seen'
      );

      // Extract header from message parts
      const headerPart = (message as any).parts?.find((part: any) => part.which === 'HEADER');
      const header = headerPart?.body || (message as any).parts?.[0]?.body || (message as any).body;
      
      const parsedHeader = parseHeader(header);

      // Get snippet (first 200 chars of body preview)
      let snippet = '';
      try {
        // Use getPartData to fetch text body for snippet
        const textPart = await connection.getPartData(message, { which: 'TEXT' });
        if (textPart) {
          const textBody = typeof textPart === 'string' ? textPart : textPart.toString();
          snippet = textBody.substring(0, 200).replace(/\s+/g, ' ').trim();
        }
      } catch (e) {
        // Ignore snippet errors - header-only is fine
      }

      emailMessages.push({
        id: `${uid}-${body.email}`,
        uid: uid,
        accountEmail: body.email,
        from: parsedHeader.from || 'Unknown',
        to: parsedHeader.to || '',
        subject: parsedHeader.subject || '(No Subject)',
        date: parsedHeader.date || new Date().toISOString(),
        snippet: snippet,
        unread: isUnread,
      });
    }

    // Close connection before returning
    await connection.end();

    return NextResponse.json<FetchMailResponse>({
      meta: { count: emailMessages.length },
      messages: emailMessages,
    });
  } catch (error) {
    // Ensure connection is closed on error
    if (connection) {
      try {
        await connection.end();
      } catch (e) {
        // Ignore cleanup errors
      }
    }

    return NextResponse.json(
      { error: sanitizeError(error) },
      { status: 500 }
    );
  }
}

function getDefaultHost(email: string): string {
  const domain = email.split('@')[1]?.toLowerCase();
  if (domain?.includes('gmail')) {
    return 'imap.gmail.com';
  }
  if (domain?.includes('outlook') || domain?.includes('hotmail')) {
    return 'outlook.office365.com';
  }
  if (domain?.includes('yahoo')) {
    return 'imap.mail.yahoo.com';
  }
  // Default: assume domain-based IMAP
  return `imap.${domain || 'localhost'}`;
}

function parseHeader(header: any): Record<string, any> {
  if (!header) return {};
  
  // If header is already an object (common with imap-simple)
  if (typeof header === 'object' && !Array.isArray(header)) {
    const parsed: Record<string, any> = {};
    // Extract common fields
    parsed.from = header.from?.[0] || header.from || '';
    parsed.to = header.to?.[0] || header.to || '';
    parsed.subject = header.subject?.[0] || header.subject || '';
    parsed.date = header.date?.[0] || header.date || '';
    // Parse date if it's a Date object
    if (parsed.date instanceof Date) {
      parsed.date = parsed.date.toISOString();
    }
    return parsed;
  }
  
  // If header is a string, parse it
  if (typeof header === 'string') {
    const lines = header.split('\n');
    const parsed: Record<string, any> = {};
    for (const line of lines) {
      const colonIndex = line.indexOf(':');
      if (colonIndex > 0) {
        const key = line.substring(0, colonIndex).trim().toLowerCase();
        const value = line.substring(colonIndex + 1).trim();
        if (key === 'from') parsed.from = value;
        if (key === 'to') parsed.to = value;
        if (key === 'subject') parsed.subject = value;
        if (key === 'date') parsed.date = value;
      }
    }
    return parsed;
  }
  
  return {};
}

