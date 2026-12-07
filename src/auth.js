import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { ApiError } from './api.js';
import { saveSession, session } from './store.js';

const SCOPE = 'mcp:use';
const WAIT_MS = 5 * 60 * 1000;

function pkce() {
    const verifier = randomBytes(48).toString('base64url');

    return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

function authorizeUrl(host, { clientId, redirectUri, challenge, state }) {
    return `${host}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, scope: SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'consent' })}`;
}

async function form(host, path, fields, fetcher = fetch) {
    const json = path === '/oauth/register';
    const response = await fetcher(`${host}${path}`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': json ? 'application/json' : 'application/x-www-form-urlencoded' },
        body: json ? JSON.stringify(fields) : new URLSearchParams(fields),
    });
    const body = await response.json().catch(() => null);

    if (!response.ok) {
        throw new ApiError(response.status, body);
    }

    return body;
}

/**
 * The app registers itself with a server once per machine. The loopback address is registered
 * without a port, and the server accepts it with any.
 */
async function clientId(host, path) {
    const saved = session(host, path);

    if (saved.client_id) {
        return saved.client_id;
    }

    const { client_id: id } = await form(host, '/oauth/register', { client_name: `Skedlark CLI on ${hostname()}`, redirect_uris: ['http://127.0.0.1/callback'] });
    saveSession(host, { ...saved, client_id: id }, path);

    return id;
}

function tokens(body) {
    return { access_token: body.access_token, refresh_token: body.refresh_token, expires_at: Date.now() + body.expires_in * 1000 };
}

function openBrowser(url) {
    const [command, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url.replaceAll('&', '^&')]] : ['xdg-open', [url]];

    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

function page(text) {
    return `<!doctype html><meta charset="utf-8"><title>Skedlark</title><body style="font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>${text}</p>`;
}

/**
 * Signs in through the browser: listens on a loopback port, sends the person to Skedlark to sign
 * in and pick a workspace and permissions, and swaps the code that comes back for tokens. A
 * sign-in that fails forgets the saved app registration, so the next try registers again
 * instead of repeating one the server no longer knows.
 */
async function login(host, { browser = true, path, say = console.error } = {}) {
    const id = await clientId(host, path);
    const { verifier, challenge } = pkce();
    const state = randomBytes(16).toString('base64url');
    const server = createServer();

    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));

    const redirectUri = `http://127.0.0.1:${server.address().port}/callback`;
    const url = authorizeUrl(host, { clientId: id, redirectUri, challenge, state });

    say(browser ? 'Opening Skedlark in your browser. If it doesn’t open, go to:' : 'Open this address in your browser to sign in:');
    say(`\n  ${url}\n`);

    if (browser) {
        openBrowser(url);
    }

    try {
        const code = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Nobody signed in within five minutes. Run “skedlark auth login” again.')), WAIT_MS);

            server.on('request', (request, response) => {
                const query = new URL(request.url, redirectUri);

                if (query.pathname !== '/callback' || query.searchParams.get('state') !== state) {
                    response.writeHead(404).end();

                    return;
                }

                clearTimeout(timer);
                const answer = query.searchParams.get('code');
                response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(answer ? 'You’re signed in. You can close this tab and go back to your terminal.' : 'Sign-in was cancelled. You can close this tab.'));
                answer ? resolve(answer) : reject(new Error('Sign-in was cancelled.'));
            });
        });
        const signedIn = tokens(await form(host, '/oauth/token', { grant_type: 'authorization_code', client_id: id, redirect_uri: redirectUri, code_verifier: verifier, code }));

        saveSession(host, { client_id: id, ...signedIn }, path);

        return signedIn.access_token;
    } catch (error) {
        if (!session(host, path).access_token) {
            saveSession(host, {}, path);
        }

        throw error;
    } finally {
        server.close();
        server.closeAllConnections();
    }
}

function logout(host, path) {
    const { client_id: id, access_token: token } = session(host, path);

    saveSession(host, id ? { client_id: id } : {}, path);

    return token !== undefined;
}

/**
 * The token to send, renewed first when it has run out. Null when nobody is signed in. When
 * renewing fails because another command renewed at the same moment, its new token is used.
 */
async function accessToken(host, path, fetcher = fetch) {
    const saved = session(host, path);

    if (!saved.access_token) {
        return null;
    }

    if (saved.expires_at - Date.now() > 60_000 || !saved.refresh_token) {
        return saved.access_token;
    }

    let renewed;

    try {
        renewed = tokens(await form(host, '/oauth/token', { grant_type: 'refresh_token', client_id: saved.client_id, refresh_token: saved.refresh_token }, fetcher));
    } catch (error) {
        const current = session(host, path);

        if (current.access_token && current.refresh_token !== saved.refresh_token) {
            return current.access_token;
        }

        throw error;
    }

    saveSession(host, { client_id: saved.client_id, ...renewed }, path);

    return renewed.access_token;
}

export { accessToken, authorizeUrl, login, logout, pkce };
