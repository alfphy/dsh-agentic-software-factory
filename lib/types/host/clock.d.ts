/** Wall-clock and timer port backed by the host's system timers. */
export interface ClockPort {
    now(): number;
    setTimeout(run: () => void, ms: number): () => void;
}
export declare function createClockAdapter(): ClockPort;
