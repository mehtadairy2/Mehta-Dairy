import * as Crypto from 'expo-crypto';

/**
 * Generates a unique operation ID used as the Firestore document ID
 * so double taps or network retries never create duplicate deliveries or payments.
 */
export function createOperationId(prefix = 'op') {
  const uuid = Crypto.randomUUID();
  return `${prefix}_${uuid}`;
}
