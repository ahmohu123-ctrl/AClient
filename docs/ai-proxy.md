# The AI proxy the assistant talks to

The panel's conversation logic is local (`packages/oneclient_app/src/ai_setup.rs`): the
questions, the version check against the real list, the summary and the install plan. The
proxy is only consulted for a free-form answer that matches no local branch - `Turn::ask_ai`.

The app holds the URL and an install id. It never holds a provider key: the key lives on the
Worker, and a build that shipped one would be leaking it to everyone who installs.

## Endpoint

`https://aclinte-ai-proxy.aclinte.workers.dev`

| route | what it does |
|---|---|
| `POST /v1/chat` | the chat call |
| `GET /health` | `200 {"ok":true}` - a connection check |
| other methods on `/v1/chat` | `405 {"ok":false,"error":"method_not_allowed"}` |
| any other path | `404 {"ok":false,"error":"not_found"}` |
| `OPTIONS` anywhere | `204` with CORS `*`, headers `content-type, x-install-id`, methods `POST, GET, OPTIONS` |

There is no model-list route.

## Request

Headers: `content-type: application/json` and `x-install-id` (or `install_id` in the body).

`x-install-id` is required and must match `^[A-Za-z0-9._-]{8,64}$` after trimming. No other
auth.

```json
{
  "messages": [{ "role": "user", "content": "..." }],
  "system": "optional, max 4000 chars",
  "temperature": 0.7,
  "max_output_tokens": 1024,
  "model": "optional"
}
```

`messages` is required, at least one with non-empty content. Roles `user`, `assistant` and
`model` are accepted; anything else becomes `user`. The server keeps the last 20 messages and
truncates content at 8000 characters. `max_output_tokens` is clamped to 64..4096, default
1024. `model` is honoured only when it starts with `gemini`.

## Success

`200 {"ok":true,"text":"...","debug":{...}}` - `text` is what gets displayed. `debug` names
the provider that answered; its `usage` shape differs per provider and must not be relied on.

## Errors

All JSON with `ok:false` and `error`:

| status | error | what the app does |
|---|---|---|
| 400 | `bad_json`, `missing_install_id`, `no_messages` | a bug on our side; one plain sentence, no retry |
| 400 | `bad_request` (with `provider`, `detail`) | the provider rejected it; the failover chain stops here on purpose - do not retry |
| 429 | `rate_limited_minute` / `rate_limited_day` (with `retry_after`, which may be absent) | wait `retry_after`, no loop |
| 429 | `quota_exceeded` (with `tried`) | every provider is used up or down; no retry, one plain message |

No streaming: one complete JSON response. Each provider has a 20s internal timeout and the
worst case is ~80s, so the client timeout is 90s and partial text is never shown.

## Client obligations

- **One stable install id per installation**, 8-64 chars of `A-Za-z0-9._-`, stored and reused
  forever. Quota is 6 requests a minute and 60 a day per id.
- `rate_limited_*`: wait `retry_after`, once. `quota_exceeded`: no retry, one message.
  Network error or 5xx: one extra attempt with backoff.
- One request per player message; never send the same request twice.
- The app holds only the URL and the install id.
