# SupportPilot

**An AI customer support agent for a small online store, with a human approval step for risky actions.**

SupportPilot reads incoming support tickets, works out what the customer needs, writes the reply and proposes actions on the store: discounts, refunds, replacements, address changes and cancellations. Safe actions run on their own. Risky ones wait in an **Approvals** queue until a manager clicks Approve or Reject. If something is rejected, the agent writes a polite reply offering an alternative.

It runs out of the box in **demo mode** (built-in rules, no API key needed), or with **Anthropic** or any **OpenAI-compatible** API.

![SupportPilot screenshot](docs/screenshot.png)

> _Screenshot placeholder: add `docs/screenshot.png` (the Approvals page makes a good one)._

---

## Features

- **Tickets**: every ticket with its status (New, AI working, Waiting for approval, Resolved), customer, order and age. Filter by status.
- **Ticket detail**: the customer's message, the AI's reasoning in plain words, the reply (draft or sent), each action with its status, and a full timeline.
- **Approvals**: the queue of waiting actions with exact details (customer, order, amount, old vs new address, size change), a live waiting timer, and Approve / Reject buttons. Rejections can carry a note the AI uses when it writes the reply.
- **Activity log**: every event, who or what decided it (AI agent, Policy, Store, Customer or a named manager), and when.
- **New test ticket** button with quick templates, so you can create tickets live during a demo.
- **Dark / light mode**, responsive layout, live updates while the AI works.

## How it works

```
  Customer ticket
        │
        ▼
  ┌──────────────┐    plan: intent, reasoning, reply, proposed actions
  │   AI agent   │ ─────────────────────────────────────────────┐
  │ (LLM or demo)│                                              │
  └──────────────┘                                              ▼
                                                   ┌───────────────────────┐
                                                   │  Approval policy      │  lib/approvals.ts
                                                   │  (plain code, not AI) │
                                                   └───────────────────────┘
                                                      │                 │
                                                 safe │                 │ risky
                                                      ▼                 ▼
                                               run on store     requestApproval()
                                                      │          ticket waits
                                                      │                 │
                                                      │       Manager: Approve / Reject
                                                      │          resolveApproval()
                                                      │          │               │
                                                      │      approved:        rejected:
                                                      │      run on store     never runs
                                                      ▼          ▼               ▼
                                               ┌─────────────────────────────────────┐
                                               │ All decided? Send the reply.        │
                                               │ Anything rejected? AI rewrites the  │
                                               │ reply with a polite alternative.    │
                                               └─────────────────────────────────────┘
                                                                 │
                                                                 ▼
                                                             Resolved
```

### The approval policy

| Action                  | Runs automatically      | Needs a manager                   |
| ----------------------- | ----------------------- | --------------------------------- |
| Send reply              | Always                  |                                   |
| Issue discount code     | Up to ₹200              | Above ₹200                        |
| Issue refund            | Under ₹500              | ₹500 or more                      |
| Send replacement        |                         | Always                            |
| Change delivery address |                         | Always (a common fraud pattern)   |
| Cancel order            |                         | Always                            |

All of this lives in one file, [`lib/approvals.ts`](lib/approvals.ts):

- `checkApprovalPolicy(type, params)`: the rules above, as a pure function.
- `requestApproval(action)`: parks a risky action and puts the ticket in "Waiting for approval".
- `resolveApproval(actionId, decision, decidedBy, note?)`: records the decision, runs the action if approved, then hands the ticket back to the agent.

Managers can decide on the dashboard's **Approvals** page or, with M91 set up, straight from their phone (see below).

### Get a call when the agent needs you (M91)

SupportPilot can ring the store managers' phones whenever an action waits for approval, even on silent, and take the answer right from the phone.

