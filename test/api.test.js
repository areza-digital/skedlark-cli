import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { ApiError, accountsRequest, createPostRequest, deletePostRequest, meRequest, movePostRequest, postRequest, postsRequest, send } from '../src/api.js';
import { authorizeUrl, pkce } from '../src/auth.js';

test('builds the reading requests', () => {
    expect(meRequest()).toEqual({ method: 'GET', path: '/api/v1/me' });
    expect(accountsRequest()).toEqual({ method: 'GET', path: '/api/v1/accounts' });
    expect(postsRequest()).toEqual({ method: 'GET', path: '/api/v1/posts' });
    expect(postsRequest(3)).toEqual({ method: 'GET', path: '/api/v1/posts?page=3' });
    expect(postRequest('6f1c0d3e')).toEqual({ method: 'GET', path: '/api/v1/posts/6f1c0d3e' });
});

test('builds the requests that move and delete one post', () => {
    expect(movePostRequest('6f1c0d3e', '2026-12-01T09:00:00.000Z')).toEqual({ method: 'PATCH', path: '/api/v1/posts/6f1c0d3e', json: { publish_at: '2026-12-01T09:00:00.000Z' } });
    expect(deletePostRequest('6f1c0d3e')).toEqual({ method: 'DELETE', path: '/api/v1/posts/6f1c0d3e' });
});

test('hands back nothing for an answer with no body, like a delete', async () => {
    expect(await send('http://localhost:8000', 'token', deletePostRequest('6f1c0d3e'), () => Promise.resolve(new Response(null, { status: 204 })))).toBeNull();
});

test('builds a text post as JSON, with the time only when it is scheduled', async () => {
    expect(await createPostRequest({ text: 'Hello', to: [12, 15], at: null, media: [] })).toEqual({ method: 'POST', path: '/api/v1/posts', json: { text: 'Hello', accounts: [12, 15] } });
    expect((await createPostRequest({ text: 'Hello', to: [12], at: '2026-12-01T09:00:00.000Z', media: [] })).json.publish_at).toBe('2026-12-01T09:00:00.000Z');
    expect((await createPostRequest({ text: 'Hello', to: [12], at: null, media: [], retryKey: '6f1c0d3e-2b7a-4f0e-8c7d-1a2b3c4d5e6f' })).json.idempotency_key).toBe('6f1c0d3e-2b7a-4f0e-8c7d-1a2b3c4d5e6f');
});

test('builds a post with files as multipart', async () => {
    const open = (file) => Promise.resolve(new Blob([`bytes of ${file}`]));
    const { form, json } = await createPostRequest({ text: 'Hello', to: [12, 15], at: '2026-12-01T09:00:00.000Z', media: ['/tmp/one.jpg', '/tmp/two.mp4'] }, open);

    expect(json).toBeUndefined();
    expect(form.get('text')).toBe('Hello');
    expect(form.getAll('accounts[]')).toEqual(['12', '15']);
    expect(form.get('publish_at')).toBe('2026-12-01T09:00:00.000Z');
    expect(form.get('media[0][file]').name).toBe('one.jpg');
    expect(form.get('media[1][file]').name).toBe('two.mp4');
    expect(await form.get('media[0][file]').text()).toBe('bytes of /tmp/one.jpg');
});

test('sends the token and JSON, and hands back the body', async () => {
    const calls = [];
    const fetcher = (url, init) => {
        calls.push([url, init]);

        return Promise.resolve(Response.json({ data: [] }, { status: 201 }));
    };

    expect(await send('http://localhost:8000', 'token', { method: 'POST', path: '/api/v1/posts', json: { text: 'Hello', accounts: [12] } }, fetcher)).toEqual({ data: [] });
    expect(calls[0][0]).toBe('http://localhost:8000/api/v1/posts');
    expect(calls[0][1]).toEqual({ method: 'POST', headers: { Accept: 'application/json', Authorization: 'Bearer token', 'Content-Type': 'application/json' }, body: '{"text":"Hello","accounts":[12]}' });
});

test.each([401, 402, 403, 422, 429])('turns a %i into an error with the server’s own message', async (status) => {
    const fetcher = () => Promise.resolve(Response.json({ message: `Refused with ${status}` }, { status }));
    const error = await send('http://localhost:8000', 'token', accountsRequest(), fetcher).catch((caught) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(status);
    expect(error.message).toBe(`Refused with ${status}`);
});

test('still fails when the server answers without JSON', async () => {
    const error = await send('http://localhost:8000', 'token', accountsRequest(), () => Promise.resolve(new Response('<html>', { status: 502 }))).catch((caught) => caught);

    expect(error.message).toBe('The server answered 502.');
});

test('asks to sign in with PKCE on the loopback address', () => {
    const { verifier, challenge } = pkce();
    const url = new URL(authorizeUrl('http://localhost:8000', { clientId: 'abc', redirectUri: 'http://127.0.0.1:5123/callback', challenge, state: 'xyz' }));

    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(url.origin + url.pathname).toBe('http://localhost:8000/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({ response_type: 'code', client_id: 'abc', redirect_uri: 'http://127.0.0.1:5123/callback', scope: 'mcp:use', state: 'xyz', code_challenge: challenge, code_challenge_method: 'S256', prompt: 'consent' });
});
