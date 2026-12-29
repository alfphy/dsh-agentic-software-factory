export interface GitCommandResult {
    readonly exitCode: number;
    readonly stdout: string;
    readonly stderr: string;
}
export type GitCommandRunner = (args: readonly string[], cwd: string, env?: NodeJS.ProcessEnv) => Promise<GitCommandResult>;
/** Copy the process environment without inherited repository overrides. */
export declare function sanitizedGitEnv(extra?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
/** Run one git command without a shell and with a bounded buffer. */
export declare function createGitCommandRunner(): GitCommandRunner;
