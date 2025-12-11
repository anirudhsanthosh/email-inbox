/**
 * Client-side encryption utilities using Web Crypto API
 * Uses PBKDF2 for key derivation and AES-GCM for encryption
 * 
 * SECURITY NOTE: The passphrase is never sent to the server.
 * All encryption/decryption happens client-side.
 */

const PBKDF2_ITERATIONS = 100000; // Adjust for performance vs security tradeoff
const SALT_LENGTH = 16; // 128 bits
const IV_LENGTH = 12; // 96 bits for AES-GCM
const KEY_LENGTH = 256; // bits

/**
 * Derives a cryptographic key from a passphrase using PBKDF2
 */
async function deriveKey(
  passphrase: string,
  salt: Uint8Array
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveBits', 'deriveKey']
  );

  // Create a new Uint8Array with a proper ArrayBuffer to satisfy TypeScript
  const saltBuffer = new Uint8Array(salt.length);
  saltBuffer.set(salt);
  
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: KEY_LENGTH },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts data using AES-GCM
 * Returns base64-encoded string: salt + iv + encryptedData
 */
export async function encrypt(
  data: string,
  passphrase: string
): Promise<string> {
  const encoder = new TextEncoder();
  const dataBytes = encoder.encode(data);

  // Generate random salt and IV
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));

  // Derive key from passphrase
  const key = await deriveKey(passphrase, salt);

  // Encrypt data
  const encryptedData = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv },
    key,
    dataBytes
  );

  // Combine salt + iv + encryptedData
  const combined = new Uint8Array(
    salt.length + iv.length + encryptedData.byteLength
  );
  combined.set(salt, 0);
  combined.set(new Uint8Array(iv), salt.length);
  combined.set(new Uint8Array(encryptedData), salt.length + iv.length);

  // Convert to base64 for storage
  return btoa(String.fromCharCode(...combined));
}

/**
 * Decrypts data encrypted with encrypt()
 * Expects base64-encoded string: salt + iv + encryptedData
 */
export async function decrypt(
  encryptedBase64: string,
  passphrase: string
): Promise<string> {
  // Decode from base64
  const combined = Uint8Array.from(
    atob(encryptedBase64),
    (c) => c.charCodeAt(0)
  );

  // Extract salt, IV, and encrypted data
  const salt = combined.slice(0, SALT_LENGTH);
  const iv = combined.slice(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const encryptedData = combined.slice(SALT_LENGTH + IV_LENGTH);

  // Derive key from passphrase
  const key = await deriveKey(passphrase, salt);

  // Decrypt data
  const decryptedData = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv },
    key,
    encryptedData
  );

  // Convert to string
  const decoder = new TextDecoder();
  return decoder.decode(decryptedData);
}

