import { createRequire } from 'node:module';
import { ApiError, accountsRequest, createPostRequest, deletePostRequest, meRequest, movePostRequest, postRequest, postsRequest, send } from './api.js';
import { DEFAULT_HOST, UsageError, parse } from './args.js';
import { accessToken, login, logout } from './auth.js';

const help = `Skedlark: schedule and send social media posts from the command line.

Usage
  skedlark auth login              Sign in through your browser and pick a workspace
  skedlark auth status             Who is signed in, and to which workspace
  skedlark auth logout             Forget the sign-in on this computer
  skedlark accounts                The connected accounts and their ids
  skedlark posts [--page 2]        The workspace's posts, newest first, 50 a page
  skedlark posts <id>              One post: its status, error and link on each account
  skedlark posts move <id> --at <time>
                                   Move a post that hasn't gone out to a new time
  skedlark posts delete <id>       Cancel a scheduled post, or delete a sent one from its networks
  skedlark post "text" --to 12,15  Send a post now to those account ids

Options for post
  --to <ids>      Account ids, comma-separated or repeated. Each account gets its own post
  --at <time>     Schedule it, like 2026-12-01T09:00:00Z. Without a zone it is your local time.
                  The same goes for posts move
  --media <file>  Attach a photo or video. Repeat for more files
  --idempotency-key <uuid>
                  Send the same post again with the same key and it is made only once

Options for everything
  --json          Print the server's JSON, for scripts
  --host <url>    Another server. Also read from SKEDLARK_HOST. Default ${DEFAULT_HOST}
  --no-browser    With auth login: print the sign-in address to open in a browser on this computer
  -h, --help      This text
  -v, --version   The version

Where no browser can sign in, like a CI job or a server, put an API key from Settings, API keys in
SKEDLARK_API_KEY and skip auth login.

The sign-in is kept in ~/.config/skedlark/config.json (or XDG_CONFIG_HOME, or %APPDATA% on
Windows), readable only by you. Remove this computer's access for good in Skedlark, under
Settings, API keys. A command that fails prints the server's message and exits with 1;
a command typed wrong exits with 2.`;

function table(rows) {
    const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => String(row[column]).length)));

    return rows.map((row) => row.map((cell, column) => String(cell).padEnd(widths[column])).join('  ').trimEnd()).join('\n');
}

function oneLine(text, length = 60) {
    const flat = (text ?? '').replace(/\s+/g, ' ').trim();

    return flat.length > length ? `${flat.slice(0, length - 1)}…` : flat;
}

function postRows(posts) {
    return table([['ID', 'WHEN', 'STATUS', 'NETWORKS', 'TEXT'], ...posts.map((post) => [post.id, post.scheduled_at ?? '', post.status, post.networks.join(',') || '-', oneLine(post.text)])]);
}

/**
 * Said under a post that went through the owner's approval: while it waits, that nothing was sent and where to approve it
 * (the sign-in may only draft posts); once decided, the ids of the posts it made, or the owner's reason for rejecting it.
 */
function approvalNote(post) {
    if (post.status === 'pending_approval') {
        return `\n\nNothing was sent. This sign-in may only draft posts, so the post waits for the workspace owner to approve it${post.approval_url ? `: ${post.approval_url}` : '.'}`;
    }

    if (post.status === 'approved') {
        return `\n\nApproved by the workspace owner.${post.posts?.length ? ` Posts made: ${post.posts.join(', ')}.` : ''}`;
    }

    return post.status === 'rejected' ? `\n\nRejected by the workspace owner. Nothing was sent.${post.reason ? ` Reason: ${post.reason}` : ' No reason was given.'}` : '';
}

function postDetail(post) {
    const accounts = post.accounts.length === 0 ? '' : `\n\n${table([['ACCOUNT', 'NETWORK', 'STATUS', ''], ...post.accounts.map((account) => [account.id, account.network, account.status, account.error ?? account.url ?? ''])])}`;

    return `${postRows([post])}${accounts}${approvalNote(post)}`;
}

/**
 * What `post` prints: the posts it made, and for one that waits for approval, that nothing was sent and where to approve it.
 */
function postCreated(posts) {
    return `${postRows(posts)}${approvalNote(posts.find((post) => post.status === 'pending_approval') ?? {})}`;
}