1. Install M91 on each manager's phone: [App Store](https://apps.apple.com/app/id6759090472) · [Google Play](https://play.google.com/store/apps/details?id=com.msg91.m91).
2. Create a channel (for example "SupportPilot") and invite everyone who may approve. Each person must accept the invite, or their phone stays silent.
3. Tap ✈ on the channel, copy the send link and put it in `.env.local` as `M91_SEND_LINK=...`. It is a password: never commit it.
4. Restart the app.

You'll be asked when…

| The agent wants to                     | Urgency                              | Buttons                |
| -------------------------------------- | ------------------------------------ | ---------------------- |
| Refund ₹2,000 or more                  | Urgent: a phone call after 3 minutes | Approve · Reject       |
| Change a delivery address              | Urgent: a phone call after 3 minutes | Approve · Reject       |
| Refund ₹500 to ₹1,999, discount over ₹200, replacement, cancellation | Normal: rings, no call | Approve · Reject |

- **Approve** runs the action and the agent finishes the ticket. **Reject** asks for a short note; the agent uses it to write the customer an alternative.
- The first person to answer decides; everyone else's phone stops. Deciding on the dashboard also stops the phones.
- Until somebody answers, nothing runs. The approval just waits, on the phone and on the dashboard.
- Every ring, answer and failure appears in the Activity log under **M91**.

How it is built: [`lib/m91.ts`](lib/m91.ts) sends and closes alerts; `requestApproval()` rings the phones; `resolveApproval()` closes the alert; [`lib/m91-poller.ts`](lib/m91-poller.ts) (started from [`instrumentation.ts`](instrumentation.ts)) checks waiting approvals every few seconds and applies a phone answer through `resolveApproval()`, exactly like a dashboard click. Approvals live in SQLite and alerts live on M91, so a restart loses nothing; an approval raised while M91 was unreachable is rung later. Without `M91_SEND_LINK` none of this runs.

### Safety by design

- **The AI never decides what is risky.** It only proposes actions; the policy is plain code applied to every proposal.
- **Model output is validated** ([`lib/agent/sanitize.ts`](lib/agent/sanitize.ts)): unknown actions are dropped, refunds are capped at the order total, and order actions need an order.
- **The store double-checks its own rules** ([`lib/store.ts`](lib/store.ts)) even after approval: you can't cancel a shipped order, change the address of a delivered one, or refund more than was paid. If the store refuses, the action is marked Failed and the customer gets an alternative.
- **No double execution**: approvals and ticket processing are claimed atomically, so double clicks or parallel requests can't run an action twice.
- **Prompt injection**: the customer's message is passed as data and the model is told to ignore instructions inside it; and even if it didn't, the policy still applies.

## Quick start

Requires **Node.js 20+**.

```bash
npm install
npm run seed     # creates data/supportpilot.db with 8 demo tickets
npm run dev      # http://localhost:3000
```

Then click **Run AI on 8 new tickets** and open **Approvals**.

> The database is created and seeded automatically on first run too, so `npm run seed` is mainly for resetting. You can also reset from the sidebar (**Reset demo data**).

For a production build: `npm run build && npm start`.

### The demo tickets

| Ticket | Situation                     | What the agent does                                    |
| ------ | ----------------------------- | ------------------------------------------------------ |
| T-1001 | Dinner set arrived cracked    | Replacement → **needs approval**                       |
| T-1002 | Kurta is 3 days late          | ₹150 discount code → runs automatically, resolved      |
| T-1003 | Dress too tight, wants an L   | Replacement in size L → **needs approval**             |
| T-1004 | Wants a full ₹1,749 refund    | Refund → **needs approval** (₹500 or more)             |
| T-1005 | Angry, third late order       | ₹149 shipping refund + ₹200 code → automatic, resolved |
| T-1006 | Moved, new delivery address   | Address change → **needs approval** (old vs new shown) |
| T-1007 | Ordered by mistake, cancel    | Cancellation → **needs approval**                      |
| T-1008 | Ships to Sri Lanka? Pre-washed? | Answers from store policy, resolved                  |

## Demo mode

