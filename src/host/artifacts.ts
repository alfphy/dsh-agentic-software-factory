/**
 * Content-addressed artifact storage backed by DSH attachments.
 *
 * Run records keep only `FileAttachmentRef` metadata and engine hashes; host
 * paths and blob bodies never enter a record. Reads consume the complete
 * stream so the attachment store's end-of-stream integrity check runs.
 * Retention/GC is outside M1: stored objects are never deleted automatically.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { AttachmentId, FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import { MAX_RESULT_CONTENT_BYTES } from '../factory/artifacts/result-schema.ts'
import { sha256Hex } from './hash.ts'

const encoder = new TextEncoder()

/** The bounded read size for one artifact blob (the engine's total content cap). */
export const MAX_ARTIFACT_READ_BYTES = MAX_RESULT_CONTENT_BYTES

export type ArtifactAdapterErrorCode =
  | 'artifact-not-found'
  | 'artifact-corrupt'
  | 'artifact-read-failed'
  | 'artifact-write-failed'
  | 'artifact-hash-mismatch'
  | 'artifact-too-large'

/** Typed artifact storage failure; missing and corrupt blobs are distinct codes. */
export class ArtifactAdapterError extends Error {
  readonly code: ArtifactAdapterErrorCode

  constructor(code: ArtifactAdapterErrorCode, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ArtifactAdapterError'
    this.code = code
  }
}

export interface ArtifactPutInput {
  readonly name: string
  readonly content: string
}

export interface ArtifactPutResult {
  readonly sha256: string
  readonly bytes: number
  readonly attachmentId: string
}

/** The metadata the adapter needs from an engine `ArtifactRef`. */
export interface ArtifactReadRef {
  readonly attachmentId: string
  readonly name: string
  readonly bytes: number
}

export interface ArtifactsPort {
  put(input: ArtifactPutInput): Promise<ArtifactPutResult>
  get(ref: ArtifactReadRef): Promise<Uint8Array>
}

export function createArtifactsAdapter(ctx: Context): ArtifactsPort {
  return {
    async put(input: ArtifactPutInput): Promise<ArtifactPutResult> {
      const data = encoder.encode(input.content)
      const bytes = data.byteLength
      const sha256 = await sha256Hex(data)
      let stored: FileAttachmentRef

      try {
        stored = await ctx.attachments.saveFile({ data, name: input.name })
      } catch (error) {
        throw new ArtifactAdapterError('artifact-write-failed', `Artifact "${input.name}" could not be stored.`, { cause: error })
      }

      if (stored.attachmentId !== `sha256:${sha256}`) {
        throw new ArtifactAdapterError('artifact-hash-mismatch', `Stored artifact "${input.name}" does not match its SHA-256 digest.`)
      }

      if (stored.bytes !== bytes) {
        throw new ArtifactAdapterError('artifact-hash-mismatch', `Stored artifact "${input.name}" has ${stored.bytes} bytes; expected ${bytes}.`)
      }

      return { sha256, bytes, attachmentId: stored.attachmentId }
    },

    async get(ref: ArtifactReadRef): Promise<Uint8Array> {
      if (ref.bytes > MAX_ARTIFACT_READ_BYTES) {
        throw new ArtifactAdapterError('artifact-too-large', `Artifact "${ref.name}" is ${ref.bytes} bytes; the read limit is ${MAX_ARTIFACT_READ_BYTES} bytes.`)
      }

      // SAFETY: the attachmentId was minted by the attachment store and stored
      // in the run record; the AttachmentId brand is type-only.
      const attachmentId = ref.attachmentId as AttachmentId
      const fileRef: FileAttachmentRef = { attachmentId, name: ref.name, bytes: ref.bytes }
      const chunks: Uint8Array[] = []
      let total = 0

      try {
        for await (const chunk of ctx.attachments.readFileStream(fileRef)) {
          total += chunk.byteLength

          if (total > MAX_ARTIFACT_READ_BYTES) {
            throw new ArtifactAdapterError('artifact-too-large', `Artifact "${ref.name}" exceeds the ${MAX_ARTIFACT_READ_BYTES}-byte read limit.`)
          }

          chunks.push(chunk)
        }
      } catch (error) {
        if (error instanceof ArtifactAdapterError) throw error

        if (error instanceof Error && 'code' in error) {
          if (error.code === 'ATTACHMENT_NOT_FOUND') {
            throw new ArtifactAdapterError('artifact-not-found', `Artifact "${ref.name}" is missing.`, { cause: error })
          }

          if (error.code === 'ATTACHMENT_CORRUPT') {
            throw new ArtifactAdapterError('artifact-corrupt', `Artifact "${ref.name}" failed integrity verification.`, { cause: error })
          }
        }

        throw new ArtifactAdapterError('artifact-read-failed', `Artifact "${ref.name}" could not be read.`, { cause: error })
      }

      if (total !== ref.bytes) {
        throw new ArtifactAdapterError('artifact-corrupt', `Artifact "${ref.name}" yielded ${total} bytes; expected ${ref.bytes}.`)
      }

      const bytes = new Uint8Array(total)
      let offset = 0

      for (const chunk of chunks) {
        bytes.set(chunk, offset)
        offset += chunk.byteLength
      }

      return bytes
    },
  }
}
