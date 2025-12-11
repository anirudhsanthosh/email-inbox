# Email Inbox - Multi-Account Viewer & Sender

A personal (non-production) Next.js application that acts as a multi-account email viewer and sender with client-side encryption for credentials.

## Features

- **Multi-Account Support**: Add, edit, and remove multiple email accounts
- **Client-Side Encryption**: Credentials are encrypted using Web Crypto API (PBKDF2 + AES-GCM) before storage
- **Unified Inbox**: View messages from all accounts in one place, sorted by date
- **Account-Specific Views**: View messages for individual accounts with filtering options
- **Search**: Search emails by subject, from, or body content across single or all accounts
- **Send Emails**: Send emails via SMTP using configured accounts
- **Secure**: Passphrase never sent to server; all encryption/decryption happens client-side

## Tech Stack

- **Frontend**: Next.js 16 (App Router) + TypeScript + React 19
- **Storage**: IndexedDB (via `idb` library) for encrypted credentials
- **Encryption**: Web Crypto API (PBKDF2 key derivation, AES-GCM encryption)
- **Backend**: Next.js API Routes
- **IMAP**: `imap-simple` for fetching emails
- **SMTP**: `nodemailer` for sending emails
- **Email Parsing**: `mailparser` for parsing email messages

## Security Architecture

### Client-Side Encryption

- Credentials are encrypted using a user-provided passphrase before storage
- Encryption uses PBKDF2 (100,000 iterations) for key derivation and AES-GCM for encryption
- The passphrase is **never** sent to the server
- Encrypted credentials are stored in IndexedDB (browser-only storage)

### Backend Security

- Credentials are treated as ephemeral - never logged or persisted
- Each API request opens a fresh IMAP/SMTP connection and closes it before returning
- Error messages are sanitized to prevent credential leaks
- Simple rate limiting per client IP (30 requests per minute for POC)

### Production Considerations

⚠️ **This is a POC for personal use. For production:**

1. Use OAuth2 instead of passwords (especially for Gmail)
2. Move to a secure credential vault (e.g., HashiCorp Vault, AWS Secrets Manager)
3. Implement proper TLS certificate validation
4. Add more robust rate limiting and authentication
5. Use environment variables for SMTP defaults
6. Add audit logging (without credentials)
7. Implement proper session management

## Setup Instructions

### Prerequisites

- Node.js 18+ and npm/pnpm/yarn
- An email account with IMAP/SMTP access enabled
- For Gmail: An App Password (see below)

### Installation

1. **Install dependencies:**

```bash
pnpm install
# or
npm install
```

2. **Run the development server:**

```bash
pnpm dev
# or
npm run dev
```

3. **Open your browser:**

