# DocuSense

Upload a document and have a conversation with it.

## Current status

| Feature | Status |
|---|---|
| Sign up and sign in | Working |
| Dashboard | Working |
| PDF upload and viewer | Working |
| Word (.docx), .txt, .csv and Excel (.xlsx) | Working |
| Chat with a file | Needs Gemini and Pinecone keys (see [Enabling chat](#enabling-chat)) |
| Chat with up to 5 files together | Working (needs the same keys) |
| Paid plan (Stripe) | Not set up or tested |

## Tech stack

- [Next.js 14](https://nextjs.org/) (App Router), TypeScript, Tailwind CSS
- [tRPC](https://trpc.io/) and React Query
- [Prisma](https://www.prisma.io/) with PostgreSQL ([Neon](https://neon.tech))
- [Kinde](https://kinde.com) for authentication
- [UploadThing v7](https://uploadthing.com) for file storage
- [Google Gemini](https://aistudio.google.com), [Pinecone](https://pinecone.io) and [LangChain](https://js.langchain.com) loaders for chat
- [Stripe](https://stripe.com) for payments

## Getting started

You need [Node.js](https://nodejs.org) 22 or newer and Git.

### 1. Clone and install

```bash
git clone https://github.com/agreemsxv0v/DocuSense.git
cd DocuSense
npm ci --legacy-peer-deps
```

`--legacy-peer-deps` is required because some packages declare conflicting peer dependencies. Use it with `npm install` too.

### 2. Create your `.env` file

```bash
cp .env.example .env
```

Fill in the values as described below. `.env` holds secrets and is ignored by Git.

### 3. Set up Kinde (sign-in)

1. Create an application and choose **NextJS**. Skip its code and install steps.
2. Set the allowed callback URL to `http://localhost:3000/api/auth/kinde_callback`.
3. Set the allowed logout redirect URL to `http://localhost:3000`.
4. Copy the client ID, client secret and domain into `.env` as `KINDE_CLIENT_ID`, `KINDE_CLIENT_SECRET` and `KINDE_ISSUER_URL`.

### 4. Set up Neon (database)

1. Create a project and select only **Postgres database**.
2. Click **Connect**, copy the connection string and set it as `DATABASE_URL`.
3. Create the tables:

```bash
npx prisma db push
```

### 5. Set up UploadThing (file storage)

1. Create an app. Keep access control **Public**, because the PDF viewer opens files by their direct link.
2. Open **API Keys**, choose the **SDK v7+** tab and copy `UPLOADTHING_TOKEN` into `.env`.

Anyone with a file's link can open it, so do not upload confidential documents.

### 6. Run the app

```bash
npm run dev
```

Open http://localhost:3000.

## Supported files and limits

PDF, DOCX, TXT, CSV and XLSX. Old `.doc` and `.xls` files are not supported; save them in the newer format first.

| Plan | File size | PDF pages | Text in other files |
|---|---|---|---|
| Free | 4 MB | 25 | 500,000 characters |
| Pro | 16 MB | 100 | 2,000,000 characters |

A file over the page or text limit is marked as failed. Spreadsheet views show the first 500 rows of each sheet.

File reading is in `src/lib/documents.ts`.

## Enabling chat

1. Create a free API key at [Google AI Studio](https://aistudio.google.com) and set `GEMINI_API_KEY`.
2. Create a free account at [Pinecone](https://pinecone.io), copy an API key and set `PINECONE_API_KEY`.
3. Restart the server.

The Pinecone index (`docusense`, 768 dimensions, cosine) is created automatically. Documents up to 600,000 characters are sent to Gemini whole. Larger ones are searched with Pinecone, and are indexed on upload or on their first question, resuming after a rate limit.

A question about one detail also uses search (RAG) for PDF, Word and text files of 20,000 to 80,000 characters (larger ones too, if already indexed). Counting, summarising, comparing, follow-up questions and spreadsheets read everything. Each answer says which method it used.

The models can be changed with `GEMINI_CHAT_MODEL` and `GEMINI_EMBEDDING_MODEL`. The free tier has rate limits, and Google may use free-tier data to improve its products, so do not upload private documents.

## Project structure

```
prisma/schema.prisma       Database models
src/app/                   Pages and API routes
src/app/api/uploadthing/   Upload handling and PDF indexing
src/app/api/message/       Chat endpoint
src/components/            UI components
src/trpc/                  tRPC procedures
src/lib/                   Clients for external services
src/config/stripe.ts       Plan limits
```

## Troubleshooting

| Problem | Fix |
|---|---|
| `npm ci` says the lock file is out of sync | Add `--legacy-peer-deps` |
| Sign-in returns a server error | Check the three `KINDE_` values, then restart the server |
| Kinde shows "Invalid callback URL" | Add the callback URL from step 3 |
| Upload shows "Something went wrong" | Check `UPLOADTHING_TOKEN` and the terminal output |
| Changes to `.env` have no effect | Stop and restart `npm run dev` |

## Known issues

- `npm audit` reports vulnerabilities, including critical ones. Upgrade the affected packages (Next.js in particular) before deploying. Avoid `npm audit fix --force`, which can break the app.
