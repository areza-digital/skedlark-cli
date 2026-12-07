import { expect, test } from 'bun:test';
import { ApiError } from '../src/api.js';
import { postCreated, postDetail, reason, run } from '../src/main.js';

const host = { host: 'https://app.skedlark.test' };

test('says how to sign in again when the server no longer accepts the sign-in', () => {
    const again = 'Your sign-in ended. Run “skedlark auth login”.';

    expect(reason(new ApiError(401, { message: 'The API key is missing or not valid.' }), host)).toBe(again);
    expect(reason(new ApiError(400, { error: 'invalid_grant', error_description: 'The refresh token is invalid.' }), host)).toBe(again);
    expect(reason(new ApiError(401, { message: 'The API key is missing or not valid.' }), { ...host, key: 'skl_test' })).toBe('The API key is missing or not valid.');
});

test('keeps the server’s own message for every other refusal, and names the host it can’t reach', () => {
    expect(reason(new ApiError(422, { message: 'The text is too long.' }), host)).toBe('The text is too long.');
    expect(reason(new TypeError('fetch failed'), host)).toBe('Can’t reach https://app.skedlark.test. Check the address and your connection.');
});

test('prints one post with its status, error and link on each account', () => {
    const lines = postDetail({
        id: '6f1c0d3e-2b7a-4f0e-8c7d-1a2b3c4d5e6f',
        text: 'Hello',
        status: 'failed',
        scheduled_at: '2026-12-01T09:00:00+00:00',
        networks: ['mastodon', 'bluesky'],
        accounts: [
            { id: 7, network: 'mastodon', status: 'published', error: null, url: 'https://mastodon.social/@skedlark/111', published_at: '2026-12-01T09:00:02Z' },
            { id: 8, network: 'bluesky', status: 'failed', error: 'This account needs reconnecting.', url: null, published_at: null },
        ],
    }).split('\n');

    expect(lines[1]).toMatch(/^6f1c0d3e-2b7a-4f0e-8c7d-1a2b3c4d5e6f {2}2026-12-01T09:00:00\+00:00 {2}failed {2}mastodon,bluesky {2}Hello$/);
    expect(lines[4]).toBe('7        mastodon  published  https://mastodon.social/@skedlark/111');
    expect(lines[5]).toBe('8        bluesky   failed     This account needs reconnecting.');
});

test('exits with 2 for a post command typed wrong, before asking the server', async () => {
    const said = [];

    expect(await run(['posts', 'move', '6f1c0d3e-2b7a-4f0e-8c7d-1a2b3c4d5e6f'], { env: {}, err: (line) => said.push(line) })).toBe(2);
    expect(said).toEqual(['Say the new time with --at, like --at 2026-12-01T09:00:00Z.']);
});

test('says nothing was sent, and where the owner approves it, for a post a draft-only sign-in made', () => {
    const waiting = {
        id: '6f1c0d3e-2b7a-4f0e-8c7d-1a2b3c4d5e6f',
        text: 'Hello',
        status: 'pending_approval',
        scheduled_at: null,
        networks: ['mastodon'],
        accounts: [{ id: 7, network: 'mastodon', status: 'pending_approval', error: null, url: null, published_at: null }],
        approval_url: 'https://app.skedlark.test/approvals?workspace=ws_1',
    };
    const note = '\n\nNothing was sent. This sign-in may only draft posts, so the post waits for the workspace owner to approve it: https://app.skedlark.test/approvals?workspace=ws_1';

    expect(postCreated([waiting])).toEndWith(note);
    expect(postDetail(waiting)).toEndWith(note);
    expect(postCreated([{ ...waiting, approval_url: undefined }])).toEndWith('to approve it.');
    expect(postCreated([{ ...waiting, status: 'scheduled' }])).not.toContain('Nothing was sent');
});

test('says which posts an approved post made, and why a rejected one was rejected, when it is shown', () => {
    const decided = { id: '6f1c0d3e-2b7a-4f0e-8c7d-1a2b3c4d5e6f', text: 'Hello', scheduled_at: null, networks: ['mastodon'], accounts: [] };

    expect(postDetail({ ...decided, status: 'approved', posts: ['uuid-1', 'uuid-2'] })).toEndWith('\n\nApproved by the workspace owner. Posts made: uuid-1, uuid-2.');
    expect(postDetail({ ...decided, status: 'approved', posts: [] })).toEndWith('\n\nApproved by the workspace owner.');
    expect(postDetail({ ...decided, status: 'rejected', reason: 'Wrong tone.' })).toEndWith('\n\nRejected by the workspace owner. Nothing was sent. Reason: Wrong tone.');
    expect(postDetail({ ...decided, status: 'rejected', reason: null })).toEndWith('Nothing was sent. No reason was given.');
});