With no API key set, SupportPilot uses simple built-in rules ([`lib/agent/demo.ts`](lib/agent/demo.ts)) that recognise the common ticket types (damaged, late, wrong size, refund, angry, address change, cancellation, general question) and write sensible replies. It goes through exactly the same policy, approval and store code as the real AI, so the whole flow can be tried without a key.

If an LLM call fails (bad key, network, rate limit), the agent logs the error in the activity log and falls back to the demo rules for that ticket.

## Environment variables

Copy `.env.example` to `.env.local` and fill in what you need. Never commit real keys (`.env*` files are git-ignored).

| Variable            | Default                         | Description                                                                 |
| ------------------- | ------------------------------- | --------------------------------------------------------------------------- |
| `AI_PROVIDER`       | auto                            | `anthropic`, `openai` or `demo`. Auto: Anthropic key → OpenAI key → demo.   |
| `ANTHROPIC_API_KEY` |                                 | Enables the Anthropic API.                                                  |
| `ANTHROPIC_MODEL`   | `claude-opus-5-5`               | Any Claude model id.                                                        |
| `OPENAI_API_KEY`    |                                 | Enables an OpenAI-compatible API.                                           |
| `OPENAI_BASE_URL`   | `https://api.openai.com/v1`     | Point at OpenRouter, Groq, Together, Ollama, LM Studio, etc.                |
| `OPENAI_MODEL`      | `gpt-4o-mini`                   | Model name for the OpenAI-compatible API.                                   |
| `STORE_NAME`        | `Kapas & Co.`                   | Store name used in replies.                                                 |
| `DATABASE_PATH`     | `data/supportpilot.db`          | SQLite file location.                                                       |
| `M91_SEND_LINK`     |                                 | M91 channel send link: rings managers' phones for approvals. A secret.      |
| `M91_POLL_SECONDS`  | `5`                             | How often to check phones for answers.                                      |

The active engine is shown at the bottom of the sidebar.

**Anthropic notes:** requests use structured JSON output, and for models that support it, server-side refusal fallbacks (`fallbacks: "default"`), so a safety-classifier decline is retried on a fallback model instead of failing the ticket.

## Folder structure

```
supportpilot/
├── app/                      Next.js App Router pages
│   ├── actions.ts            Server actions (run agent, approve/reject, new ticket, reset)
│   ├── layout.tsx            Sidebar, theme, navigation
│   ├── tickets/              Ticket list and ticket detail ([id])
│   ├── approvals/            Approval queue
│   └── activity/             Activity log
├── components/               UI components (badges, buttons, dialogs, timers)
├── lib/
│   ├── approvals.ts          ★ ALL approval logic: policy, requestApproval, resolveApproval
│   ├── agent/
│   │   ├── index.ts          The agent workflow: plan → act or wait → reply
│   │   ├── config.ts         Picks the AI provider from env vars
│   │   ├── llm.ts            Anthropic SDK + OpenAI-compatible clients
│   │   ├── prompt.ts         Prompts, store policy, output schema
│   │   ├── sanitize.ts       Validates and clamps model output
│   │   ├── demo.ts           Demo-mode rules (no API key needed)
│   │   └── context.ts        Loads ticket, customer and order for the agent
│   ├── store.ts              The mock store: refunds, replacements, address, cancel
│   ├── execute.ts            Runs an action on the store and records the result
│   ├── activity.ts           Activity log writer
│   ├── db.ts                 SQLite connection, schema, row mappers
│   ├── seed.ts               Demo customers, orders and tickets
│   ├── queries.ts            Read queries for the pages
│   ├── format.ts             Money, time and label helpers
│   └── types.ts              Shared types
├── scripts/seed.ts           `npm run seed`
├── data/                     SQLite database (git-ignored)
└── .env.example
```

## Tech

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · SQLite via better-sqlite3 · Anthropic TypeScript SDK · Zod

## License

[MIT](LICENSE)
