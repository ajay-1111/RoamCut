<div align="center">

# RoamCut

**Roam somewhere. Cut the film.**

For travellers, and for small, medium and big content creators: find the spot, film it, split the bill.

[![Checks](https://github.com/ajay-1111/RoamCut/actions/workflows/checks.yml/badge.svg?branch=Dev)](https://github.com/ajay-1111/RoamCut/actions/workflows/checks.yml)
![Next.js 15](https://img.shields.io/badge/Next.js-15-5a392b)
![Expo 58](https://img.shields.io/badge/Expo-58-b93a32)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-1f5fbf)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-2f8fd8)

![Five phone screens: home, the live map, the film maker, your studio and splitting a bill](docs/screenshots/phone.png)

</div>

*Screenshots use sample data.*

## What it does

**On the phone**

| Area | What you can do |
| --- | --- |
| **Film** | Spot a landmark and get a short script from credited facts, a framing tip and the light right now. Trim, caption, add one of RoamCut's own beats and cut in time |
| **Films made for you** | Pick a type, such as history, promotion or review, and name a place or share your pictures. AI writes a hook and script from checked facts, picks free photos, makes the thumbnail and builds the film |
| **A research team** | A scout plans the search, a picture editor picks the sharpest photos, a writer tells the story and a separate checker reads it against its sources. Gemini and Claude both work here, and one key is enough |
| **Real sources on screen** | Paragraphs from Wikipedia and open university research appear as torn paper, copied word for word, with a highlighter that follows the voice |
| **Six styles** | Documentary paper cut-outs joined by red thread, romance, funny, travel, science and cinema. Subjects are cut out of real photos, headings and stamps land with the voice, and thumbnails are 4K |
| **Eighteen moods** | Bold history, a news desk, true crime, romance, promotion, comedy, sport and more. A mood sets the writing, the way the voice acts, the music and the pace together, and is chosen to suit the subject |
| **Clear consent** | Nobody signs up before reading and agreeing to the terms, and each agreement is kept with its version and time. Location, camera and photos are explained before the phone asks, and saying no never blocks a film. Every film says it was made by AI, with a way to reach support |
| **Photos from where you are** | With your permission, finds the places around you and free photos taken within a kilometre. Your position is only ever kept to the nearest street |
| **Change it in words** | Say what you want, such as “start with the sunset”, and the AI editor changes only that, under the same fact checks. Every version is kept, so you can go back |
| **Your phone keeps your films** | Only the finished film stays, in a RoamCut folder on the phone. Once it is saved, every picture, clip and working copy behind it is deleted from the phone and the server. Anything unfinished goes after 7 days. Your own photo library is never touched |
| **A voice that never stops** | Scenes last exactly as long as their words, with a quarter of a second to breathe. Silence is trimmed from every recording, and the music stays steady underneath |
| **Real photos first** | Sharp, real photographs fill the screen. Paintings and paper cut-outs are rare, and computer-made pictures are left out |
| **Reels and vlogs** | Join clips and photos into a 1-minute reel or a 7-minute vlog. Google voices read your script, one narrator or a whole cast, in 10 languages |
| **Live map** | See clips that vanish after 12 hours and passes from places nearby. Posts start anonymous and 30 minutes late |
| **Creators** | Keep scripts and clips in a studio, share a media kit with checked YouTube and Instagram numbers, apply for paid deals, and check a contract for costly clauses |
| **Bills** | Scan a receipt, convert the currency, split it, and send each friend a payment link |
| **Packing** | Photograph clothes and get outfits matched to the forecast |
| **Family** | Link a child, choose what they can use, and see what they see |
| **Safety** | Two-step sign-in, live alerts, and pop-ups for messages that must be confirmed |

**On the web**

| Area | What you can do |
| --- | --- |
| **Executive** | Income, users, AI spend and margin, approvals, roles, prices, settings, audit log, CSV download |
| **Support** | A queue sorted by urgency, private notes, and updates people confirm they have read |
| **HR and payroll** | Hours, overtime, pay runs that a person checks before issue, and payslip PDFs |
| **Partners** | Passes and creator briefs, door scanning, results from map to door, and creator payments |
| **Everyone** | Plans, two-step sign-in, payment links and media kits |

### Plans

Every price and limit is one setting, `plans.matrix`, which an administrator can change at any time.

| Plan | Price | Reels a month | Vlogs a month |
| --- | --- | --- | --- |
| Free | £0 | 3, up to 15 seconds | None |
| Trip Pass | £2.99 for 14 days | 5, up to 1 minute | 1, up to 3 minutes |
| Starter | £1.99 a month | 5, up to 30 seconds | None |
| Creator | £4.99 a month | 10, up to 1 minute | 1, up to 4 minutes |
| Studio | £8.99 a month | 15, up to 1 minute | 2, up to 7 minutes |

Each plan also includes films that AI writes for you: 3 a month on Free, 10 on Starter and Trip Pass,
20 on Creator and 30 on Studio. Everyone can preview the first 10 seconds of any film for free. Members
can add five reels for £1.49 or a vlog for 99p. A year costs ten months, and changes to a finished film
are free twice.

The database has 42 tables, each with its own access rules, plus an audit log nobody can edit.

![The console overview](docs/screenshots/console.png)

## How it fits together

```mermaid
flowchart LR
  phone["Phone app<br/>Expo"] --> db[("Supabase<br/>sign-in, data, live updates")]
  web["Console<br/>Next.js"] --> db
  web --> api["API<br/>FastAPI"]
  phone --> api
  api --> db
  api --> registry{{"Provider registry"}}
  registry --> pay["Payments and exchange rates"]
  registry --> places["Places, facts, weather"]
  registry --> ai["AI and video"]
  registry --> more["Files, email, push, MCP"]
```

| Folder | Contents |
| --- | --- |
| `apps/mobile` | Phone app |
| `apps/web` | Console |
| `apps/api` | Python backend |
| `packages/shared` | `SharedTools`, the colours, icons and animated drawings, used by both apps |
| `packages/database` | Migrations, access tests, generated types and the demo |

## Changing a provider

Business logic never names a company. It asks the registry for a job, such as "payments", and
[`providers.toml`](apps/api/src/roamcut_api/config/providers.toml) says who does it.

- **Switch** on the Connections screen. RoamCut tests the new provider first, and nothing changes
  if the test fails. No release is needed.
- **Add** a provider by writing one class in `apps/api/src/roamcut_api/providers` and listing it
  in `providers.toml`.
- **Keys** live in environment variables. They are never stored in the file or shown on screen.
- Payments never move to the backup on their own, because the customer could be charged twice.

![The Connections screen on a computer and a phone](docs/screenshots/connections.png)

## Try the demo

No accounts or keys needed. The demo runs the real database rules on your computer, with invented
people, and forgets everything when you stop it. You need Node 22 or later and
[uv](https://docs.astral.sh/uv/).

```sh
npm install
npm run demo
```

In a second terminal, start the API:

```sh
cd apps/api && uv sync
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=demo SUPABASE_SERVICE_ROLE_KEY=demo-service \
  uv run uvicorn roamcut_api.asgi:app
```

In a third, start the console, then open http://localhost:3000:

```sh
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=demo npm run dev:web
```

Every password is `roamcut-demo`.

| Sign in as | To see |
| --- | --- |
| `admin@demo.test` | Everything |
| `support@demo.test` | The support desk |
| `hr@demo.test` | HR and payroll |
| `cafe@demo.test` | A partner business |
| `maya@demo.test`, `tom@demo.test` | A creator and a traveller |
| `teen@demo.test`, `child@demo.test` | Accounts for under 18s and under 16s |

Scripts, receipts, payments and emails need a real key from their provider.

## Run it for real

You need Node 22 or later, [uv](https://docs.astral.sh/uv/) and a Supabase project.

**1. Install and test**

```sh
npm install
npm test
cd apps/api && uv sync && uv run pytest && cd ../..
```

**2. Set up the database**

```sh
cd packages/database
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF
npx supabase db push
cd ../..
```

In the Supabase SQL editor, create the key that encrypts bank and national ID details. Keep a safe
copy: without it, that data cannot be recovered.

```sql
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'pii_key');
```

**3. Add your settings**

```sh
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
cp apps/mobile/.env.example apps/mobile/.env
```

**4. Make yourself the administrator.** Create your login under Authentication in Supabase, then:

```sql
update public.profiles set role = 'SUPER_ADMIN'
where id = (select id from auth.users where email = 'you@example.com');
```

**5. Start everything**, each in its own terminal:

```sh
cd apps/api && uv run --env-file .env uvicorn roamcut_api.asgi:app --reload
npm run dev:web
npm run dev:mobile
```

The console opens at http://localhost:3000. Clip editing needs [FFmpeg](https://ffmpeg.org) where the
API runs. Keep `RUN_JOBS=1` on at least one API server: it makes films, sends
messages and deletes expired clips. On two processor cores, a plain 1-minute reel takes
about 35 seconds and a styled one about 3 and a half minutes. Allow 4 GB of memory. The first styled film
downloads an open cut-out model of about 180 MB.

**6. Take payments.** In Stripe, turn on Connect with Express accounts. Point a webhook at
`https://YOUR-API/v1/webhooks/stripe` for `checkout.session.completed`,
`checkout.session.async_payment_succeeded`, `invoice.paid`, `customer.subscription.deleted` and
`charge.refunded`. Put its signing secret in `STRIPE_WEBHOOK_SECRET`.

## Ages and privacy

| Age | Account |
| --- | --- |
| Under 16 | Needs a linked parent or guardian. Location starts off. No payments, live map posts or AI |
| 16 and 17 | Own account, private clips. No live map posts, card payments or AI |
| 18 and over | Everything |

The database enforces these rules, not just the screens. Live map posts are anonymous and delayed
by 30 minutes unless the author chooses otherwise. Ages are self-declared for now. AI features are
for 18 and over because Google's Gemini terms require it.

## Roles

| Role | Access |
| --- | --- |
| `B2C_USER` | Their own records and public content |
| `B2B_PARTNER` | Also their own business, venues and campaigns |
| `SUPPORT_AGENT` | All incidents; reads profiles, partners and campaigns |
| `HR_FINANCE_MANAGER` | All payroll data, but cannot edit their own |
| `SUPER_ADMIN` | Everything, though the audit log and issued payslips stay locked |

## Branches

`feature/…` → **`Dev`** → **`Test`** → **`Production`**. Every change arrives by pull request and
merges only when all checks pass. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Before launch

**Legal and money**

- Choose an age-check provider. Google's terms also limit Gemini in apps that under 18s are likely to
  use, so get legal advice or switch the AI provider.
- Pay staff through HMRC-recognised payroll software. The tax and National Insurance figures here are
  estimates to check.
- Plans are sold on the web only. Selling them inside the phone app needs Apple and Google billing.
- Review the starting prices and the 10% partner fee in Settings.

**Providers**

- Set `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` or both. With both, one company's model checks the other's.
- Set `PEXELS_API_KEY` (free) for modern photos. Wikimedia, the Met, the Cleveland Museum of Art and NASA
  need no key. `OPENALEX_API_KEY` is optional.
- Set `OPENVERSE_CLIENT_ID` and `OPENVERSE_CLIENT_SECRET` (free), or picture searches stop after a few
  an hour whenever Wikimedia is busy.
- Only public domain, CC0 and CC BY photos are used. CC BY photos carry a small credit on screen, and
  the post text lists them. Keep both.
- Turn on Google's Text-to-Speech API and put its key in `GOOGLE_TTS_API_KEY`. Restrict that key to
  this one API.
- Get a YouTube Data API key, and Meta's approval for Instagram's Business Discovery, for checked
  follower counts. TikTok numbers are typed in, and the page says so.
- Move Open-Meteo to its commercial address; the free one is for non-commercial use.
- Replace the sender address `hello@example.com`, and add an Expo project ID for push messages.
- Confirm that Google's terms allow each use of Places data. RoamCut stores only place IDs and
  sends no Places data to the AI.

**Testing**

- Try it on real phones, a live Supabase project and Stripe test mode. So far it has been tested in
  a browser with simulated providers.
- Turn on `security.require_mfa_for_staff` once staff can enrol. Anyone who switches on two-step
  sign-in already needs their code everywhere, because the database checks it.

---

<div align="center">

Written, designed and developed by **Ajay Reddy Gopu**

</div>
