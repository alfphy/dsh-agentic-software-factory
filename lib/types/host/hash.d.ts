export interface HashPort {
    sha256Hex(bytes: Uint8Array | string): Promise<string>;
}
/** Hex SHA-256 of the exact bytes, or of a string's UTF-8 encoding. */
export declare function sha256Hex(input: Uint8Array | string): Promise<string>;
export declare function createHashAdapter(): HashPort;