Navigate to [http://localhost:3000](http://localhost:3000)

### Gmail Setup (App Password)

Gmail requires an App Password for IMAP/SMTP access:

1. Go to your Google Account settings
2. Navigate to Security → 2-Step Verification (must be enabled)
3. Scroll down to "App passwords"
4. Generate a new app password for "Mail"
5. Use this app password (not your regular password) when adding your Gmail account

### Adding Email Accounts

1. Set an encryption passphrase (stored in browser session only)
2. Click "Add Account" on the dashboard
3. Enter:
   - Email address
   - Password (or App Password for Gmail)
   - Protocol (IMAP recommended)
   - Host/Port (optional - auto-detected for common providers)

The credentials will be encrypted and stored in IndexedDB.

## Project Structure

```
email-inbox/
├── app/
│   ├── api/
│   │   ├── fetch-mail/route.ts      # Fetch email headers/snippets
│   │   ├── fetch-message/route.ts   # Fetch full message + raw source
│   │   ├── search-mail/route.ts     # Search emails
│   │   └── send-mail/route.ts       # Send email via SMTP
│   ├── layout.tsx                    # Root layout with AppProvider
│   └── page.tsx                      # Main dashboard page
├── components/
│   ├── AddAccountForm.tsx           # Form to add/edit accounts
│   ├── AccountList.tsx               # List of configured accounts
│   ├── AccountView.tsx               # View messages for one account
│   ├── MessageList.tsx               # List of email messages
│   ├── MessageView.tsx               # Full message view with source
│   ├── SendMailForm.tsx              # Form to send emails
│   └── UnifiedInbox.tsx             # Aggregated inbox view
├── lib/
│   ├── context.tsx                   # React context for app state
│   ├── crypto.ts                     # Encryption utilities (PBKDF2, AES-GCM)
│   ├── storage.ts                    # IndexedDB storage wrapper
│   └── types.ts                      # TypeScript type definitions
└── package.json
```

## API Routes

### POST `/api/fetch-mail`

Fetches email headers and snippets from an IMAP server.

**Request:**
```json
{
  "provider": "imap",
  "email": "user@example.com",
  "host": "imap.gmail.com",
  "port": 993,
  "creds": {
    "user": "user@example.com",
    "pass": "password"
  },
  "options": {
    "limit": 50,
    "since": "2024-01-01",
    "unread": false
  }
}
```

**Response:**
```json
{
  "meta": { "count": 10 },
  "messages": [
    {
      "id": "123-user@example.com",
      "uid": 123,
      "accountEmail": "user@example.com",
      "from": "sender@example.com",
      "to": "user@example.com",
      "subject": "Test Email",
      "date": "2024-01-15T10:00:00Z",
      "snippet": "Preview text...",
      "unread": true
    }
  ]
}
```

### POST `/api/fetch-message`

Fetches a full email message including body and raw RFC822 source.

**Request:**
```json
{
  "email": "user@example.com",
  "host": "imap.gmail.com",
  "creds": { "user": "...", "pass": "..." },
  "uid": 123
}
```

**Response:**
```json
{
  "body": {
    "text": "Plain text body",
    "html": "<html>...</html>"
  },
  "raw": "RFC822 raw source...",
  "headers": { "from": "...", "to": "..." }
}
```

### POST `/api/search-mail`

Searches emails by subject, from, or body content.

**Request:**
```json
{
  "email": "user@example.com",
  "creds": { "user": "...", "pass": "..." },
  "query": "search term",
  "options": { "limit": 50 }
}
```

### POST `/api/send-mail`

Sends an email via SMTP.

**Request:**
```json
{
  "smtp": {
    "host": "smtp.gmail.com",
    "port": 465,
    "secure": true
  },
  "from": "user@example.com",
  "to": ["recipient@example.com"],
  "subject": "Test Email",
  "text": "Plain text body",
  "html": "<html>...</html>",
  "auth": {
    "user": "user@example.com",
    "pass": "password"
  }
}
```

## Manual Test Plan

### Test 1: Add Two IMAP Accounts

1. ✅ Set a passphrase
2. ✅ Add first Gmail account with App Password
3. ✅ Add second email account (Gmail or other provider)
4. ✅ Verify accounts appear in the dashboard
5. ✅ Verify credentials are encrypted (check IndexedDB in DevTools)

**Expected:** Both accounts appear in the dashboard list.

### Test 2: List Messages for an Account

1. ✅ Click on an account from the dashboard
2. ✅ Verify latest 50 messages are displayed
3. ✅ Verify each message shows: from, subject, date, snippet
4. ✅ Verify unread messages are marked

**Expected:** Message list displays with headers and previews.

### Test 3: View Full Message

1. ✅ Click on a message from the list
2. ✅ Verify full message body is displayed (HTML or text)
3. ✅ Click "View Source" button
4. ✅ Verify raw RFC822 source is displayed

**Expected:** Full message view opens with formatted body and raw source option.

### Test 4: Unified Inbox

1. ✅ Navigate to "Unified Inbox"
2. ✅ Verify messages from all accounts are displayed
3. ✅ Verify messages are sorted by date (newest first)
4. ✅ Click "Refresh All" button
5. ✅ Verify messages are re-fetched

**Expected:** Aggregated view shows messages from all accounts, sorted by date.

### Test 5: Search Functionality

1. ✅ In Unified Inbox, enter a search query
2. ✅ Click "Search" or press Enter
3. ✅ Verify results match the query (subject/from/body)
4. ✅ Test search in a single account view
5. ✅ Verify "Clear" button resets to all messages

**Expected:** Search returns matching messages across accounts.

### Test 6: Send Email

1. ✅ Navigate to "Send Mail"
2. ✅ Select a "From" account
3. ✅ Enter recipient, subject, and body
4. ✅ Click "Send Email"
5. ✅ Verify success message appears
6. ✅ Verify email is received by recipient

**Expected:** Email is sent successfully via SMTP.

### Test 7: Refresh Functionality

1. ✅ In account view, click "Refresh"
2. ✅ Verify loading state appears
3. ✅ Verify new messages are fetched
4. ✅ Verify IMAP connection is opened and closed (check server logs if available)

**Expected:** Messages are refreshed, connection is properly closed.

### Test 8: Delete Account

1. ✅ Click "Delete" on an account
2. ✅ Confirm deletion
3. ✅ Verify account is removed from list
4. ✅ Verify encrypted credentials are removed from IndexedDB

**Expected:** Account is deleted and credentials removed.

### Test 9: Passphrase Management

1. ✅ Clear passphrase
2. ✅ Verify accounts are not accessible
3. ✅ Re-enter passphrase
4. ✅ Verify accounts are accessible again

**Expected:** Passphrase controls access to encrypted credentials.

## Troubleshooting

### "Connection timeout" errors

- Verify IMAP/SMTP ports are correct (993 for Gmail IMAP, 465/587 for SMTP)
- Check firewall settings
- For Gmail, ensure "Less secure app access" is enabled OR use App Password

### "Authentication failed" errors

- For Gmail: Use App Password, not regular password
- Verify credentials are correct
- Check if 2FA is enabled (requires App Password)

### Messages not loading

- Check browser console for errors
- Verify IMAP server is accessible
- Check rate limiting (30 requests/minute per IP)

### Encryption/Decryption errors

- Ensure passphrase is correct
- Clear IndexedDB and re-add accounts if corrupted
- Check browser console for Web Crypto API errors

## Development Notes

### Why Client-Side Encryption?

- Credentials never leave the browser in plaintext
- Server never sees the passphrase
- Even if server is compromised, credentials remain encrypted
- User has full control over their encryption key

### IMAP Connection Management

- Each API request opens a fresh connection
- Connection is always closed in `finally` block
- No connection pooling or reuse (by design for stateless API)
- This ensures no credentials persist on the server

### IndexedDB vs localStorage

- IndexedDB is used for larger encrypted blobs
- More storage capacity than localStorage
- Better for structured data
- Async API (handled by `idb` library)

## License

This is a personal POC project. Use at your own risk.

## Future Enhancements (Not in POC)

- OAuth2 integration for Gmail/Outlook
- Email attachments support
- Email threading/conversation view
- Offline support with service workers
- Email drafts and templates
- Advanced filtering and rules
- Email forwarding and replies
- Multi-language support
