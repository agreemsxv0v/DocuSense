// Reads the Gemini key from .env. Pinecone is replaced by an in-memory index, so it needs no key.
import { readFileSync } from 'node:fs'

try {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*["']?(.*?)["']?\s*$/)
    if (match && process.env[match[1]!] === undefined) process.env[match[1]!] = match[2]!
  }
} catch {
  // no .env: the key may come from the environment
}

if (!process.env.GEMINI_API_KEY) throw new Error('The accuracy check needs GEMINI_API_KEY in .env')
process.env.PINECONE_API_KEY ||= 'in-memory'
