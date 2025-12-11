/**
 * POST /api/mark-read
 * Marks an email message as read on the IMAP server
 * 
 * SECURITY: Credentials are ephemeral and never logged or persisted.
 */

import { NextRequest, NextResponse } from 'next/server';
import imaps from 'imap-simple';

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

export async function POST(request: NextRequest) {
  let connection: imaps.ImapSimple | null = null;

  try {
    const body = await request.json();

    if (!body.email || !body.creds?.user || !body.creds?.pass || !body.uid) {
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

    connection = await imaps.connect(config);
    
    if (!connection) {
      return NextResponse.json(
        { error: 'Failed to establish IMAP connection' },
        { status: 500 }
      );
    }
    
    // Store connection in const for type narrowing
    const imapConnection = connection;
    
    // Open specified mailbox or default to INBOX
    const mailbox = body.mailbox || 'INBOX';
    await imapConnection.openBox(mailbox);

    // Mark message as read by adding the \Seen flag
    // Use UID STORE command to add flags by UID (not sequence number)
    await new Promise<void>((resolve, reject) => {
      // Use uid command to operate on UIDs instead of sequence numbers
      // Type assertion needed because node-imap types don't fully expose uid method
      const imap = imapConnection.imap as any;
      imap.uid('STORE', body.uid, '+FLAGS', ['\\Seen'], (err: Error | null) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });

    // Close connection before returning
    await imapConnection.end();

    return NextResponse.json({
      success: true,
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
