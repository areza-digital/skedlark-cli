// Show every failed post and why, using the skedlark command's --json output.
//   node examples/failed-posts.mjs
// Run `skedlark auth login` first, or set SKEDLARK_API_KEY.
import { execFileSync } from 'node:child_process';

const skedlark = (...args) => JSON.parse(execFileSync(process.env.SKEDLARK_BIN ?? 'skedlark', [...args, '--json'], { encoding: 'utf8' }));

// Only the newest 50 posts: add --page 2, 3, ... for older ones.
const failed = skedlark('posts').data.filter((post) => post.status === 'failed');

if (failed.length === 0) {
    console.log('No failed posts in the latest 50.');
}

for (const { id } of failed) {
    const { data: post } = skedlark('posts', id);

    console.log(`${post.id}  ${post.text}`);

    for (const account of post.accounts.filter((account) => account.status === 'failed')) {
        console.log(`  account ${account.id} (${account.network}): ${account.error ?? 'no reason given'}`);
    }
}
