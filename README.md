<div align="center">

# RoamCut

**Roam somewhere. Cut the film.**

A travel, filming and bill-splitting app, with a console for the business behind it.

[![Checks](https://github.com/ajay-1111/RoamCut/actions/workflows/checks.yml/badge.svg?branch=Dev)](https://github.com/ajay-1111/RoamCut/actions/workflows/checks.yml)
![Next.js 15](https://img.shields.io/badge/Next.js-15-3a271d)
![Expo 58](https://img.shields.io/badge/Expo-58-6b4a36)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-8a6446)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3a271d)

![Four phone screens: sign in, home, splitting a bill and family controls](docs/screenshots/phone.png)

</div>

*Screenshots use sample data.*

## What works today

| Area | What you can do |
| --- | --- |
| **Phone app** | Sign up, set your age, link a child, split a bill in any of three currencies, read and confirm messages, report a problem |
| **Console** | Sign in by role, see live totals, open incidents and waiting partners, and switch providers |
| **Python API** | Split bills, write film scripts from credited sources, and test or change providers |
| **Database** | 24 tables, each with its own access rules, plus an audit log nobody can edit |

**Being built next:** camera, live map, outfits, brand deals, payment links, and the full support,
payroll and partner screens. The API can already write scripts; the camera screen that uses it
comes next.

![The console overview](docs/screenshots/console.png)

## How it fits together

```mermaid
flowchart LR
  phone["Phone app<br/>Expo"] --> db[("Supabase<br/>sign-in, data, live updates")]
  web["Console<br/>Next.js"] --> db
  web --> api["API<br/>FastAPI"]
  phone -. "camera, next" .-> api
  api --> db
  api --> registry{{"Provider registry"}}
  registry --> pay["Payments"]
  registry --> places["Places"]
  registry --> ai["AI, facts, weather"]
  registry --> more["Files, email, MCP"]
```

| Folder | Contents |
| --- | --- |
| `apps/mobile` | Phone app |
| `apps/web` | Console |
| `apps/api` | Python backend |
| `packages/shared` | `SharedTools` and the colour palette, used by both apps |
| `packages/database` | Migrations, access tests and generated types |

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

## Run it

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

The console opens at http://localhost:3000.

## Ages and privacy

| Age | Account |
| --- | --- |
| Under 16 | Needs a linked parent or guardian. Location starts off. No payments or live map posts |
| 16 and 17 | Own account, private clips, no live map posts |
| 18 and over | Everything |

The database enforces these rules, not just the screens. Live map posts are anonymous and delayed
by 30 minutes unless the author chooses otherwise. Ages are self-declared for now.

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

- Choose an age-check provider.
- Move Open-Meteo to its commercial address; the free one is for non-commercial use.
- Confirm that Google's terms allow each use of Places data. RoamCut stores only place IDs and
  sends no Places data to the AI.
- Turn on `security.require_mfa_for_staff` once staff can enrol.

---

<div align="center">

Written, designed and developed by **Ajay Reddy Gopu**

</div>
