import { box, randomBytes } from 'tweetnacl';
import { encodeBase64, decodeBase64, encodeUTF8, decodeUTF8 } from 'tweetnacl-util';

/**
 * NaCl box encryption between this client and the realtime server.
 *
 * Keys live in module memory only, never in localStorage or sessionStorage
 * (VGT-112). The server's key arrives in the `session` event of each connection.
 */

let clientKeyPair: ReturnType<typeof box.keyPair> | null = null;
let serverPublicKey: Uint8Array | null = null;

/** Creates the client key pair and returns the public key (base64). */
export const generateKeyPair = (): string => {
  clientKeyPair = box.keyPair();
  return encodeBase64(clientKeyPair.publicKey);
};

/** Returns false when the value is not a NaCl box public key. */
export const setServerPublicKey = (publicKeyBase64: unknown): boolean => {
  serverPublicKey = null;
  if (typeof publicKeyBase64 !== 'string') return false;
  try {
    const key = decodeBase64(publicKeyBase64);
    if (key.length !== box.publicKeyLength) return false;
    serverPublicKey = key;
    return true;
  } catch {
    return false;
  }
};

export const clearServerPublicKey = () => {
  serverPublicKey = null;
};

export const clearKeys = () => {
  clientKeyPair = null;
  serverPublicKey = null;
};

export const isEncryptionReady = () => clientKeyPair !== null && serverPublicKey !== null;

export const encryptForServer = (message: string) => {
  if (!clientKeyPair || !serverPublicKey) return null;

  const messageUint8 = decodeUTF8(message);
  const nonce = randomBytes(box.nonceLength);
  const encrypted = box(messageUint8, nonce, serverPublicKey, clientKeyPair.secretKey);

  const fullMessage = new Uint8Array(nonce.length + encrypted.length);
  fullMessage.set(nonce);
  fullMessage.set(encrypted, nonce.length);

  return encodeBase64(fullMessage);
};

export const decryptFromServer = (encryptedBase64: string) => {
  if (!clientKeyPair || !serverPublicKey) return null;

  try {
    const encryptedMessage = decodeBase64(encryptedBase64);

    if (encryptedMessage.length <= box.nonceLength) {
      console.error('Invalid encrypted message format: message too short');
      return null;
    }

    const nonce = encryptedMessage.slice(0, box.nonceLength);
    const ciphertext = encryptedMessage.slice(box.nonceLength);

    const decrypted = box.open(ciphertext, nonce, serverPublicKey, clientKeyPair.secretKey);
    if (!decrypted) return null;

    const messageString = encodeUTF8(decrypted);
    try {
      return JSON.parse(messageString);
    } catch {
      return messageString;
    }
  } catch (error) {
    console.error('Error in decryptFromServer:', error);
    return null;
  }
};
