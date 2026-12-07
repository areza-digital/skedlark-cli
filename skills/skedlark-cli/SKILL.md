---
name: skedlark-cli
description: Schedule and send social media posts with Skedlark, check what is queued or already sent, and move or delete a post. Use when the person wants to post to their social accounts, schedule a post for later, reschedule or cancel one, or see their Skedlark posts and connected accounts.
compatibility: Needs the skedlark command (npm i -g skedlark, Node 20 or newer) signed in, or the Skedlark MCP server at https://app.skedlark.com/mcp.
metadata:
  author: Areza Digital
  version: "0.2.0"
  homepage: https://skedlark.com
---

# Posting with Skedlark

Skedlark publishes to real social networks. A post you send is public and goes out at the time you give it. Nothing holds it back for review, so your check with the person is the safeguard. Never send, move or delete without their clear yes in this conversation.

If nobody is there to answer, for example in a scheduled or background job, do not send. Write the post, show it, and leave it for the person to confirm.

## Which tool you have

- The `skedlark` command: run `skedlark --help`. If it is not found, tell the person to run `npm i -g skedlark`.
- Or the Skedlark MCP tools (`list_accounts`, `create_post` and the rest). They follow the same steps below, with `publish_at` and `idempotency_key` as fields.

## Sign in

Run `skedlark auth status`. If it says nobody is signed in, ask the person to run `skedlark auth login` themselves: it opens a browser where they choose the workspace and what you may do. Do not ask for a password or an API key in the chat. On a server there is no browser: the person sets `SKEDLARK_API_KEY` instead.

## Send or schedule a post

1. Run `skedlark accounts`. Posts go to account ids, not names. Skip any account marked "needs reconnecting" and tell the person it has to be reconnected in the Skedlark app.
2. If the person did not say which accounts, ask. Do not pick for them.
3. Agree on the text. One command sends the same text to every account you give it, each as its own post. If the wording should differ per network, run one command per version.
4. Agree on the time. Leave `--at` out and the post goes out now. To schedule, give a time in the future in ISO 8601 with the person's UTC offset, like `2026-12-10T09:00:00+02:00`. Without an offset the command reads the time as this computer's local time, which may not be theirs. If you do not know their time zone, ask.
5. Say the text, the accounts (names, not just ids) and the time back to the person. Wait for a yes.
6. Make one UUID for this post (`uuidgen`) and send:

   ```bash
   skedlark post "Morning on the lake" --to 12,15 --at 2026-12-10T09:00:00+02:00 --idempotency-key "$KEY"
   ```

   If the command fails or times out, run the same command again with the same key. A post with that key is made only once. Never make a new key to retry: that is how a post goes out twice. A key reused with different text is refused.
7. If one account refuses, the command prints what it made before it failed. Tell the person which accounts got the post and which did not. If they want the failed one tried again, run the same command with the same key: the posts already made are not made twice. Never use a different key.
8. Run `skedlark posts <id>` (the id from step 6) to show how each account got on: its status, the network's own error if it failed, and the link once it is published.

Post statuses are `scheduled`, `publishing`, `published`, `failed`, `sent_to_inbox` (waiting in a TikTok account's drafts, not public yet), and `pending_approval` (made by a sign-in that may only draft posts: nothing was sent, and the workspace owner approves it at the `approval_url` the command prints). `posts show <id>` then prints `approved` with the ids of the posts it made, or `rejected` with the owner's reason.

## Add a photo or video

Add `--media path/to/file` once for each file. Files go up with the post. Which files a network takes, the network decides, and the error says so. Text is optional when a post has media.

## Check posts

`skedlark posts` lists posts, newest first, 50 a page. If it prints `More: skedlark posts --page 2`, go on from there. Add `--json` when you need to read the result in a script.

## Move or delete a post

1. Run `skedlark posts` and show the person which post you mean: its text, time and networks.
2. To move it, agree on the new time and run `skedlark posts move <id> --at <time>`. Only a post that has not gone out can be moved.
3. To cancel or delete, say plainly that it cannot be undone, wait for a yes, then run `skedlark posts delete <id>`. A scheduled post is canceled; a sent one is deleted from its networks. Some networks, Instagram among them, cannot delete from Skedlark: the error says so. Pass it on and do not try another way.

## What the command cannot do

It cannot edit a post's text, connect or remove accounts, change billing, show stats, manage the media library, send Stories or X threads, add a first comment, or set per-network options such as a poll. The MCP server has stats (`get_stats`) and the media library (`list_media`, `upload_media`). For the rest, send the person to https://app.skedlark.com.

If a command fails, tell the person what it printed. Do not work around it by posting to other accounts or changing the text. Exit code 1 means the server or the sign-in refused; 2 means the command was typed wrong.
