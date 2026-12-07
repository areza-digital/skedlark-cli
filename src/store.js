import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * Where sign-ins are kept: the user's config directory, in a file only they can read.
 */
function storePath(env = process.env, platform = process.platform) {
    const base = platform === 'win32' && env.APPDATA ? env.APPDATA : (env.XDG_CONFIG_HOME ?? join(homedir(), '.config'));

    return join(base, 'skedlark', 'config.json');
}

function readStore(path = storePath()) {
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT') {
            return {};
        }

        throw error;
    }
}

function writeStore(store, path = storePath()) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
    chmodSync(path, 0o600);
}

/**
 * One entry per server: the app's client id there, and the tokens while signed in.
 */
function session(host, path = storePath()) {
    return readStore(path)[host] ?? {};
}

function saveSession(host, value, path = storePath()) {
    writeStore({ ...readStore(path), [host]: value }, path);
}

export { readStore, saveSession, session, storePath, writeStore };
