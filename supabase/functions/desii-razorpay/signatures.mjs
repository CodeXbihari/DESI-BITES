import { createHmac, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';

export function verifyRazorpaySignature(secret, message, signature) {
  if (typeof secret !== 'string' || secret.length < 8
    || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const signed = createHmac('sha256', secret).update(message).digest();
  return timingSafeEqual(signed, Buffer.from(signature, 'hex'));
}
