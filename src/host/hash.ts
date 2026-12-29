/** Node SHA-256 hashing for run artifacts, gate evidence, and content ids. */
import { createHash } from 'node:crypto'

const encoder = new TextEncoder()

export interface HashPort {
  sha256Hex(bytes: Uint8Array | string): Promise<string>
}

/** Hex SHA-256 of the exact bytes, or of a string's UTF-8 encoding. */
export async function sha256Hex(input: Uint8Array | string): Promise<string> {
  const bytes = input instanceof Uint8Array ? input : encoder.encode(input)

  return createHash('sha256').update(bytes).digest('hex')
}

export function createHashAdapter(): HashPort {
  return { sha256Hex }
}
