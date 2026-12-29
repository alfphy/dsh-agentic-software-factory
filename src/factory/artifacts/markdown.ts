import type { ArtifactChecks } from '../workflow/contracts.ts'

/**
 * Artifact content rules: Markdown section scanning, non-whitespace /
 * byte counting, artifact gate checks, and content-addressed identity.
 *
 * Pure: imports only the workflow contract types.
 */

export interface MarkdownSection {
  /** 1 or 2; only ATX level-1 and level-2 headings are section boundaries. */
  readonly level: 1 | 2
  /** Heading text, trimmed, with an optional closing `#` sequence removed. */
  readonly heading: string
  /** Zero-based line index of the heading line. */
  readonly line: number
  /** Raw lines after the heading up to the next level-1/2 heading. */
  readonly body: string
  /** Non-whitespace Unicode code points in `body`. */
  readonly bodyChars: number
}

export interface ArtifactCheckResult {
  readonly ok: boolean
  readonly reasons: readonly string[]
}

interface Fence {
  readonly char: string
  readonly length: number
}

const WHITESPACE = /\s/u
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/
const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?[ \t]*$/
const CLOSING_HASHES = /[ \t]+#+[ \t]*$/

/** Unicode code points in `text` (surrogate pairs count once). */
export function countCodePoints(text: string): number {
  return [...text].length
}

/** Unicode code points in `text` with every whitespace code point removed. */
export function countNonWhitespaceChars(text: string): number {
  let count = 0

  for (const char of text) {
    if (!WHITESPACE.test(char)) count += 1
  }

  return count
}

/** UTF-8 encoded byte length of `text`, computed without any runtime API. */
export function utf8ByteLength(text: string): number {
  let bytes = 0

  for (const char of text) {
    const code = char.codePointAt(0) ?? 0

    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code < 0x10000) bytes += 3
    else bytes += 4
  }

  return bytes
}

function openFence(line: string): Fence | null {
  const match = FENCE_OPEN.exec(line)

  if (match === null) return null

  const marker = match[1] ?? ''
  const info = match[2] ?? ''

  if (marker.length === 0) return null

  const char = marker.charAt(0)

  // A backtick fence's info string may not contain a backtick.
  if (char === '`' && info.includes('`')) return null

  return { char, length: marker.length }
}

function closesFence(line: string, fence: Fence): boolean {
  const match = FENCE_CLOSE.exec(line)

  if (match === null) return false

  const marker = match[1] ?? ''

  return marker.length >= fence.length && marker.startsWith(fence.char)
}

interface AtxHeading {
  readonly level: number
  readonly title: string
}

function parseAtxHeading(line: string): AtxHeading | null {
  const match = ATX_HEADING.exec(line)

  if (match === null) return null

  const hashes = match[1] ?? ''
  const raw = match[2] ?? ''

  return { level: hashes.length, title: raw.replace(CLOSING_HASHES, '').trim() }
}

/**
 * Scan level-1 and level-2 ATX headings (inside fenced code blocks ignored).
 * A section's body runs until the next such heading, so a level-3+ heading
 * remains part of the body.
 */
export function scanMarkdownSections(markdown: string): readonly MarkdownSection[] {
  // One leading BOM must not hide a first-line heading.
  const lines = markdown.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  const headings: { readonly level: 1 | 2; readonly heading: string; readonly line: number }[] = []
  let fence: Fence | null = null

  for (const [index, line] of lines.entries()) {
    if (fence !== null) {
      if (closesFence(line, fence)) fence = null
      continue
    }

    const opened = openFence(line)

    if (opened !== null) {
      fence = opened
      continue
    }

    const heading = parseAtxHeading(line)

    if (heading === null) continue

    if (heading.level === 1 || heading.level === 2) {
      headings.push({ level: heading.level, heading: heading.title, line: index })
    }
  }

  const sections: MarkdownSection[] = []

  for (const [index, heading] of headings.entries()) {
    const next = headings[index + 1]
    const endLine = next === undefined ? lines.length : next.line
    const body = lines.slice(heading.line + 1, endLine).join('\n')

    sections.push({
      level: heading.level,
      heading: heading.heading,
      line: heading.line,
      body,
      bodyChars: countNonWhitespaceChars(body),
    })
  }

  return sections
}

/** Find the first level-2 section whose heading matches case-insensitively. */
export function findMarkdownSection(
  sections: readonly MarkdownSection[],
  heading: string,
): MarkdownSection | null {
  const wanted = heading.trim().toLowerCase()

  for (const section of sections) {
    if (section.level === 2 && section.heading.trim().toLowerCase() === wanted) return section
  }

  return null
}

/**
 * Evaluate one artifact gate's checks against an artifact's content.
 *
 * `minChars` is the whole-artifact non-whitespace code-point minimum;
 * `requiredSections` measures each required level-2 section body. Reasons name
 * the missing section and the actual/required counts.
 */
export function checkArtifactContent(content: string, checks: ArtifactChecks): ArtifactCheckResult {
  const reasons: string[] = []
  const chars = countNonWhitespaceChars(content)
  const bytes = utf8ByteLength(content)

  if (checks.nonEmpty && chars === 0) reasons.push('Artifact is empty.')

  if (bytes > checks.maxBytes) {
    reasons.push(`Artifact is ${bytes} bytes; the limit is ${checks.maxBytes} bytes.`)
  }

  if (chars < checks.minChars) {
    reasons.push(`Artifact has ${chars} non-whitespace characters; requires at least ${checks.minChars}.`)
  }

  const sections = scanMarkdownSections(content)

  for (const required of checks.requiredSections) {
    const section = findMarkdownSection(sections, required.heading)

    if (section === null) {
      reasons.push(
        `Missing required section "${required.heading}": found 0 non-whitespace characters, requires at least ${required.minChars}.`,
      )
      continue
    }

    if (section.bodyChars < required.minChars) {
      reasons.push(
        `Section "${required.heading}" has ${section.bodyChars} non-whitespace characters; requires at least ${required.minChars}.`,
      )
    }
  }

  return { ok: reasons.length === 0, reasons }
}

export interface ArtifactIdentityInput {
  readonly stageId: string
  readonly name: string
  /** 64 lowercase hex of sha256 over the artifact's UTF-8 bytes. */
  readonly contentSha256: string
}

/** The exact string whose sha256 yields an artifact's identity hash. */
export function artifactIdentityPayload(input: ArtifactIdentityInput): string {
  return `${input.stageId}\n${input.name}\n${input.contentSha256}`
}

/** `art-` followed by the first 32 hex characters of the identity hash. */
export function artifactIdFromIdentityHash(identityHash: string): string {
  return `art-${identityHash.slice(0, 32)}`
}

export type Sha256Hex = (data: string) => Promise<string>

/**
 * Mint an artifact id: `art-` + first 32 hex of
 * `sha256(stageId + '\n' + name + '\n' + contentSha256)`.
 */
export async function artifactId(input: ArtifactIdentityInput, sha256Hex: Sha256Hex): Promise<string> {
  const identityHash = await sha256Hex(artifactIdentityPayload(input))

  return artifactIdFromIdentityHash(identityHash)
}
