import { parseArgs } from 'node:util';

const DEFAULT_HOST = 'https://app.skedlark.com';

const options = {
    host: { type: 'string' },
    json: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    version: { type: 'boolean', short: 'v' },
    page: { type: 'string' },
    to: { type: 'string', multiple: true },
    at: { type: 'string' },
    media: { type: 'string', multiple: true },
    'idempotency-key': { type: 'string' },
    'no-browser': { type: 'boolean' },
};

class UsageError extends Error {}

/**
 * Turns the words after `skedlark` into a command and its settings. Anything a command can't
 * work with is a UsageError whose message says what to type instead.
 */
function parse(argv, env = {}) {
    let parsed;

    try {
        parsed = parseArgs({ args: argv, options, allowPositionals: true });
    } catch (error) {
        throw new UsageError(error.message);
    }

    const { values, positionals } = parsed;
    const [command, ...rest] = positionals;
    const base = { host: host(values.host ?? env.SKEDLARK_HOST ?? DEFAULT_HOST), json: values.json === true, ...(env.SKEDLARK_API_KEY ? { key: env.SKEDLARK_API_KEY } : {}) };

    if (values.version) {
        return { ...base, command: 'version' };
    }

    if (values.help || command === undefined || command === 'help') {
        return { ...base, command: 'help' };
    }

    if (command === 'auth') {
        if (!['login', 'logout', 'status'].includes(rest[0])) {
            throw new UsageError('Use “skedlark auth login”, “skedlark auth logout” or “skedlark auth status”.');
        }

        return { ...base, command: `auth ${rest[0]}`, browser: values['no-browser'] !== true };
    }

    if (command === 'accounts') {
        return { ...base, command };
    }

    if (command === 'posts' && rest.length > 0) {
        const [action, id] = ['delete', 'move'].includes(rest[0]) ? rest : ['show', rest[0]];

        if (rest.length > (action === 'show' ? 1 : 2) || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id ?? '')) {
            throw new UsageError('Use “skedlark posts <id>”, “skedlark posts delete <id>” or “skedlark posts move <id> --at <time>”. “skedlark posts” lists the ids.');
        }

        if (action === 'move' && values.at === undefined) {
            throw new UsageError('Say the new time with --at, like --at 2026-12-01T09:00:00Z.');
        }

        return { ...base, command: `posts ${action}`, id: id.toLowerCase(), ...(action === 'move' ? { at: time(values.at) } : {}) };
    }

    if (command === 'posts') {
        return { ...base, command, page: wholeNumber(values.page ?? '1', '--page takes a page number, like --page 2.') };
    }

    if (command === 'post') {
        const media = values.media ?? [];
        const to = (values.to ?? []).flatMap((ids) => ids.split(',')).filter((id) => id.trim() !== '');

        if (rest.length > 1) {
            throw new UsageError('Put the text in quotes: skedlark post "Hello" --to 12');
        }

        if (rest.length === 0 && media.length === 0) {
            throw new UsageError('Write some text or add a photo or video: skedlark post "Hello" --to 12');
        }

        if (to.length === 0) {
            throw new UsageError('Say which accounts with --to, like --to 12,15. “skedlark accounts” lists their ids.');
        }

        if (values['idempotency-key'] !== undefined && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(values['idempotency-key'])) {
            throw new UsageError('--idempotency-key takes a UUID, like the one “uuidgen” prints.');
        }

        return { ...base, command, retryKey: values['idempotency-key'] ?? null, text: rest[0] ?? null, to: to.map((id) => wholeNumber(id, `“${id}” isn’t an account id. “skedlark accounts” lists them.`)), at: values.at === undefined ? null : time(values.at), media };
    }

    throw new UsageError(`There is no “${command}” command. Run “skedlark --help” to see them.`);
}

function host(value) {
    let url;

    try {
        url = new URL(value);
    } catch {
        throw new UsageError(`“${value}” isn’t a server address. Use one like ${DEFAULT_HOST}.`);
    }

    const isThisComputer = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.hostname.endsWith('.localhost') || url.hostname.endsWith('.test');

    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isThisComputer)) {
        throw new UsageError(`“${value}” has to start with https://, so your sign-in isn’t sent in the clear.`);
    }

    return url.origin;
}

function wholeNumber(value, message) {
    if (!/^[1-9]\d*$/.test(value.trim())) {
        throw new UsageError(message);
    }

    return Number(value);
}

function time(value) {
    const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? `${value.trim()}T00:00` : value);

    if (Number.isNaN(date.getTime())) {
        throw new UsageError(`“${value}” isn’t a time. Use one like 2026-12-01T09:00:00Z.`);
    }

    return date.toISOString();
}

export { DEFAULT_HOST, UsageError, parse };
