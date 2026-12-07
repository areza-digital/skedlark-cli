import { describe, expect, test } from 'bun:test';
import { DEFAULT_HOST, UsageError, parse } from '../src/args.js';

describe('parse', () => {
    test('shows help when nothing is typed', () => {
        expect(parse([]).command).toBe('help');
        expect(parse(['posts', '--help']).command).toBe('help');
    });

    test('reads the auth commands', () => {
        expect(parse(['auth', 'login'])).toEqual({ command: 'auth login', host: DEFAULT_HOST, json: false, browser: true });
        expect(parse(['auth', 'login', '--no-browser']).browser).toBe(false);
        expect(() => parse(['auth'])).toThrow(UsageError);
    });

    test('takes the server from --host, then SKEDLARK_HOST, then the default', () => {
        expect(parse(['accounts']).host).toBe(DEFAULT_HOST);
        expect(parse(['accounts'], { SKEDLARK_HOST: 'http://localhost:8000/' }).host).toBe('http://localhost:8000');
        expect(parse(['accounts', '--host', 'https://skedlark.example.com'], { SKEDLARK_HOST: 'http://localhost:8000' }).host).toBe('https://skedlark.example.com');
        expect(() => parse(['accounts', '--host', 'nowhere'])).toThrow(UsageError);
        expect(() => parse(['accounts', '--host', 'http://evil.example'])).toThrow('has to start with https://');
        expect(() => parse(['accounts', '--host', 'ftp://skedlark.com'])).toThrow(UsageError);
        expect(parse(['accounts', '--host', 'http://skedlark.test']).host).toBe('http://skedlark.test');
        expect(parse(['accounts', '--host', 'http://127.0.0.1:8000']).host).toBe('http://127.0.0.1:8000');
    });

    test('takes an API key from SKEDLARK_API_KEY, for where no browser can sign in', () => {
        expect(parse(['accounts']).key).toBeUndefined();
        expect(parse(['accounts'], { SKEDLARK_API_KEY: 'skl_test' }).key).toBe('skl_test');
    });

    test('takes a key that makes a post sent twice only once, and refuses one that is not a UUID', () => {
        expect(parse(['post', 'Hello', '--to', '12']).retryKey).toBeNull();
        expect(parse(['post', 'Hello', '--to', '12', '--idempotency-key', '6f1c0d3e-2b7a-4f0e-8c7d-1a2b3c4d5e6f']).retryKey).toBe('6f1c0d3e-2b7a-4f0e-8c7d-1a2b3c4d5e6f');
        expect(() => parse(['post', 'Hello', '--to', '12', '--idempotency-key', 'again'])).toThrow(UsageError);
    });

    test('reads the page of posts', () => {
        expect(parse(['posts']).page).toBe(1);
        expect(parse(['posts', '--page', '3', '--json'])).toMatchObject({ command: 'posts', page: 3, json: true });
        expect(() => parse(['posts', '--page', 'two'])).toThrow(UsageError);
    });

    test('reads one post by its id, to show, move or delete', () => {
        const id = '6f1c0d3e-2b7a-4f0e-8c7d-1a2b3c4d5e6f';

        expect(parse(['posts', id])).toEqual({ command: 'posts show', host: DEFAULT_HOST, json: false, id });
        expect(parse(['posts', 'delete', id.toUpperCase(), '--json'])).toEqual({ command: 'posts delete', host: DEFAULT_HOST, json: true, id });
        expect(parse(['posts', 'move', id, '--at', '2026-12-01T09:00:00+02:00'])).toMatchObject({ command: 'posts move', id, at: '2026-12-01T07:00:00.000Z' });
        expect(parse(['posts', 'move', id, '--at', '2026-12-01']).at).toBe(new Date(2026, 11, 1).toISOString());
        expect(() => parse(['posts', 'move', id])).toThrow('--at');
        expect(() => parse(['posts', 'move', id, '--at', 'tomorrow'])).toThrow('isn’t a time');
        expect(() => parse(['posts', '41'])).toThrow('skedlark posts <id>');
        expect(() => parse(['posts', 'delete'])).toThrow(UsageError);
        expect(() => parse(['posts', id, id])).toThrow(UsageError);
    });

    test('reads a post with its accounts, time and files', () => {
        expect(parse(['post', 'Hello', '--to', '12,15', '--to', '20', '--at', '2026-12-01T09:00:00+02:00', '--media', 'a.jpg', '--media', 'b.jpg'])).toMatchObject({
            command: 'post',
            text: 'Hello',
            to: [12, 15, 20],
            at: '2026-12-01T07:00:00.000Z',
            media: ['a.jpg', 'b.jpg'],
        });
        expect(parse(['post', '--to', '12', '--media', 'a.jpg'])).toMatchObject({ text: null, at: null });
    });

    test('reads a day without a time as that day’s start in local time', () => {
        expect(parse(['post', 'Hello', '--to', '12', '--at', '2026-12-01']).at).toBe(new Date(2026, 11, 1).toISOString());
    });

    test('refuses a post it can’t send', () => {
        expect(() => parse(['post', 'Hello'])).toThrow('--to');
        expect(() => parse(['post', '--to', '12'])).toThrow(UsageError);
        expect(() => parse(['post', 'Hello', 'world', '--to', '12'])).toThrow('quotes');
        expect(() => parse(['post', 'Hello', '--to', 'linkedin'])).toThrow('account id');
        expect(() => parse(['post', 'Hello', '--to', '12', '--at', 'tomorrow'])).toThrow('isn’t a time');
    });

    test('refuses what it doesn’t know', () => {
        expect(() => parse(['publish'])).toThrow(UsageError);
        expect(() => parse(['posts', '--all'])).toThrow(UsageError);
    });
});
