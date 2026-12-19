import { TLA_TS_FLAGS, tlaTsCli } from "../run.ts";

// The checker that direct TLC runs in tests use: JAVA if set, else the TLA-ts CLI.
export const checker = process.env.JAVA || tlaTsCli();

// TLA-ts takes TLC's Java command line; prepend the flags that pin TLC 1.7.4 output.
export const checkerArgs = (args: string[]) => [...TLA_TS_FLAGS, ...args];
