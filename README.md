# DocuSense

Upload a document and have a conversation with it. DocuSense reads PDF, Word, Excel, CSV and text files, and answers your questions about them using Google Gemini.

- Chat with one file, or with up to 5 files together
- Each answer says whether it read the whole document or searched it (RAG), and when it used general knowledge
- View the document beside the chat, on desktop or phone
- Code blocks with a copy button, a dark theme and a changeable profile photo
- Deleting a file removes its chat, its stored copy and its search data

**Contents:** [What you need](#what-you-need) · [Setup](#setup) · [Check that it works](#check-that-it-works) · [Troubleshooting](#troubleshooting)

## What you need

Install these on your computer:

- [Node.js](https://nodejs.org) **22 or newer** (check with `node -v`)
- [Git](https://git-scm.com/downloads) (check with `git --version`)

Create an account with each of these services. Their free tiers are enough to run the app.

| Service | Used for |
|---|---|
| [Kinde](https://kinde.com) | Sign up and sign in |
| [Neon](https://neon.tech) | PostgreSQL database |
| [UploadThing](https://uploadthing.com) | Storing uploaded files |
| [Google AI Studio](https://aistudio.google.com) | Gemini, which writes the answers |
| [Pinecone](https://pinecone.io) | Searching inside large documents |

DocuSense is free to use. Optional donations are made by UPI and are not needed to run the app. See [Donations](#donations).

## Setup

Follow the steps in order. Run all commands in a terminal, inside the project folder.

### Step 1. Download the project and install it

```bash
git clone https://github.com/agreemsxv0v/DocuSense.git
cd DocuSense
npm ci --legacy-peer-deps
```

`--legacy-peer-deps` is required because some packages ask for conflicting versions of each other. Use it with `npm install` too.

### Step 2. Create your `.env` file

`.env` holds your private keys. Create it by copying the example file.

macOS, Linux or Git Bash:

```bash
cp .env.example .env
```

Windows Command Prompt or PowerShell:

```bash
copy .env.example .env
```

Open `.env` in a text editor. You will fill it in during steps 3 to 7. Write each value straight after the `=`, with no spaces. Never commit this file or share it (Git already ignores it).

### Step 3. Kinde (sign-in)

1. Sign up at [kinde.com](https://kinde.com) and create your business when asked.
2. Add an application and choose **Next.js**. You can skip its code and install instructions.
3. In the application's settings, set:
   - **Allowed callback URL:** `http://localhost:3000/api/auth/kinde_callback`
   - **Allowed logout redirect URL:** `http://localhost:3000`
4. Save, then copy these from the application's details into `.env`:

| In Kinde | In `.env` |
|---|---|
| Domain (like `https://yourname.kinde.com`) | `KINDE_ISSUER_URL` |
| Client ID | `KINDE_CLIENT_ID` |
| Client secret | `KINDE_CLIENT_SECRET` |

Leave the three `localhost` lines that are already filled in as they are.

### Step 4. Neon (database)

1. Sign up at [neon.tech](https://neon.tech) and create a project. Pick the region closest to you.
2. Click **Connect** and copy the connection string. It starts with `postgresql://`.
3. Paste it into `.env` as `DATABASE_URL`. Copy the whole string, including the password.
4. Create the database tables:

```bash
npx prisma db push
```

It should end with `Your database is now in sync with your Prisma schema`.

### Step 5. UploadThing (file storage)

1. Sign up at [uploadthing.com](https://uploadthing.com) and create an app.
2. Keep file access **Public**, because the document viewer opens files by their direct link.
3. Open **API Keys**, choose the **SDK v7+** tab and copy the token into `.env` as `UPLOADTHING_TOKEN`.

> Anyone who has a file's link can open it, so do not upload confidential documents.

### Step 6. Gemini (answers)

1. Open [Google AI Studio](https://aistudio.google.com) and sign in with a Google account.
2. Click **Get API key**, then create a key.
3. Paste it into `.env` as `GEMINI_API_KEY`.

> Google may use free-tier data to improve its products, so do not upload private documents.

### Step 7. Pinecone (search)

1. Sign up at [pinecone.io](https://pinecone.io).
2. Open **API Keys** and copy a key into `.env` as `PINECONE_API_KEY`.

You do not need to create an index. The app creates one named `docusense` the first time it needs it.

### Step 8. Start the app

```bash
npm run dev
```

Open http://localhost:3000. Keep the terminal open while you use the app, and press `Ctrl+C` to stop it.

## Check that it works

1. Click **Get started** and create an account. You should land on the dashboard.
2. Click **Upload file** and choose a small document.
3. Open it and ask a question, for example "Summarise this file". The answer should appear as it is written.
4. Go back to the dashboard, tick two files and click **Chat with selected**.

If a step fails, read the terminal running `npm run dev` and see [Troubleshooting](#troubleshooting).

## Settings in `.env`

| Name | Required | Value |
|---|---|---|
| `KINDE_CLIENT_ID` | Yes | From Kinde |
| `KINDE_CLIENT_SECRET` | Yes | From Kinde |
| `KINDE_ISSUER_URL` | Yes | Your Kinde domain |
| `KINDE_SITE_URL` | Yes | `http://localhost:3000` |
| `KINDE_POST_LOGOUT_REDIRECT_URL` | Yes | `http://localhost:3000` |
| `KINDE_POST_LOGIN_REDIRECT_URL` | Yes | `http://localhost:3000/dashboard` |
| `DATABASE_URL` | Yes | From Neon |
| `UPLOADTHING_TOKEN` | Yes | From UploadThing |
| `GEMINI_API_KEY` | Yes | From Google AI Studio |
| `PINECONE_API_KEY` | Yes | From Pinecone |
| `GEMINI_CHAT_MODEL` | No | Defaults to `gemini-flash-lite-latest` |
| `GEMINI_EMBEDDING_MODEL` | No | Defaults to `gemini-embedding-001` |
| `NEXT_PUBLIC_UPI_ID` | No | Your UPI ID for donations, like `name@bank`. Without it the Donate button is switched off and says so |
| `NEXT_PUBLIC_UPI_NAME` | No | The name shown in the UPI app. Default `DocuSense` |
| `NEXT_PUBLIC_LINKEDIN_URL` | No | Your LinkedIn link for the "Behind DocuSense" page (`/about`). `https://` only. Without it the button is not shown |
| `NEXT_PUBLIC_RESUME_URL` | No | Link to your resume for the `/about` page. `https://` only. Without it the button is not shown |
| `STRIPE_SECRET_KEY` | No | Subscriptions only, which are switched off |
| `STRIPE_WEBHOOK_SECRET` | No | Subscriptions only, which are switched off |

Restart `npm run dev` after changing `.env`.

The app expects port 3000. If the terminal says it started on another port, such as 3001, another program is using 3000. Close that program and start again, or change the port in the three `.env` addresses and both Kinde URLs, and set `PORT` to match.

## Updating your copy

Stop the app, then run:

```bash
git pull
npm ci --legacy-peer-deps
npx prisma db push
npm run dev
```

## Supported files and limits

PDF, DOCX, TXT, CSV and XLSX. Old `.doc` and `.xls` files are not supported; save them in the newer format first.

The same limits apply to everyone:

| What | Limit |
|---|---|
| File size | 5 MB |
| PDF pages | 1,000 |
| Text in a PDF | 1,500,000 characters (about 600 pages of ordinary text) |
| Text in other files | 500,000 characters |

The text limit for PDFs is there because the text has to be embedded, and the free Gemini embedding tier allows only about 1,000 pieces a day and about 60 a minute. A PDF at the limit is about 800 pieces, so one file cannot use up the day. Files under 600,000 characters are sent to the model whole and need no waiting; larger ones are indexed first, which takes minutes.

The size is checked twice: when the upload starts, and again on the real downloaded file, for every file type.

A large file (over 600,000 characters) is prepared for search in steps, and can be used before that is finished:

- On upload, the first 60 pieces are embedded and the file is opened as *partly prepared*. A file whose upload was cut off is noticed after 2 minutes, not 10.
- While it is partly prepared, a question is answered from the pieces already saved (searched by meaning) together with a search of the whole file by its words. The answer is labelled "Partial search: only N of M parts of the file were ready", and the assistant is told to answer only what the passages clearly say. If nothing in what is ready matches, no model is asked: the user is told the file is still being prepared, so there is no guess and no "it is not in the document". Partial answers are never reused from the saved answers.
- The pieces that match the latest question are prepared first, then the rest in order. While the page is open it asks `POST /api/index/[id]` again and again, each request preparing as many pieces as fit in it, and the chat shows "N of M parts" with a progress bar. A refresh, a closed tab or a stopped server only means the next request carries on from the pieces that are saved. A background preparation after an answer does the same.
- Only one request at a time prepares a file: a lease (`indexLeaseOwner`, `indexLeaseUntil`) is taken with a single conditional update, kept while working, and lost to whoever takes it after it expires, so two requests never embed the same pieces. Pieces have fixed ids, so one saved twice is only written again.

The chunk size, overlap, embedding model, retrieval ranking and upload limits are unchanged, and a file that is complete (or small enough to be read whole) is searched exactly as before. Switching to a different embedding or chunking setting is a change that needs its own review.

**Database change.** This adds four optional columns to `File` (`chunksTotal`, `chunksDone`, `indexLeaseOwner`, `indexLeaseUntil`), which are empty for every existing file. Run `npx prisma db push` against the database **before** deploying this version (the old version ignores the columns, so doing it first is safe; code that uses them without the columns would fail). The `PARTIAL` value of `processingStage` on a successful file still marks a file whose preparation is not finished.

The offline partial-search test (`eval/partial.eval.ts`, no requests, it uses the saved embeddings) compares searching with part of a file prepared against all of it.

A file over a limit is marked as failed, with the reason. Scanned PDFs (pages that are pictures) are read by Gemini once, on upload, which takes longer; the text is saved with the file (`File.extractedText`, so run `npx prisma db push` when updating). Scans must be under 14 MB, and answers from them mention that figures are worth checking against the original. The reading model can be changed with `GEMINI_OCR_MODEL`. Spreadsheet views show the first 500 rows of each sheet. The limits are set in `src/config/limits.ts`. The per-plan numbers in `src/config/stripe.ts` are only used by the pricing page, which is switched off along with subscriptions.

## How answers are produced

| Situation | What the app does |
|---|---|
| Small documents, spreadsheets, summaries, counts, comparisons and follow-up questions | Sends the whole document to Gemini |
| A question about one detail in a PDF, Word or text file of 20,000 characters or more | Searches Pinecone and sends only the matching parts (RAG) |
| More than 600,000 characters in total | Always searches |

Files between 80,000 and 600,000 characters are only searched for a detail if they have already been indexed. Each answer shows which method was used.

### Downloads

Ask in the chat for a file, for example "summarize this as a PDF" or "give me this table as a CSV", and a download button appears under the answer. The PDF is built in the browser from the answer, so nothing extra is stored or sent. PDFs cover Latin text only: characters from other scripts are replaced with "?".

The Gemini free tier has per-minute limits. If you reach one, wait a minute and ask again.

## Donations

DocuSense is free and nothing is locked behind a payment. The `/support` page offers optional donations of ₹49, ₹99 or ₹199 by UPI.

Set `NEXT_PUBLIC_UPI_ID` to your UPI ID (and `NEXT_PUBLIC_UPI_NAME` to the name people should see). These values are read when the app is built, so redeploy after changing them. They are public: the UPI ID appears on the page, so use one you are happy to share. Without a valid UPI ID the button is switched off and the page says donations are not set up.

- **On a phone or tablet,** "Support DocuSense" opens the person's UPI app with your ID, the amount, a note and the name filled in (a `upi://pay` link).
- **On a computer,** it shows a QR code with the same details, made in the browser, to scan with a UPI app.

**Limit:** UPI payments are not verified. DocuSense never learns whether a payment was made, so it keeps no record of donations, marks nothing as paid and shows no receipt. The thank-you message says "if you have completed your payment". Check your bank or UPI app for what arrived.

### Subscriptions (switched off)

The Pro plan code is kept, switched off by `SUBSCRIPTIONS_ENABLED = false` in `src/config/features.ts`. While it is off, everyone has the Free plan, the upgrade checkout refuses to start, `/api/webhooks/stripe` answers 410, and `/pricing` and `/dashboard/billing` go to `/support`. Set the flag to `true` to bring it back (it also needs a price ID in `src/config/stripe.ts`, `STRIPE_WEBHOOK_SECRET` and the webhook). Donations are by UPI and do not depend on it.

## Troubleshooting

| Problem | Fix |
|---|---|
| `npm ci` fails with a dependency or lock file error | Add `--legacy-peer-deps` |
| Install or startup fails with an error about the Node version | Install Node.js 22 or newer |
| `prisma db push` says `DATABASE_URL` is not found | Check that the file is named `.env` (not `.env.txt`) and is in the project folder |
| `prisma db push` cannot reach the database | Copy the connection string from Neon again |
| `EPERM` error from Prisma on Windows | Stop `npm run dev`, then run the command again |
| Sign-in returns a server error | Check the three Kinde values, then restart the app |
| Kinde shows "Invalid callback URL" | Add the callback URL from step 3, exactly as written |
| Upload shows "Something went wrong" | Check `UPLOADTHING_TOKEN` and the terminal output |
| Chat gives an error instead of an answer | Check `GEMINI_API_KEY` and `PINECONE_API_KEY`, or wait a minute if you hit the free limit |
| The PDF viewer does not load | Check your internet connection; the viewer loads one file from a public CDN |
| Changes to `.env` have no effect | Stop and restart `npm run dev` |

## Tech stack

- [Next.js 14](https://nextjs.org/) (App Router), TypeScript, Tailwind CSS
- [tRPC](https://trpc.io/) and React Query
- [Prisma](https://www.prisma.io/) with PostgreSQL (Neon)
- Kinde, UploadThing v7
- Google Gemini, Pinecone and [LangChain](https://js.langchain.com) document loaders
- Stripe (not enabled)

## Project structure

```
prisma/schema.prisma       Database models
src/app/                   Pages and API routes
src/app/api/uploadthing/   Upload handling and file checks
src/app/api/message/       Chat endpoint
src/components/            UI components
src/trpc/                  tRPC procedures
src/lib/documents.ts       Reading each file type
src/lib/indexing.ts        Whole document or search (RAG)
src/lib/gemini.ts          Gemini calls
src/config/                Plan and chat limits
```

## Known issues

- `npm audit` reports vulnerabilities, including critical ones. Upgrade the affected packages (Next.js in particular) before putting the app online. Avoid `npm audit fix --force`, which can break the app.
- The steps above are for running the app on your own computer. Deployment is not covered.
- Tables in Word files are read one cell to a line, so a row is not kept together and its values are not tied to the column titles. Answers about such tables can be wrong or missing. The same table saved as a PDF, CSV or XLSX is read row by row.
- An empty cell in a PDF table is not marked. The values after it in that row move one column left, so an answer can give a value under the wrong column title. Check figures from tables with gaps against the original.
