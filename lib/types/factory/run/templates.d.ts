import { type Run, type RunStage, type RunStartInput, type RunTemplate } from './model.ts';
/** Built-in workflow templates. A run copies these stages; it never shares them. */
export declare const RUN_TEMPLATES: readonly RunTemplate[];
export declare function runTemplateById(id: string): RunTemplate | null;
/** Copy a template's stages into fresh, queued stage snapshots. */
export declare function snapshotRunStages(template: RunTemplate): readonly RunStage[];
/**
 * Build a new queued run. Nothing advances it: there is no execution engine in
 * this slice, so every stage stays queued and there is no active stage.
 */
export declare function createQueuedRun(number: number, createdAt: number, input: RunStartInput): Run;
