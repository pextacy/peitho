# API for marketplaces and agents

A platform can send people to a room and read the answer. No call accepts a limit: people type it only on the Peitho page.

## 1. Send someone to a room with the terms filled in

Link to `/new` with these query fields. All are optional, and the person can change them before opening the room.

| Field | Value |
|---|---|
| `role` | `seller` or `buyer`: the side of the person who opens the link |
| `title` | 3 to 120 characters, no numbers that look like a price |
| `currency` | USD, EUR, GBP, TRY, CHF, CAD, AUD or JPY |
| `unit` | `total`, `hour`, `day` or `month` |
| `mode` | `signal` (overlap or not) or `fair_draw` (also draws a price) |
| `step` | Rounding step for `fair_draw` in whole units, such as `50` or `12.5` |
| `also` | Terms to compare with the price: `start_day`, `work_days` or `start_day,work_days` |
| `platform`, `ref` | Your platform ID and your own label for the deal: up to 64 letters, digits, `.`, `_` or `-`. See section 3 |
| `rate` | `1` for a rate link: the page then tells the visitor to send the invite back to you |

```
https://your-address/new?role=buyer&title=Logo+design&currency=EUR&unit=total&mode=signal&rate=1
```

Never put a limit in the link. Links end up in logs and histories.

## 2. Read one room with the creator's code

The room's creator makes a read-only code under "Let your own AI assistant follow this room" and gives you the room ID and the code.

```
GET /api/rooms/{room_id}/agent-state
Authorization: Bearer {code}
```

```json
{
  "title": "Logo design", "currency": "EUR", "unit": "total", "extras": [],
  "state": "settled", "round": 1,
  "sealed": { "you": false, "them": false },
  "results": [{ "round": 1, "overlap": true, "price": null }]
}
```

- `state` is `open`, `joined`, `ready`, `settled`, `closed` or `expired`. `settled` means overlap; `closed` means three rounds without one.
- `you` is the room's creator. Both seals are deleted when an answer comes back, so both turn `false`.
- `price` is in minor units (`125050` is 1,250.50), or `null`.
- Errors are `{ "error": "bad_code" }` (403), `room_not_found` (404), `slow_down` (429, over 30 reads a minute from one address) and `broker_failed` (502). Poll every 10 seconds or slower.
- A new code replaces the old one.

Call it from your server: the API sends no CORS headers. The MCP server (`npm run mcp`) wraps sections 1 and 2, including rate links.

## 3. Platform keys

The operator makes one on the server: `npm run platform -- add "Name" https://your-webhook`. It prints a public ID, a secret key and a webhook secret. `list` and `remove <id>` manage them, `rotate <id>` replaces a key, and `test <id>` sends a signed `{ "event": "ping" }` to the webhook.

Add `platform=<id>&ref=<your label>` to the link. Before anyone signs in or seals, the page names you and says you can read the room's status and answer. Your key reads only rooms opened that way.

```
GET /api/platform/rooms?ref=order-7      up to 100 rooms, newest first: room_id, ref, state, created_at
GET /api/platform/rooms/{room_id}        same fields as section 2, plus room_id and ref
Authorization: Bearer pk_...
```

`state` in the list is the last one our server saw, and costs nothing to read. Read the single room for the current one. The person who opened a room can delete it, and then it is gone from both calls.

A wrong or removed key gets `bad_key` (401). A room that isn't yours gets `room_not_found` (404). The limit is 120 calls a minute.

### Webhook

Sent once for each round that gets an answer:

```json
{ "event": "room.answered", "room_id": "…", "ref": "order-7", "currency": "EUR", "unit": "total",
  "result": { "round": 1, "overlap": true, "price": null } }
```

Check it before you trust it: `peitho-signature` is the hex HMAC-SHA256 of `{peitho-timestamp}.{raw body}` with your webhook secret. Refuse old timestamps, and ignore a `room_id` and `round` you have already handled, since a retry can arrive twice. Answer with any 2xx within 10 seconds. A failure is retried after 30 seconds, 2 minutes, 10 minutes, 1 hour and 6 hours, then dropped. Redirects are not followed.

The API has no version promise yet.
