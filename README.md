# Airfit

This project uses React, Vite, and Tailwind CSS for the frontend and Express with TypeScript for the backend.

## Step 1 · Project setup

Install Node.js 22.12 or later and npm. From the project directory:

```sh
npm ci
npm run build
```

Run `npm run dev:api` and `npm run dev:web` in separate terminals. Open the URL printed by Vite, usually `http://localhost:5173`. The API defaults to port 4000. Vite forwards `/api` requests to Express during development.

```sh
curl http://localhost:4000/api/health
```

After building, run `npm start` to serve the website and API together at `http://localhost:4000`. Set `PORT` in the process environment to use a different API port. If you change the development API port, also update the proxy target in `web/vite.config.ts`.

## Step 2 · PostgreSQL and Prisma

1. Create an empty PostgreSQL database for development. Use a dedicated development user with access to that database. Prisma's `migrate dev` also needs access to a shadow database when creating migrations.
2. Copy `backend/.env.example` to `backend/.env` and replace `DATABASE_URL` with your PostgreSQL connection string. For a managed database, use the connection settings supplied by your provider.
3. Apply the checked-in migration. For schema changes during development, use `npm run db:migrate` and commit the resulting SQL migration.

```sh
npm ci
npm run db:deploy
```

4. To load demonstration data, set `DEMO_SEED_PASSWORD` in `backend/.env` to a private development password of at least 12 characters and no more than 72 bytes, then run:

```sh
npm run db:seed
```

The seed creates one admin (`+12025550100`), three sample members (`+12025550101` through `+12025550103`), monthly, quarterly and annual plans, and example bills with one cash receipt. It preserves existing demo rows when rerun. The sample phone numbers are for database testing.

The schema stores billing dates as date-only values and fees as integer paise. Each issued bill retains its own plan and price. The database enforces unique phones, billing periods within each membership, receipt numbers, gateway payment and order references, and notification deduplication keys.

For production, provide `DATABASE_URL` through the host's settings and run `npm run db:deploy` before releasing the app. Provision the real admin separately from the demo seed.

## Step 3 · Member email sign-in

