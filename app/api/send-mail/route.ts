/**
 * POST /api/send-mail
 * Sends an email using SMTP via nodemailer
 * 
 * SECURITY: Auth credentials are ephemeral and never logged or persisted.
 */

import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { SendMailRequest, SendMailResponse } from '@/lib/types';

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
    // For SMTP errors, include response code if available
    if ('responseCode' in error && error.responseCode) {
      details += `SMTP response: ${error.responseCode}. `;
    }
    if ('response' in error && error.response) {
      details += `Response: ${String(error.response).substring(0, 100)}. `;
    }
  } else {
    message = String(error);
  }
  
  const sanitized = message.replace(/password|pass|auth|credential/gi, '[REDACTED]');
  return details ? `${sanitized} (${details.trim()})` : sanitized;
}

export async function POST(request: NextRequest) {
  try {
    const body: SendMailRequest = await request.json();

    // Validate input
    if (
      !body.smtp?.host ||
      !body.from ||
      !body.to ||
      body.to.length === 0 ||
      !body.subject ||
      (!body.html && !body.text) ||
      !body.auth?.user ||
      !body.auth?.pass
    ) {
      return NextResponse.json(
        {
          error:
            'Missing required fields: smtp.host, from, to[], subject, html/text, auth.user, auth.pass',
        },
        { status: 400 }
      );
    }

    // Create transporter
    const transporter = nodemailer.createTransport({
      host: body.smtp.host,
      port: body.smtp.port,
      secure: body.smtp.secure, // true for 465, false for other ports
      auth: {
        user: body.auth.user,
        pass: body.auth.pass,
      },
      // For POC; use proper TLS options in production
      tls: {
        rejectUnauthorized: false,
      },
    });

    // Prepare mail options
    const mailOptions: any = {
      from: body.from,
      to: body.to.join(', '),
      subject: body.subject,
      text: body.text,
      html: body.html,
    };

    // Add reply headers if provided
    if (body.headers) {
      if (body.headers['In-Reply-To']) {
        mailOptions.inReplyTo = body.headers['In-Reply-To'];
      }
      if (body.headers['References']) {
        mailOptions.references = body.headers['References'];
      }
    }

    // Send mail
    const info = await transporter.sendMail(mailOptions);

    // Close transporter
    transporter.close();

    return NextResponse.json<SendMailResponse>({
      success: true,
      messageId: info.messageId,
    });
  } catch (error) {
    return NextResponse.json<SendMailResponse>(
      {
        success: false,
        error: sanitizeError(error),
      },
      { status: 500 }
    );
  }
}

