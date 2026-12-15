# n8n-nodes-clienzo

This is an n8n community node package for [Clienzo](https://clienzo.co). It lets you schedule and publish social media posts, copy media into your Clienzo library, work with comments from the Clienzo inbox, and start workflows when a post is published, fails or is scheduled.

It contains:

- **Clienzo**: an action node for posts, media, comments, connected accounts and businesses.
- **Clienzo Trigger**: a trigger node that starts a workflow on Clienzo webhook events.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

- [Installation](#installation)
- [Credentials](#credentials)
- [Operations](#operations)
- [Trigger events](#trigger-events)
- [Examples](#examples)
- [Compatibility](#compatibility)
- [Resources](#resources)

## Installation

Clienzo is a verified community node. In the n8n nodes panel, search for **Clienzo** and install it from there.

On a self-hosted instance you can also open **Settings**, then **Community nodes**, select **Install**, and enter `n8n-nodes-clienzo`.

See the n8n [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) for other ways to install, such as with npm on a self-hosted instance.

## Credentials

The nodes use a Clienzo API key.

1. Sign in at [app.clienzo.co](https://app.clienzo.co) and open the [API Keys page](https://app.clienzo.co/api-keys).
2. Create a key. Each key is made for one business, so give each client's automation its own key. Pick the scopes the workflow needs (see below).
3. Copy the key (it starts with `czk_live_`). It is shown only once.
4. In n8n, create a **Clienzo API** credential and paste the key into **API Key**. Leave **Base URL** as `https://api.clienzo.co`.

n8n checks the key by calling `GET /v1/me`.

### Scopes

| Scope | Needed for |
| --- | --- |
| `posts:read` | Post: Get, Get Many |
| `posts:write` | Post: Create, Delete, Retry Failed Accounts |
| `media:write` | Media: Upload From URL, and any post whose media URLs come from outside your Clienzo media library |
| `connections:read` | Account: Get Many, and the account picker in Post: Create |
| `comments:read` | Comment: Get, Get Many, Sync |
| `comments:write` | Comment: Reply, Set Status |
| `webhooks:manage` | The Clienzo Trigger node. A new key does not get this scope unless you pick it. |

## Operations

Every operation except Business: Get Many acts for one business, picked from a list or given by ID with an expression.

### Post

- **Create**: create a post to one or more connected accounts.
  - **Accounts**: pick accounts from the list, or choose **All Accounts** (every active account that can take the post; Pinterest and TikTok are never included).
  - **Text** and **Media URLs** (separated by commas or new lines).
  - **Schedule**: **Save as Draft** (the default, so a test run never publishes), **Publish Now**, or **At a Date and Time**. A time picked without a timezone is read in the workflow's timezone.
  - **Additional Fields**: post type (auto, text, image, video, article), cover URL, first comment, YouTube title, made for kids, Dailymotion title, category and language, and the article fields (title, body, tags, canonical URL).
  - **Account Settings**: per account, its own caption and media, a Pinterest board ID, Facebook Reel, YouTube privacy, and the TikTok settings (privacy, comments, duet, stitch, promotion disclosure, cover frame). Pinterest accounts need a board ID. TikTok accounts need a privacy choice unless the post is saved as a draft.
  - **Options**: **Dry Run** checks the post and saves nothing. **Idempotency Key** makes a retried request return the first answer instead of creating a second post.
- **Get**: one post, with each account's result, link and measured numbers.
- **Get Many**: posts newest first, filtered by status, with Return All or a limit.
- **Delete**: cancel a post that has not gone out. A published post cannot be deleted through the API.
- **Retry Failed Accounts**: publish a post again to only the accounts it failed on.

### Media

- **Upload From URL**: copy an image or video from an https URL into the business's media library, and use the returned `url` in a post.

### Comment

- **Get Many**: inbox comments newest first, filtered by status (open or done) and a start time.
- **Get**: one comment.
- **Reply**: post a reply on the network. It is public once sent.
- **Set Status**: mark a comment open or done (Clienzo only, nothing is sent to the network).
- **Sync**: ask the networks for new comments now.

### Account

- **Get Many**: the connected social accounts of a business, with their IDs for use in posts.

### Business

- **Get Many**: the businesses this API key can use.

API errors are shown with the message the Clienzo API returns. When a rate limit is hit, the error says how many seconds to wait (`Retry-After`).

## Trigger events

The **Clienzo Trigger** node registers a webhook for one business when the workflow is activated and removes it when the workflow is deactivated. Each request is checked against the `Clienzo-Signature` header (HMAC-SHA256 with the webhook's signing secret), and requests older than five minutes are refused.

Events:

- Post Scheduled (`post.scheduled`)
- Post Published (`post.published`)
- Post Partially Published (`post.partially_published`)
- Post Failed (`post.failed`)
- Account Connection Expired (`connection.expired`)
- Media Copy Failed (`media.ingest_failed`)

The output is the event as Clienzo sends it: `id`, `type`, `createdAt` and `data` (for post events, `data.post` is the post).

Requirements:

- The API key needs the `webhooks:manage` scope.
- Clienzo only sends to an https URL on port 443 at a public address. A local n8n reached through `http://localhost` cannot receive events; use n8n Cloud, a public self-hosted instance, or a tunnel with an https address (and set `WEBHOOK_URL` in n8n).
- Each webhook counts toward your plan's webhook limit.

## Examples

### Save a draft for review from a spreadsheet row

1. A Google Sheets trigger reads a new row with a caption and an image URL.
2. **Clienzo**, Post: Create. Business: Your Business. Accounts: pick the accounts. Text: `{{ $json.caption }}`. Media URLs: `{{ $json.image_url }}`. Schedule: Save as Draft.
3. Review and schedule the draft in the Clienzo app.

### Schedule a post for a set time

Post: Create with Schedule set to **At a Date and Time** and Publish At set to, for example, `{{ $now.plus({ days: 1 }).set({ hour: 9, minute: 0 }) }}`. Turn on **Dry Run** in Options while building the workflow, then turn it off.

### Tell your team when a post fails

1. **Clienzo Trigger**. Business: Your Business. Events: Post Failed, Post Partially Published.
2. A Slack or email node sends `{{ $json.data.post.targets }}` with each account's `status` and `error`.
3. Optionally, **Clienzo**, Post: Retry Failed Accounts with Post ID `{{ $json.data.post.id }}`.

### Triage new comments every hour

1. A Schedule trigger runs every hour.
2. **Clienzo**, Comment: Sync, then Comment: Get Many with Status: Open.
3. Route the comments, and mark handled ones done with Comment: Set Status.

## Compatibility

Built with `@n8n/node-cli` 1.5 for the n8n community node API version 1. Tested in a running n8n instance for n8n's verification review: installed from npm, the credential test, the main operations, and the node as an AI Agent tool.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Clienzo API reference](https://clienzo.co/docs)
- [Clienzo webhooks](https://clienzo.co/docs#webhooks)

## License

[MIT](LICENSE.md)
