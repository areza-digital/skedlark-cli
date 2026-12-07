# Skedlark CLI

Schedule and send social media posts from your terminal, or let your AI agent do it, with [Skedlark](https://skedlark.com).

## Install

You need Node 20 or newer.

```bash
npm i -g skedlark
```

Or run it once without installing:

```bash
bunx skedlark --help
```

## Sign in

You need a Skedlark workspace with at least one social account connected.

**On your own computer.** Run this and a browser page opens. Sign in, pick the workspace, and tick what the command may do. There is no key to copy.

```bash
skedlark auth login
```

**On a server or in a CI job** (no browser). Use an API key instead:

1. In the Skedlark app, open the product menu at the top of the sidebar and choose **API**. (Or go straight to https://app.skedlark.com/developers/keys.)
2. Choose **API keys**, then **Create key**. Only the workspace owner sees this page.
3. Name the key and tick what it may do: **Read accounts**, **Read posts**, **Send posts**.
4. Copy the key. It is shown once.
5. Put it in the `SKEDLARK_API_KEY` environment variable. Commands use it and skip `auth login`.

```bash
export SKEDLARK_API_KEY=skl_your_key
```

If a command answers 402, the workspace has no plan yet. Choose one in the app, in Settings under Billing.

## Try it

**1. See your accounts and their ids**

```bash
skedlark accounts
```

```text
ID  NETWORK   NAME
12  mastodon  @you@mastodon.social
15  bluesky   you.bsky.social
```

**2. Schedule a post to two of them**

```bash
skedlark post "Morning on the lake" --to 12,15 --at 2026-12-10T09:00:00+02:00
```

```text
ID                                    WHEN                       STATUS     NETWORKS  TEXT
0b0b7a0e-4a1e-4c1e-9a53-5a5f0a1b0001  2026-12-10T07:00:00+00:00  scheduled  mastodon  Morning on the lake
0b0b7a0e-4a1e-4c1e-9a53-5a5f0a1b0002  2026-12-10T07:00:00+00:00  scheduled  bluesky   Morning on the lake
```

Each account gets its own post. Leave out `--at` and the post goes out now. Write the time with its UTC offset, as above. Without one, the time is read as your computer's local time.

**3. Check how it went**

```bash
skedlark posts                  # your posts, newest first
skedlark posts 0b0b7a0e-4a1e-4c1e-9a53-5a5f0a1b0001
```

```text
ID                                    WHEN                       STATUS     NETWORKS  TEXT
0b0b7a0e-4a1e-4c1e-9a53-5a5f0a1b0001  2026-12-10T07:00:00+00:00  scheduled  mastodon  Morning on the lake

ACCOUNT  NETWORK   STATUS
12       mastodon  scheduled
```

A post that went out shows its link on that line. A post that failed shows the network's own error.

The ids and names above are made up.

## More you can do

```bash
skedlark posts move <id> --at 2026-12-11T09:00:00+02:00   # move a post that has not gone out
skedlark posts delete <id>                                 # cancel it, or delete a sent one from its networks
skedlark post "Look at this" --to 12 --media photo.jpg     # attach a photo or video (repeat --media for more)
skedlark post "Hello" --to 12 --json                       # the server's JSON, for scripts
skedlark --help                                            # everything else
```

**Sending the same post twice by accident.** If a command times out, you cannot tell whether the post went out. Give the post a key of your own, and send it again with the same key if you need to. A post with that key is made only once.

```bash
KEY=$(uuidgen | tr A-Z a-z)
skedlark post "Hello" --to 12 --idempotency-key "$KEY"
```

Exit codes: 0 when it worked, 1 when the server or the sign-in refused, 2 when the command was typed wrong.

Your sign-in is kept in `~/.config/skedlark/config.json` (or `XDG_CONFIG_HOME`, or `%APPDATA%` on Windows), readable only by you. Signing in registers this computer by name, so you can see it under API keys in the app. Delete it there to sign it out for good.

## Use it from an AI agent

Skedlark runs a hosted MCP server, so an agent can list your accounts and send posts without this command. The address is:

```text
https://app.skedlark.com/mcp
```

You sign in once in a browser and choose the workspace and what the agent may do.

**Claude Code**

```bash
claude mcp add --transport http skedlark https://app.skedlark.com/mcp
```

Then run `/mcp` in Claude Code, choose skedlark, and sign in.

**Claude Desktop (and Claude on the web)**: open Customize, then Connectors, and add a custom connector. Paste the address above, then choose Connect.

**Cursor**: add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in one project), restart Cursor, and sign in when it asks.

```json
{
    "mcpServers": {
        "skedlark": {
            "url": "https://app.skedlark.com/mcp"
        }
    }
}
```

The same files are in [`mcp/`](mcp/). The server has nine tools: `list_accounts`, `list_posts`, `get_post`, `get_stats`, `create_post`, `reschedule_post`, `delete_post`, `list_media` and `upload_media`.

**A skill for your agent.** [`skills/skedlark-cli/SKILL.md`](skills/skedlark-cli/SKILL.md) teaches an agent to check your accounts, agree the text, accounts and time with you, and only then send. It works with this command or with the MCP tools. For Claude Code, copy the folder:

```bash
cp -r skills/skedlark-cli ~/.claude/skills/
```

## What this command cannot do

It sends, lists, moves and deletes posts. It does not show stats, manage the media library, send Stories or X threads, add a first comment, or set per-network options such as a poll. Those are in the REST API, which the app documents at https://app.skedlark.com/developers (sign-in needed); stats and the media library are also in the MCP server. Editing a post's text, connecting or removing social accounts, and billing stay in the app.

## Links

- Skedlark: https://skedlark.com
- Pricing: https://skedlark.com/pricing/
- API and MCP overview: https://skedlark.com/developers/
- Questions: hello@areza.digital

## Develop

```bash
bun test
```

Examples are in [`examples/`](examples/). See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).
