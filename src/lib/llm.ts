import type { ChatMessage, Env } from '../types';

// Llama 3.3 70B, fp8-quantized fast variant — the assignment-recommended model.
export const CHAT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast' as const;

// BGE embeddings — 768 dims, matches the Vectorize index dimension we created.
export const EMBEDDING_MODEL = '@cf/baai/bge-base-en-v1.5' as const;

/**
 * Summarize a single news article into a 2-3 sentence neutral digest line.
 * Kept deliberately terse — we want a glanceable feed.
 */
export async function summarizeArticle(
	env: Env,
	input: { title: string; description: string; country: string; source: string }
): Promise<string> {
	const system = [
		'You are a wire-service editor writing neutral, concise news digests.',
		'Output ONLY the digest text — no preamble, no "Here is", no quotes, no markdown.',
		'Length: 2 to 3 sentences, under 60 words total.',
		'Style: factual, past tense, third person. No speculation. No editorializing.',
	].join(' ');

	const user = [
		`Country: ${input.country}`,
		`Source: ${input.source}`,
		`Headline: ${input.title}`,
		`Excerpt: ${input.description}`,
		'',
		'Write the digest now.',
	].join('\n');

	const result = (await env.AI.run(CHAT_MODEL, {
		messages: [
			{ role: 'system', content: system },
			{ role: 'user', content: user },
		],
		max_tokens: 160,
		temperature: 0.3,
	})) as { response?: string };

	return (result.response ?? '').trim();
}

/**
 * Free-form chat completion used by the chat endpoint (with RAG context
 * injected as a system message upstream).
 */
export async function chatCompletion(env: Env, messages: ChatMessage[]): Promise<string> {
	const result = (await env.AI.run(CHAT_MODEL, {
		messages,
		max_tokens: 600,
		temperature: 0.5,
	})) as { response?: string };

	return (result.response ?? '').trim();
}

/**
 * Produce an embedding vector for a piece of text. Used both at ingestion
 * time (to index summaries) and query time (to retrieve them).
 */
export async function embed(env: Env, text: string): Promise<number[]> {
	const result = (await env.AI.run(EMBEDDING_MODEL, { text: [text] })) as {
		data: number[][];
	};
	return result.data[0];
}
