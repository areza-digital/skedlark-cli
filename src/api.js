import { openAsBlob } from 'node:fs';
import { basename } from 'node:path';

class ApiError extends Error {
    constructor(status, body) {
        super(body?.message ?? body?.error_description ?? `The server answered ${status}.`);
        this.status = status;
        this.body = body;
    }
}

function meRequest() {
    return { method: 'GET', path: '/api/v1/me' };
}

function accountsRequest() {
    return { method: 'GET', path: '/api/v1/accounts' };
}

function postsRequest(page = 1) {
    return { method: 'GET', path: page > 1 ? `/api/v1/posts?page=${page}` : '/api/v1/posts' };
}

function postRequest(id) {
    return { method: 'GET', path: `/api/v1/posts/${id}` };
}

function deletePostRequest(id) {
    return { method: 'DELETE', path: `/api/v1/posts/${id}` };
}

function movePostRequest(id, at) {
    return { method: 'PATCH', path: `/api/v1/posts/${id}`, json: { publish_at: at } };
}

/**
 * A new post: JSON when it is only text, multipart when it carries photos or a video.
 */
async function createPostRequest({ text, to, at, media = [], retryKey = null }, open = openAsBlob) {
    if (media.length === 0) {
        return { method: 'POST', path: '/api/v1/posts', json: { text, accounts: to, ...(at ? { publish_at: at } : {}), ...(retryKey ? { idempotency_key: retryKey } : {}) } };
    }

    const form = new FormData();

    if (text) {
        form.append('text', text);
    }

    to.forEach((id) => form.append('accounts[]', String(id)));

    if (at) {
        form.append('publish_at', at);
    }

    if (retryKey) {
        form.append('idempotency_key', retryKey);
    }

    for (const [index, file] of media.entries()) {
        form.append(`media[${index}][file]`, await open(file), basename(file));
    }

    return { method: 'POST', path: '/api/v1/posts', form };
}

/**
 * Sends a request as the signed-in app and returns the body. Anything but a 2xx is an ApiError
 * carrying the server's own message.
 */
async function send(host, token, request, fetcher = fetch) {
    const response = await fetcher(`${host}${request.path}`, {
        method: request.method,
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(request.json ? { 'Content-Type': 'application/json' } : {}) },
        body: request.json ? JSON.stringify(request.json) : request.form,
    });
    const body = await response.json().catch(() => null);

    if (!response.ok) {
        throw new ApiError(response.status, body);
    }

    return body;
}

export { ApiError, accountsRequest, createPostRequest, deletePostRequest, meRequest, movePostRequest, postRequest, postsRequest, send };
