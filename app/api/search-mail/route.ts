/**
 * POST /api/search-mail
 * Searches emails server-side using IMAP SEARCH or client-side filtering
 * 
 * SECURITY: Credentials are ephemeral and never logged or persisted.
 */

import { NextRequest, NextResponse } from 'next/server';
import imaps from 'imap-simple';
import { SearchMailRequest, SearchMailResponse, EmailMessage } from '@/lib/types';

function sanitizeError(error: unknown): string {
  if (!error) return 'Unknown error';
  
  let message = '';
  let details = '';
  
  if (error instanceof Error) {
    message = error.message;
    if ('code' in error && error.code) {
      details = `Error code: ${error.code}. `;
    }
    if (error.name && error.name !== 'Error') {
      details += `Type: ${error.name}. `;
    }
  } else {
    message = String(error);
  }
  
  const sanitized = message.replace(/password|pass|auth|credential/gi, '[REDACTED]');
  return details ? `${sanitized} (${details.trim()})` : sanitized;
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
  return `imap.${domain || 'localhost'}`;
}

function parseHeader(header: any): Record<string, any> {
  if (!header) return {};
  
  // If header is already an object (common with imap-simple)
  if (typeof header === 'object' && !Array.isArray(header)) {
    const parsed: Record<string, any> = {};
    parsed.from = header.from?.[0] || header.from || '';
    parsed.to = header.to?.[0] || header.to || '';
    parsed.subject = header.subject?.[0] || header.subject || '';
    parsed.date = header.date?.[0] || header.date || '';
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

export async function POST(request: NextRequest) {
  let connection: imaps.ImapSimple | null = null;

  try {
    const body: SearchMailRequest = await request.json();

    if (!body.email || !body.creds?.user || !body.creds?.pass || !body.query) {
      return NextResponse.json(
        { error: 'Missing required fields: email, creds.user, creds.pass, query' },
        { status: 400 }
      );
    }

    const host = body.host || getDefaultHost(body.email);
    const port = body.port || (host.includes('gmail') ? 993 : 143);
    const secure = port === 993;

    const config = {
      imap: {
        user: body.creds.user,
        password: body.creds.pass,
        host: host,
        port: port,
        tls: secure,
        tlsOptions: { rejectUnauthorized: false },
        authTimeout: 10000,
      },
    };

    connection = await imaps.connect(config);
    
    // Open specified mailbox or default to INBOX
    const mailbox = body.mailbox || 'INBOX';
    await connection.openBox(mailbox);

    // Try IMAP SEARCH first (subject/from search)
    // For body search, we'll fetch and filter client-side
    const queryLower = body.query.toLowerCase();
    let searchCriteria: any[] = ['ALL'];

    // Simple IMAP search - search in subject and from
    // Note: IMAP SEARCH doesn't support full-text body search well, so we fetch and filter
    const limit = body.options?.limit || 100;

    // Fetch recent messages to search through
    const allResults = await connection.search(['ALL'], {
      bodies: 'HEADER',
      struct: true,
    });

    const limitedResults = allResults.slice(0, limit * 2); // Fetch more to filter

    if (limitedResults.length === 0) {
      await connection.end();
      return NextResponse.json<SearchMailResponse>({
        meta: { count: 0 },
        messages: [],
      });
    }

    // Use search results directly (they already contain headers)
    const messages = limitedResults;

    // Filter messages by query (subject, from, or body snippet)
    const emailMessages: EmailMessage[] = [];

    for (let i = 0; i < messages.length; i++) {
      const messageData = messages[i];

      if (!messageData) continue;

      // Extract UID and flags from message attributes
      const attributes = (messageData as any).attributes;
      const uid = attributes?.uid;
      if (!uid) continue;

      const flags = attributes?.flags || [];
      const isUnread = !flags.some((flag: string) => 
        flag === '\\Seen' || flag === 'SEEN' || flag === 'Seen'
      );

      const header = (messageData as any).parts?.find((part: any) => part.which === 'HEADER')?.body ||
                     (messageData as any).body ||
                     messageData;
      const parsedHeader = parseHeader(header);

      const subject = (parsedHeader.subject || '').toLowerCase();
      const from = (parsedHeader.from || '').toLowerCase();

      // Check if query matches subject or from
      if (!subject.includes(queryLower) && !from.includes(queryLower)) {
        // Try to fetch body snippet for body search using getPartData
        try {
          const textPart = await connection.getPartData(messageData, { which: 'TEXT' });
          if (textPart) {
            const bodyText = (typeof textPart === 'string' ? textPart : textPart.toString()).toLowerCase();
            if (!bodyText.includes(queryLower)) {
              continue; // Doesn't match
            }
          } else {
            continue; // No body to search
          }
        } catch (e) {
          continue; // Skip if can't fetch body
        }
      }

      // Get snippet
      let snippet = '';
      try {
        const textPart = await connection.getPartData(messageData, { which: 'TEXT' });
        if (textPart) {
          snippet = (typeof textPart === 'string' ? textPart : textPart.toString())
            .substring(0, 200)
            .replace(/\s+/g, ' ')
            .trim();
        }
      } catch (e) {
        // Ignore snippet errors
      }

      emailMessages.push({
        id: `${uid}-${body.email}`,
        uid: uid,
        accountEmail: body.email,
        from: parsedHeader.from || 'Unknown',
        to: parsedHeader.to || '',
        subject: parsedHeader.subject || '(No Subject)',
        date: parsedHeader.date || new Date().toISOString(),
        snippet: snippet.trim(),
        unread: isUnread,
      });

      // Limit results
      if (emailMessages.length >= limit) {
        break;
      }
    }

    await connection.end();

    return NextResponse.json<SearchMailResponse>({
      meta: { count: emailMessages.length },
      messages: emailMessages,
    });
  } catch (error) {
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

