import type { ArtifactChecks } from '../workflow/contracts.ts';
/**
 * Artifact content rules: Markdown section scanning, non-whitespace /
 * byte counting, artifact gate checks, and content-addressed identity.
 *
 * Pure: imports only the workflow contract types.
 */
export interface MarkdownSection {
    /** 1 or 2; only ATX level-1 and level-2 headings are section boundaries. */
    readonly level: 1 | 2;
    /** Heading text, trimmed, with an optional closing `#` sequence removed. */
    readonly heading: string;
    /** Zero-based line index of the heading line. */
    readonly line: number;
    /** Raw lines after the heading up to the next level-1/2 heading. */
    readonly body: string;
    /** Non-whitespace Unicode code points in `body`. */
    readonly bodyChars: number;
}
export interface ArtifactCheckResult {
    readonly ok: boolean;
    readonly reasons: readonly string[];
}
/** Unicode code points in `text` (surrogate pairs count once). */
export declare function countCodePoints(text: string): number;
/** Unicode code points in `text` with every whitespace code point removed. */
export declare function countNonWhitespaceChars(text: string): number;
/** UTF-8 encoded byte length of `text`, computed without any runtime API. */
export declare function utf8ByteLength(text: string): number;
/**
 * Scan level-1 and level-2 ATX headings (inside fenced code blocks ignored).
 * A section's body runs until the next such heading, so a level-3+ heading
 * remains part of the body.
 */
export declare function scanMarkdownSections(markdown: string): readonly MarkdownSection[];
/** Find the first level-2 section whose heading matches case-insensitively. */
export declare function findMarkdownSection(sections: readonly MarkdownSection[], heading: string): MarkdownSection | null;
/**
 * Evaluate one artifact gate's checks against an artifact's content.
 *
 * `minChars` is the whole-artifact non-whitespace code-point minimum;
 * `requiredSections` measures each required level-2 section body. Reasons name
 * the missing section and the actual/required counts.
 */
export declare function checkArtifactContent(content: string, checks: ArtifactChecks): ArtifactCheckResult;
export interface ArtifactIdentityInput {
    readonly stageId: string;
    readonly name: string;
    /** 64 lowercase hex of sha256 over the artifact's UTF-8 bytes. */
    readonly contentSha256: string;
}
/** The exact string whose sha256 yields an artifact's identity hash. */
export declare function artifactIdentityPayload(input: ArtifactIdentityInput): string;
/** `art-` followed by the first 32 hex characters of the identity hash. */
export declare function artifactIdFromIdentityHash(identityHash: string): string;
export type Sha256Hex = (data: string) => Promise<string>;
/**
 * Mint an artifact id: `art-` + first 32 hex of
 * `sha256(stageId + '\n' + name + '\n' + contentSha256)`.
 */
export declare function artifactId(input: ArtifactIdentityInput, sha256Hex: Sha256Hex): Promise<string>;
