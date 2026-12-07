import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accessToken, logout } from '../src/auth.js';
import { readStore, saveSession, session, storePath } from '../src/store.js';

let dir;
let path;

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'skedlark-cli-'));
    path = storePath({ XDG_CONFIG_HOME: dir }, 'linux');
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('keeps the file in the user’s config directory', () => {
    expect(path).toBe(join(dir, 'skedlark', 'config.json'));
    expect(storePath({ APPDATA: 'C:\\Users\\me\\AppData\\Roaming' }, 'win32')).toContain('AppData');
    expect(storePath({}, 'darwin')).toEndWith(join('.config', 'skedlark', 'config.json'));
});

test('is empty before anyone signs in', () => {
    expect(readStore(path)).toEqual({});
    expect(session('https://app.skedlark.com', path)).toEqual({});
});

test('saves a sign-in per server in a file only its owner can read', () => {
    saveSession('https://app.skedlark.com', { client_id: 'a', access_token: 'one' }, path);
    saveSession('http://localhost:8000', { client_id: 'b', access_token: 'two' }, path);

    expect(session('https://app.skedlark.com', path).access_token).toBe('one');
    expect(session('http://localhost:8000', path).access_token).toBe('two');
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(statSync(join(dir, 'skedlark')).mode & 0o777).toBe(0o700);
});

test('signing out forgets the tokens and keeps the app’s registration', () => {
    saveSession('http://localhost:8000', { client_id: 'b', access_token: 'two', refresh_token: 'three', expires_at: 1 }, path);

    expect(logout('http://localhost:8000', path)).toBe(true);
    expect(session('http://localhost:8000', path)).toEqual({ client_id: 'b' });
    expect(logout('http://localhost:8000', path)).toBe(false);
});

test('hands back a token that is still good without asking the server', async () => {
    saveSession('http://localhost:8000', { client_id: 'b', access_token: 'two', refresh_token: 'three', expires_at: Date.now() + 3_600_000 }, path);

    expect(await accessToken('http://localhost:8000', path, () => Promise.reject(new Error('asked')))).toBe('two');
    expect(await accessToken('https://app.skedlark.com', path)).toBeNull();
});

test('renews a token that has run out and saves the new one', async () => {
    saveSession('http://localhost:8000', { client_id: 'b', access_token: 'old', refresh_token: 'three', expires_at: Date.now() - 1 }, path);
    const asked = [];
    const fetcher = (url, init) => {
        asked.push([url, Object.fromEntries(init.body)]);

        return Promise.resolve(Response.json({ access_token: 'new', refresh_token: 'four', expires_in: 3600 }));
    };

    expect(await accessToken('http://localhost:8000', path, fetcher)).toBe('new');
    expect(asked).toEqual([['http://localhost:8000/oauth/token', { grant_type: 'refresh_token', client_id: 'b', refresh_token: 'three' }]]);
    expect(session('http://localhost:8000', path)).toMatchObject({ client_id: 'b', access_token: 'new', refresh_token: 'four' });
});
