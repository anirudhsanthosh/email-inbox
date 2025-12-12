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

    // Convert UID to number if it's a string
    const uidNum = typeof body.uid === 'string' ? parseInt(body.uid, 10) : body.uid;
    
    if (isNaN(uidNum)) {
      await imapConnection.end();
      return NextResponse.json(
        { error: `Invalid UID: ${body.uid}` },
        { status: 400 }
      );
    }

    // Mark message as read by adding the \Seen flag
    // Access the underlying node-imap client and use UID STORE command directly
    await new Promise<void>((resolve, reject) => {
      // Access the underlying node-imap client
      // imap-simple wraps node-imap, access it via the 'imap' property
      const connectionAny = imapConnection as any;
      
      // Try different possible property names to access the underlying client
      const rawImap = connectionAny.imap || connectionAny._imap || connectionAny.client;
      
      if (!rawImap) {
        reject(new Error('Unable to access underlying IMAP client'));
        return;
      }
      
      // Try to use uid method directly - this is the standard way in node-imap
      // The uid method signature is: uid(command, uid, flags, callback)
      if (typeof rawImap.uid === 'function') {
        rawImap.uid('STORE', uidNum, '+FLAGS', ['\\Seen'], (err: Error | null) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      } else {
        // If uid is not available, try searching for the message first to get seqno
        // Then use addFlags
        imapConnection.search(['ALL'], {
          bodies: '',
          struct: true,
        }).then((messages) => {
          // Find message with matching UID and get its index
          let messageIndex = -1;
          for (let i = 0; i < messages.length; i++) {
            const msg = messages[i];
            const attrs = (msg as any).attributes || {};
            if (attrs.uid === uidNum) {
              messageIndex = i;
              break;
            }
          }
          
          if (messageIndex === -1) {
            reject(new Error(`Message with UID ${uidNum} not found`));
            return;
          }
          
          // Sequence numbers in IMAP are 1-based, so index 0 = seqno 1, index 1 = seqno 2, etc.
          const seqno = messageIndex + 1;
          
          // Use addFlags with sequence number
          if (typeof rawImap.addFlags === 'function') {
            rawImap.addFlags(seqno, ['\\Seen'], (err: Error | null) => {
              if (err) {
                reject(err);
                return;
              }
              resolve();
            });
          } else {
            reject(new Error('IMAP client does not support uid or addFlags command'));
          }
        }).catch((err) => {
          reject(err);
        });
      }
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
