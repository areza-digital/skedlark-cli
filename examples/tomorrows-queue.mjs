// What is scheduled for tomorrow (your local day), straight from the REST API.
//   SKEDLARK_API_KEY=skl_your_key node examples/tomorrows-queue.mjs
// The key needs "Read posts". Make one in the app under API, then API keys.
const host = process.env.SKEDLARK_HOST ?? 'https://app.skedlark.com';
const key = process.env.SKEDLARK_API_KEY;

if (!key) {
    console.error('Set SKEDLARK_API_KEY to an API key with Read posts.');
    process.exit(2);
}

const start = new Date();
start.setDate(start.getDate() + 1);
start.setHours(0, 0, 0, 0);
const end = new Date(start);
end.setDate(end.getDate() + 1);

const queue = [];

// shortcut: gives up after 20 pages (1,000 posts); a workspace with more future posts than that needs a smarter stop.
for (let page = 1, more = true; more && page <= 20; page++) {
    const response = await fetch(`${host}/api/v1/posts?page=${page}`, { headers: { Accept: 'application/json', Authorization: `Bearer ${key}` } });
    const body = await response.json().catch(() => null);

    if (!response.ok) {
        console.error(body?.message ?? `The server answered ${response.status}.`);
        process.exit(1);
    }

    const times = body.data.filter((post) => post.scheduled_at).map((post) => new Date(post.scheduled_at));

    queue.push(...body.data.filter((post) => post.scheduled_at && new Date(post.scheduled_at) >= start && new Date(post.scheduled_at) < end));
    // Posts come newest first, so once a page has nothing from tomorrow on, older pages have nothing either.
    more = body.next_page !== null && times.some((time) => time >= start);
}

queue.sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at));

if (queue.length === 0) {
    console.log(`Nothing is scheduled for ${start.toDateString()}.`);
}

for (const post of queue) {
    const time = new Date(post.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    console.log(`${time}  ${post.networks.join(',').padEnd(12)}  ${post.text.replace(/\s+/g, ' ').slice(0, 60)}`);
}
