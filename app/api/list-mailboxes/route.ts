/**
 * POST /api/list-mailboxes
 * Lists all mailboxes/folders for an IMAP account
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

    if (!body.email || !body.creds?.user || !body.creds?.pass) {
      return NextResponse.json(
        { error: 'Missing required fields: email, creds.user, creds.pass' },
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

    // Get list of mailboxes
    const boxes = await connection.getBoxes();

    // Flatten the mailbox tree into a simple array
    const mailboxes: Array<{ name: string; delimiter: string; attributes: string[] }> = [];
    
    function traverseBoxes(boxes: any, prefix: string = '') {
      for (const [name, box] of Object.entries(boxes)) {
        const boxData = box as { delimiter?: string; attributes?: string[]; children?: any };
        const fullName = prefix ? `${prefix}${boxData.delimiter || '/'}${name}` : name;
        mailboxes.push({
          name: fullName,
          delimiter: boxData.delimiter || '/',
          attributes: boxData.attributes || [],
        });
        
        if (boxData.children) {
          traverseBoxes(boxData.children, fullName);
        }
      }
    }
    
    traverseBoxes(boxes);

    // Close connection before returning
    await connection.end();

    return NextResponse.json({
      mailboxes: mailboxes.map(box => ({
        name: box.name,
        delimiter: box.delimiter,
        attributes: box.attributes,
      })),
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

