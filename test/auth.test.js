import { describe, expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accessToken } from '../src/auth.js';
import { saveSession, session } from '../src/store.js';

const host = 'https://app.skedlark.com';
const refused = () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400, headers: { 'Content-Type': 'application/json' } });

function expired(path) {
    saveSession(host, { client_id: 'c', access_token: 'old', refresh_token: 'r1', expires_at: Date.now() - 1000 }, path);
}

describe('accessToken', () => {
    test('uses the token another command renewed at the same moment', async () => {
        const path = join(mkdtempSync(join(tmpdir(), 'skedlark-')), 'config.json');
        expired(path);

        const token = await accessToken(host, path, async () => {
            saveSession(host, { client_id: 'c', access_token: 'new', refresh_token: 'r2', expires_at: Date.now() + 3_600_000 }, path);

            return refused();
        });

        expect(token).toBe('new');
        expect(session(host, path).refresh_token).toBe('r2');
    });

    test('still fails when nobody else renewed', async () => {
        const path = join(mkdtempSync(join(tmpdir(), 'skedlark-')), 'config.json');
        expired(path);

        expect(accessToken(host, path, async () => refused())).rejects.toThrow();
    });
});
