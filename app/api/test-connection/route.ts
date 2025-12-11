/**
 * POST /api/test-connection
 * Tests IMAP/SMTP credentials without saving anything
 * 
 * SECURITY: Credentials are ephemeral and never logged or persisted.
 */

import { NextRequest, NextResponse } from 'next/server';
import imaps from 'imap-simple';
import nodemailer from 'nodemailer';

function sanitizeError(error: unknown): string {
  if (!error) return 'Unknown error';
  
  let message = '';
  let details = '';
  
  if (error instanceof Error) {
    message = error.message;
    // Include error code if available
    if ('code' in error) {
      details = `Code: ${error.code}. `;
    }
    // Include stack trace for debugging (but sanitize it)
    if (error.stack) {
      const stackLines = error.stack.split('\n').slice(0, 3); // First 3 lines
      details += stackLines.join(' ').replace(/password|pass|auth|credential/gi, '[REDACTED]');
    }
  } else {
    message = String(error);
  }
  
  // Sanitize credentials but keep error details
  const sanitized = message.replace(/password|pass|auth|credential/gi, '[REDACTED]');
  
  return details ? `${sanitized} (${details})` : sanitized;
}

function getDefaultIMAPHost(email: string): string {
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

function getDefaultSMTPHost(email: string): string {
  const domain = email.split('@')[1]?.toLowerCase();
  if (domain?.includes('gmail')) {
    return 'smtp.gmail.com';
  }
  if (domain?.includes('outlook') || domain?.includes('hotmail')) {
    return 'smtp-mail.outlook.com';
  }
  if (domain?.includes('yahoo')) {
    return 'smtp.mail.yahoo.com';
  }
  return `smtp.${domain || 'localhost'}`;
}

export async function POST(request: NextRequest) {
  let imapConnection: imaps.ImapSimple | null = null;
  let smtpTransporter: nodemailer.Transporter | null = null;

  try {
    const body = await request.json();

    // Validate input
    if (!body.email || !body.creds?.user || !body.creds?.pass) {
      return NextResponse.json(
        { error: 'Missing required fields: email, creds.user, creds.pass' },
        { status: 400 }
      );
    }

    const results: {
      imap?: { success: boolean; error?: string; host?: string; port?: number };
      smtp?: { success: boolean; error?: string; host?: string; port?: number; secure?: boolean };
    } = {};

    // Test IMAP connection
    try {
      const imapHost = body.host || getDefaultIMAPHost(body.email);
      const imapPort = body.port || (imapHost.includes('gmail') ? 993 : 143);
      const imapSecure = imapPort === 993;

      const config = {
        imap: {
          user: body.creds.user,
          password: body.creds.pass,
          host: imapHost,
          port: imapPort,
          tls: imapSecure,
          tlsOptions: { rejectUnauthorized: false },
          authTimeout: 10000,
        },
      };

      imapConnection = await imaps.connect(config);
      await imapConnection.openBox('INBOX');
      await imapConnection.end();

      results.imap = {
        success: true,
        host: imapHost,
        port: imapPort,
      };
    } catch (error) {
      if (imapConnection) {
        try {
          await imapConnection.end();
        } catch (e) {
          // Ignore cleanup errors
        }
      }
      results.imap = {
        success: false,
        error: sanitizeError(error),
      };
    }

    // Test SMTP connection if SMTP settings provided
    if (body.testSmtp !== false) {
      try {
        const smtpHost = body.smtpHost || getDefaultSMTPHost(body.email);
        const smtpPort = body.smtpPort
          ? parseInt(body.smtpPort)
          : smtpHost.includes('gmail')
          ? 465
          : 587;
        const smtpSecure = body.smtpSecure !== undefined ? body.smtpSecure : smtpPort === 465;

        smtpTransporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpSecure,
          auth: {
            user: body.creds.user,
            pass: body.creds.pass,
          },
          tls: {
            rejectUnauthorized: false,
          },
        });

        // Verify SMTP connection
        await smtpTransporter.verify();
        smtpTransporter.close();

        results.smtp = {
          success: true,
          host: smtpHost,
          port: smtpPort,
          secure: smtpSecure,
        };
      } catch (error) {
        if (smtpTransporter) {
          try {
            smtpTransporter.close();
          } catch (e) {
            // Ignore cleanup errors
          }
        }
        results.smtp = {
          success: false,
          error: sanitizeError(error),
        };
      }
    }

    // Determine overall success
    const imapSuccess = results.imap?.success ?? false;
    const smtpSuccess = results.smtp?.success ?? true; // If SMTP not tested, consider it successful

    if (imapSuccess && smtpSuccess) {
      return NextResponse.json({
        success: true,
        message: 'All connections successful! Credentials are valid.',
        results,
      });
    } else {
      const errors: string[] = [];
      if (!imapSuccess) {
        errors.push(`IMAP: ${results.imap?.error || 'Failed'}`);
      }
      if (results.smtp && !smtpSuccess) {
        errors.push(`SMTP: ${results.smtp?.error || 'Failed'}`);
      }
      return NextResponse.json(
        {
          success: false,
          error: errors.join('; '),
          results,
        },
        { status: 500 }
      );
    }
  } catch (error) {
    // Ensure connections are closed on error
    if (imapConnection) {
      try {
        await imapConnection.end();
      } catch (e) {
        // Ignore cleanup errors
      }
    }
    if (smtpTransporter) {
      try {
        smtpTransporter.close();
      } catch (e) {
        // Ignore cleanup errors
      }
    }

    return NextResponse.json(
      {
        success: false,
        error: sanitizeError(error),
      },
      { status: 500 }
    );
  }
}