1. Complete Step 2. Set `APP_ORIGIN` in `backend/.env` to the exact browser origin (for example `http://localhost:5173` in Vite development or `http://localhost:4000` when Express serves the built site locally).
2. Generate a random secret with the command below and put the result in `AUTH_SECRET` in `backend/.env`. Keep it private.
3. Set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in `backend/.env` to enable member activation and password reset codes. Use a sender address on a domain verified in Resend. [Resend domain setup](https://resend.com/docs/dashboard/domains/introduction)
4. Sign in at `/admin/login` with the demo admin phone and the password used for the seed. Create a test member with a unique, registered email address. The member opens `/member/login`, requests a code, and enters it to sign in.
5. Provision the production admin separately. Admins sign in with their phone number and password at `/admin/login`.

```sh
node -p "require('node:crypto').randomBytes(32).toString('hex')"
npm run db:deploy
npm run build
```

Sign-in codes are single-use and expire after 10 minutes. Members need a unique email address on file. If existing profiles share an address, the gym must give each member a separate address and save their profiles before they can sign in. The API currently applies per-IP request limits in the running Express instance, plus database-backed verification attempts and resend cooldowns for individual accounts. Configure a validated proxy strategy and shared IP rate limiting if the service is scaled across processes. Set `NODE_ENV=production` and use the HTTPS browser origin on your host.

To provision a standalone admin, provide `ADMIN_BOOTSTRAP_PHONE` in international format and `ADMIN_BOOTSTRAP_PASSWORD` as temporary secrets, then run `npm run auth:create-admin --workspace api` from the project root. The operator is responsible for verifying that the intended administrator controls the supplied number. This command creates a new account and cannot overwrite an existing account.


## Step 4 · Dashboards and member management

- Sign in as an admin to use **Overview**, **Members**, and **Fee plans**. The member list supports name or phone search, sorting, pagination, and archived records.
- Create a fee plan, add a member with that plan, then open the member record to email an activation code. Disabling sign-in or changing the login email revokes active sessions and unused codes.
- An admitted member's first bill is due on admission. Assigning a different plan to a billed membership schedules it for the next renewal. Future admissions can be edited until their first bill is issued. The daily job issues subsequent bills.
- Archive members with billing history to stop future renewals while preserving financial records. Records with no issued bills may be deleted.
- The member dashboard shows the signed-in member's profile, plan, next renewal, oldest unpaid bill and paginated bills and payment history. The overview counts members who made a payment in the current Kolkata calendar month and lists due and overdue bills in date order.

## Step 5 · Billing, manual payments and receipts

- From **Overview**, select **Generate due bills**, or run `npm run billing:run` from the project root. The command issues missing periods, including overdue ones, and applies scheduled plan changes at renewal. It is safe to rerun. An operating-system or hosting scheduler can call the same command daily.
- Select **Record payment** beside an open bill on the overview or on the member’s record. Choose cash or bank transfer and enter the received date. The app records the full outstanding balance. Each successful payment creates a unique receipt.
- Admins can open receipts from the member record. Members can access receipts from their own payment history. **Download** saves a printable HTML receipt. From **View receipt**, use your browser’s print menu to save a PDF.

## Daily reminders and notification center

Apply migrations and run `npm run reminders:run` to generate due bills and check for reminders. Members receive a notification three days before a scheduled or issued bill is due and again on the due date while it is open. Admins get one daily digest when open bills are due. Both roles see their own unread count and notification history.

Set `REMINDER_DAYS` to 1–30 to change the reminder lead time. Set `REMINDER_CRON_ENABLED=true` in one always-running API process for the built-in 9:00 a.m. Asia/Kolkata job, or leave it false and have an external scheduler run `npm run reminders:run` daily (03:30 UTC for 09:00 IST). Retry a failed job with the same command. Unique database keys prevent duplicate notifications and billing periods. Review the `JobRun` records for execution status.

## Deploy to Vercel with Neon

Import this repository as a Vercel Express project using the repository root. Set the production environment variables in Vercel:

- `DATABASE_URL` is the pooled Neon connection string. `DIRECT_DATABASE_URL` is the direct connection string for Prisma migrations.
- `AUTH_SECRET` is a random 32-byte value encoded as 64 hex characters. `CRON_SECRET` is a separate random secret used by Vercel Cron.
- The application uses the Vercel production domain as its origin. Set `APP_ORIGIN` to the exact HTTPS origin if you use a different canonical domain.
- Set `RESEND_API_KEY` as a sensitive production variable and set `RESEND_FROM_EMAIL` to a sender address on your verified Resend domain.

The Vercel build applies checked-in migrations and serves the React site with the Express API on the same origin. The protected Vercel cron runs daily at 03:30 UTC (09:00 IST). `/api/health` checks the web process, and `/api/ready` checks PostgreSQL and the migrated schema. Provision the first admin with `npm run auth:create-admin --workspace api` using the direct Neon connection and temporary admin settings. Keep demo seeds for local development.

### Create the first admin in the browser

Generate a private setup token with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
Add the result as a sensitive `ADMIN_SETUP_TOKEN` variable in Vercel Production and redeploy the current release.
Open `/admin/setup`, enter the token and the mobile number and password you want to use for admin sign-in. The setup route closes after the first admin is created. Remove the environment variable and redeploy after setup.

### Recover an existing admin account

To replace the existing admin mobile and password using a private browser form, generate a random 32-byte hex token, set `ADMIN_RECOVERY_TOKEN` as a sensitive Production environment variable, and deploy the current build. Open `/admin/recover` and enter the token, the new mobile number and new password. The form updates the single existing admin account without deleting financial history, revokes prior sessions, and records token use so that token cannot be reused. Remove `ADMIN_RECOVERY_TOKEN` from Production and redeploy immediately after recovery. If there is more than one admin, recovery is blocked pending operator review. Never share the token or password in a public issue or chat.

If the existing admin password is lost, a database operator can reset that account using its exact registered mobile number. This requires private database access; the public first-admin setup page cannot reset an account. On a trusted machine, set `DATABASE_URL` to the production database and set `ADMIN_RESET_PHONE` and a new `ADMIN_RESET_PASSWORD` in the process environment, then run `npm run auth:reset-admin --workspace api`. The command changes only an active admin with that exact number, revokes its sessions, and writes an audit entry. Keep the password out of chat, shell history, source control, and logs; unset the temporary variables afterward. If the registered number is unknown, identify the admin through a trusted database operator before running the command.

## Airfit payment workflow (new, requires migration)

The `20261212000100_airfit_payment_proofs` migration adds gym payment settings and private payment submissions. Apply migrations to a backed-up staging database before production.

An admin configures the gym payee name, UPI ID and optional bank-linked payment mobile under **Payments**. The member dashboard displays a UPI QR generated from that address. A member submits the amount and UPI reference with an optional PNG/JPEG screenshot under 1 MB. Submissions remain pending and never change the bill balance. The admin checks the incoming money in the gym bank/UPI app, opens **Payments**, and confirms or rejects each submission. Confirming a reference once creates a payment and receipt, reduces the bill balance and updates both dashboards on refresh. The same transaction reference cannot be recorded twice for offline UPI. Cash and bank payments remain available through the admin's **Record payment** form, now with partial amounts.

Member screenshots are stored privately in the database and can only be downloaded by an admin. For a larger gym, move screenshot bytes into private object storage with retention controls before scaling this feature. Live payment-gateway confirmation is not enabled.

## Google sign-in for members

Create a **Web application** OAuth client in Google Cloud with `https://dieter-umber.vercel.app` (or your own canonical HTTPS site origin) under **Authorized JavaScript origins**. Add its client ID as `GOOGLE_CLIENT_ID` in Vercel Production and redeploy. No Google client secret or redirect URI is used for this Google Identity Services button. For local development, also authorize `http://localhost:5173` and set the same client ID in `backend/.env`.

The `20261212000200_google_signin` migration stores the Google account's immutable subject on the member's existing user record. The backend verifies Google's ID token signature, issuer, audience, verified email and one-time nonce. Google sign-in never creates a new member or grants admin access. The email must match the admin's unique login email and the account must be active. Gmail and verified Google Workspace addresses can link during first Google sign-in. Members using other email domains first sign in with their password after email-code activation, then use **Google sign-in** on their dashboard to connect their Google account. If an admin changes the member's login email, the Google link and existing sessions are revoked.
