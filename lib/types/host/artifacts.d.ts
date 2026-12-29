/**
 * Content-addressed artifact storage backed by DSH attachments.
 *
 * Run records keep only `FileAttachmentRef` metadata and engine hashes; host
 * paths and blob bodies never enter a record. Reads consume the complete
 * stream so the attachment store's end-of-stream integrity check runs.
 * Retention/GC is outside M1: stored objects are never deleted automatically.
 */
import type { Context } from '@deepseek-ai/cordis';
/** The bounded read size for one artifact blob (the engine's total content cap). */
export declare const MAX_ARTIFACT_READ_BYTES = 262144;
export type ArtifactAdapterErrorCode = 'artifact-not-found' | 'artifact-corrupt' | 'artifact-read-failed' | 'artifact-write-failed' | 'artifact-hash-mismatch' | 'artifact-too-large';
/** Typed artifact storage failure; missing and corrupt blobs are distinct codes. */
export declare class ArtifactAdapterError extends Error {
    readonly code: ArtifactAdapterErrorCode;
    constructor(code: ArtifactAdapterErrorCode, message: string, options?: ErrorOptions);
}
export interface ArtifactPutInput {
    readonly name: string;
    readonly content: string;
}
export interface ArtifactPutResult {
    readonly sha256: string;
    readonly bytes: number;
    readonly attachmentId: string;
}
/** The metadata the adapter needs from an engine `ArtifactRef`. */
export interface ArtifactReadRef {
    readonly attachmentId: string;
    readonly name: string;
    readonly bytes: number;
}
export interface ArtifactsPort {
    put(input: ArtifactPutInput): Promise<ArtifactPutResult>;
    get(ref: ArtifactReadRef): Promise<Uint8Array>;
}
export declare function createArtifactsAdapter(ctx: Context): ArtifactsPort;
