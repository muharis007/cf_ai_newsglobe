import type { DigestEntry, Env } from '../types';
import { embed } from './llm';

/**
 * Semantic search over the news digest index.
 *
 * 1. Embed the query with the same model used at ingestion time.
 * 2. Query Vectorize for the top-k nearest summary vectors.
 * 3. Hydrate each hit from KV (vectors carry only the id in metadata).
 *
 * Returns an empty array on any failure — the chat handler falls back to
 * answering without retrieved context rather than erroring.
 */
export async function retrieveRelevantDigest(
	env: Env,
	query: string,
	topK = 5
): Promise<DigestEntry[]> {
	try {
		const queryVector = await embed(env, query);
		const matches = await env.NEWS_INDEX.query(queryVector, {
			topK,
			returnMetadata: 'none',
		});

		const ids = matches.matches.map((m) => m.id);
		if (ids.length === 0) return [];

		// Fetch each hit from KV in parallel. Missing entries (e.g. evicted)
		// are filtered out.
		const entries = await Promise.all(
			ids.map(async (id) => {
				const raw = await env.DIGEST_KV.get(`digest:${id}`);
				return raw ? (JSON.parse(raw) as DigestEntry) : null;
			})
		);
		return entries.filter((e): e is DigestEntry => e !== null);
	} catch (err) {
		console.error('RAG retrieval failed:', err);
		return [];
	}
}

/**
 * Format retrieved digest entries as a compact context block for the LLM
 * system prompt. Kept short to preserve context window for the actual
 * conversation.
 */
export function formatContext(entries: DigestEntry[]): string {
	if (entries.length === 0) return '';
	const lines = entries.map((e, i) => {
		const date = new Date(e.publishedAt).toISOString().slice(0, 10);
		return `[${i + 1}] (${e.country}, ${e.source}, ${date}) ${e.title} — ${e.summary}`;
	});
	return [
		'You have access to the following recent news digest entries.',
		'When answering, cite them by their bracketed number like [1] or [2].',
		'If none of them are relevant, say so plainly rather than inventing facts.',
		'',
		...lines,
	].join('\n');
}
