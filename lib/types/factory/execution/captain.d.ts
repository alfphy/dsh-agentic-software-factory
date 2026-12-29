import type { RunRecord, StageAttempt } from './records.ts';
/** One accepted artifact as shown to the Captain. */
export interface CaptainArtifact {
    readonly name: string;
    readonly bytes: number;
    readonly sha256: string;
    readonly content: string;
}
/** The opening message that makes the run's main session an active Captain. */
export declare function buildCaptainKickoff(record: RunRecord): string;
/** A non-terminal attempt passed; the engine continues with the next stage. */
export declare function buildCaptainStagePassed(record: RunRecord, attempt: StageAttempt, artifacts: readonly CaptainArtifact[]): string;
/** A non-terminal attempt failed and the engine is retrying or blocking. */
export declare function buildCaptainStageFailed(record: RunRecord, attempt: StageAttempt): string;
/** The run reached a terminal or blocked state; this is the Captain's final notice. */
export declare function buildCaptainFinal(record: RunRecord, finalArtifact: CaptainArtifact | null): string;
