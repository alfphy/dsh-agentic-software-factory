export interface IdsPort {
    nextRunId(): string;
    nextAttemptId(): string;
    nextRootSessionId(): string;
    owner(): string;
}
export declare function createIdsAdapter(): IdsPort;