function who({ data }) {
    return `${data.user.name}${data.user.email ? ` <${data.user.email}>` : ''}, workspace “${data.workspace.name}”. It may: ${data.abilities.join(', ')}.`;
}

/**
 * What to tell the person when a command fails. A sign-in the server no longer accepts (the
 * computer was removed under API keys, or the sign-in ran out) says how to sign in again. With
 * an API key in use, the server's own message about the key stands.
 */
function reason(error, { host, key }) {
    if (error instanceof TypeError) {
        return `Can’t reach ${host}. Check the address and your connection.`;
    }

    if (!key && error instanceof ApiError && (error.status === 401 || error.body?.error === 'invalid_grant')) {
        return 'Your sign-in ended. Run “skedlark auth login”.';
    }

    return error.message;
}

/**
 * Runs one command and returns the exit code: 0 when it worked, 1 when the server or the
 * sign-in refused, 2 when the command was typed wrong.
 */
async function run(argv, { env = process.env, out = console.log, err = console.error } = {}) {
    let input;

    try {
        input = parse(argv, env);
    } catch (error) {
        if (!(error instanceof UsageError)) {
            throw error;
        }

        err(error.message);

        return 2;
    }

    try {
        await commands[input.command](input, out, err);

        return 0;
    } catch (error) {
        err(reason(error, input));

        if (error instanceof ApiError && error.body?.created?.length) {
            err(`Made before it failed:\n${postRows(error.body.created)}`);
        }

        return 1;
    }
}

async function call(input, request) {
    const token = input.key ?? (await accessToken(input.host));

    if (token === null) {
        throw new Error('You’re not signed in. Run “skedlark auth login”.');
    }

    return send(input.host, token, request);
}

const commands = {
    help: (input, out) => out(help),
    version: (input, out) => out(createRequire(import.meta.url)('../package.json').version),
    'auth login': async (input, out, err) => {
        const token = await login(input.host, { browser: input.browser, say: err });

        try {
            const me = await send(input.host, token, meRequest());
            out(input.json ? JSON.stringify(me, null, 2) : `Signed in as ${who(me)}`);
        } catch (error) {
            if (!(error instanceof ApiError)) {
                throw error;
            }

            out(`Signed in. ${error.message}`);
        }
    },
    'auth logout': (input, out) => out(logout(input.host) ? 'Signed out on this computer.' : 'Nobody was signed in.'),
    'auth status': async (input, out) => {
        const me = await call(input, meRequest());
        out(input.json ? JSON.stringify(me, null, 2) : `Signed in to ${input.host} as ${who(me)}`);
    },
    accounts: async (input, out) => {
        const body = await call(input, accountsRequest());

        if (input.json) {
            return out(JSON.stringify(body, null, 2));
        }

        out(body.data.length === 0 ? 'No accounts are connected yet. Connect one in Skedlark.' : table([['ID', 'NETWORK', 'NAME', ''], ...body.data.map((account) => [account.id, account.network, account.name, account.needs_reconnect ? 'needs reconnecting' : ''])]));
    },
    posts: async (input, out) => {
        const body = await call(input, postsRequest(input.page));

        if (input.json) {
            return out(JSON.stringify(body, null, 2));
        }

        out(body.data.length === 0 ? 'No posts here.' : postRows(body.data));

        if (body.next_page) {
            out(`\nMore: skedlark posts --page ${body.next_page}`);
        }
    },
    'posts show': async (input, out) => {
        const body = await call(input, postRequest(input.id));

        out(input.json ? JSON.stringify(body, null, 2) : postDetail(body.data));
    },
    'posts move': async (input, out) => {
        const body = await call(input, movePostRequest(input.id, input.at));

        out(input.json ? JSON.stringify(body, null, 2) : `Moved to ${body.data.scheduled_at}.`);
    },
    'posts delete': async (input, out) => {
        await call(input, deletePostRequest(input.id));

        if (!input.json) {
            out('Deleted.');
        }
    },
    post: async (input, out) => {
        const body = await call(input, await createPostRequest(input));

        out(input.json ? JSON.stringify(body, null, 2) : postCreated(body.data));
    },
};

export { postCreated, postDetail, reason, run };
