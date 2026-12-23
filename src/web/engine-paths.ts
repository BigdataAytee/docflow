/**
 * Where the engines are served from.
 *
 * The version is in the path, so a new engine is a new address: a kept copy
 * can never be half of one version and half of another. The build fails if
 * this and the installed package disagree (`tools/engines.ts`).
 */
export const READ_VERSION = '7.0.0'
export const READ_PATH = `/read/${READ_VERSION}/`

export const ENGINE_PATHS: readonly string[] = [READ_PATH]
