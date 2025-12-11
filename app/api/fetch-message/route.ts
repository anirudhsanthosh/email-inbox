/**
 * POST /api/fetch-message
 * Fetches a full email message including body and raw RFC822 source
 * 
 * SECURITY: Credentials are ephemeral and never logged or persisted.
 */

import { NextRequest, NextResponse } from 'next/server';
import imaps from 'imap-simple';
import { simpleParser } from 'mailparser';
import { FetchMessageRequest, FetchMessageResponse } from '@/lib/types';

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

/**
 * Convert mailparser Headers object to a plain Record
 */
function convertHeadersToRecord(headers: any): Record<string, string | string[]> {
  const result: Record<string, string | string[]> = {};
  
  if (!headers) return result;
  
  // Headers from mailparser can be a Map or an object
  if (headers instanceof Map) {
    for (const [key, value] of headers.entries()) {
      if (Array.isArray(value)) {
        result[key.toLowerCase()] = value.map(v => String(v));
      } else {
        result[key.toLowerCase()] = String(value);
      }
    }
  } else if (typeof headers === 'object') {
    // If it's already an object, iterate over its properties
    for (const key in headers) {
      if (headers.hasOwnProperty(key)) {
        const value = headers[key];
        if (Array.isArray(value)) {
          result[key.toLowerCase()] = value.map(v => String(v));
        } else {
          result[key.toLowerCase()] = String(value);
        }
      }
    }
  }
  
  return result;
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

function parseHeaderString(headerStr: string): Record<string, string | string[]> {
  const headers: Record<string, string | string[]> = {};
  const lines = headerStr.split('\r\n');
  let currentKey = '';
  let currentValue = '';
  
  for (const line of lines) {
    if (line.trim() === '') continue;
    
    if (line.match(/^[A-Za-z-]+:/)) {
      // New header line
      if (currentKey) {
        headers[currentKey] = currentValue.trim();
      }
      const colonIndex = line.indexOf(':');
      currentKey = line.substring(0, colonIndex).trim().toLowerCase();
      currentValue = line.substring(colonIndex + 1).trim();
    } else {
      // Continuation line
      currentValue += ' ' + line.trim();
    }
  }
  
  if (currentKey) {
    headers[currentKey] = currentValue.trim();
  }
  
  return headers;
}

export async function POST(request: NextRequest) {
  let connection: imaps.ImapSimple | null = null;

  try {
    const body: FetchMessageRequest = await request.json();
    console.log('[fetch-message] Request received:', { email: body.email, uid: body.uid });

    if (!body.email || !body.creds?.user || !body.creds?.pass || !body.uid) {
      console.error('[fetch-message] Missing required fields');
      return NextResponse.json(
        { error: 'Missing required fields: email, creds.user, creds.pass, uid' },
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

    console.log('[fetch-message] Connecting to IMAP...');
    connection = await imaps.connect(config);
    
    // Open specified mailbox or default to INBOX
    const mailbox = body.mailbox || 'INBOX';
    console.log(`[fetch-message] Connected, opening ${mailbox}...`);
    await connection.openBox(mailbox);

    // Search for the specific UID and fetch full message
    // Convert UID to number if it's a string
    const uidNum = typeof body.uid === 'string' ? parseInt(body.uid) : body.uid;
    console.log('[fetch-message] Searching for UID:', uidNum, '(type:', typeof uidNum, ')');
    
    // Search all messages and filter by UID, then fetch full message
    let messages: any[] = [];
    try {
      // Search all messages first
      messages = await connection.search(['ALL'], {
        bodies: '',
        struct: true,
      });
      console.log('[fetch-message] Found', messages?.length || 0, 'total messages');
      
      // Filter by UID
      messages = messages.filter((msg: any) => msg.attributes?.uid === uidNum);
      console.log('[fetch-message] Filtered to', messages?.length || 0, 'messages with UID', uidNum);
    } catch (searchError) {
      console.error('[fetch-message] Search failed:', searchError);
      throw searchError;
    }

    if (!messages || messages.length === 0) {
      console.error('[fetch-message] Message not found for UID:', body.uid);
      await connection.end();
      return NextResponse.json(
        { error: 'Message not found' },
        { status: 404 }
      );
    }

    const messageData = messages[0];
    console.log('[fetch-message] Message data structure:', {
      hasAttributes: !!(messageData as any).attributes,
      hasParts: !!(messageData as any).parts,
      uid: (messageData as any).attributes?.uid,
      partsCount: (messageData as any).parts?.length || 0,
    });
    
    // Get headers and body from the message
    // When bodies: '' is used, the entire message should be in message.parts[0].body
    let headers: any = {};
    let textBody = '';
    let rawSource = '';
    
    // Check if we have the full message body
    const fullMessagePart = (messageData as any).parts?.find((p: any) => p.which === '');
    if (fullMessagePart?.body) {
      console.log('[fetch-message] Found full message in parts[0]');
      rawSource = typeof fullMessagePart.body === 'string' 
        ? fullMessagePart.body 
        : fullMessagePart.body.toString();
    } else {
      // Try to get from parts structure
      console.log('[fetch-message] Trying to extract from parts structure');
      
      // Get header part
      const headerPart = (messageData as any).parts?.find((p: any) => p.which === 'HEADER');
      if (headerPart?.body) {
        headers = headerPart.body;
        console.log('[fetch-message] Got header from parts');
      }
      
      // Get text body part
      const textPart = (messageData as any).parts?.find((p: any) => p.which === 'TEXT');
      if (textPart?.body) {
        textBody = typeof textPart.body === 'string' 
          ? textPart.body 
          : textPart.body.toString();
        console.log('[fetch-message] Got text from parts');
      }
      
      // If we don't have raw source, reconstruct it
      if (!rawSource && headers && textBody) {
        // Reconstruct RFC822 message
        if (headers && typeof headers === 'object') {
          Object.entries(headers).forEach(([key, value]: [string, any]) => {
            const values = Array.isArray(value) ? value : [value];
            values.forEach((v) => {
              rawSource += `${key}: ${v}\r\n`;
            });
          });
        }
        rawSource += '\r\n'; // Blank line between headers and body
        rawSource += textBody;
      }
    }
    
    // If we still don't have raw source, try using getPartData with the message structure
    if (!rawSource || rawSource.length < 10) {
      console.log('[fetch-message] Raw source too short, trying getPartData with full message');
      try {
        // Fetch the entire message body
        const fullBody = await connection.getPartData(messageData, { which: '' });
        if (fullBody) {
          rawSource = typeof fullBody === 'string' ? fullBody : fullBody.toString();
          console.log('[fetch-message] Got full message via getPartData, length:', rawSource.length);
        }
      } catch (e) {
        console.error('[fetch-message] getPartData failed:', e);
      }
    }
    
    console.log('[fetch-message] Final raw source length:', rawSource.length);
    
    // Parse with mailparser
    if (!rawSource || rawSource.length < 10) {
      console.error('[fetch-message] Raw source is empty or too short:', rawSource.length);
      await connection.end();
      return NextResponse.json(
        { error: 'Failed to fetch message content' },
        { status: 500 }
      );
    }
    
    console.log('[fetch-message] Parsing message with mailparser, raw source length:', rawSource.length);
    const parsed = await simpleParser(Buffer.from(rawSource));
    console.log('[fetch-message] Parsed successfully');

    // Close connection before returning
    await connection.end();
    console.log('[fetch-message] Connection closed, returning response');

    return NextResponse.json<FetchMessageResponse>({
      body: {
        text: parsed.text || undefined,
        html: parsed.html || undefined,
      },
      raw: rawSource.toString(),
      headers: convertHeadersToRecord(parsed.headers),
    });
  } catch (error) {
    console.error('[fetch-message] Error occurred:', error);
    console.error('[fetch-message] Error stack:', error instanceof Error ? error.stack : 'No stack');
    console.error('[fetch-message] Error details:', {
      name: error instanceof Error ? error.name : 'Unknown',
      message: error instanceof Error ? error.message : String(error),
      code: (error as any)?.code,
    });

    if (connection) {
      try {
        await connection.end();
      } catch (e) {
        console.error('[fetch-message] Error closing connection:', e);
      }
    }

    return NextResponse.json(
      { error: sanitizeError(error) },
      { status: 500 }
    );
  }
}

