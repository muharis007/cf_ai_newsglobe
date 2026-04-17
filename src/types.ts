// Shared types used across the worker, workflow, and durable object.

export interface Env {
	// Static assets (the SPA frontend)
	ASSETS: Fetcher;

	// Workers AI — for Llama 3.3 chat/summarization + embeddings
	AI: Ai;

	// Durable Object — per-session chat memory
	CHAT_SESSION: DurableObjectNamespace;

	// Workflow — durable news ingestion pipeline
	NEWS_INGESTION: Workflow;

	// KV — cached digest entries for the feed
	DIGEST_KV: KVNamespace;

	// Vectorize — semantic search index over summaries
	NEWS_INDEX: VectorizeIndex;
}

export interface DigestEntry {
	id: string;
	title: string;
	summary: string;
	country: string;
	source: string;
	link: string;
	publishedAt: string; // ISO
	ingestedAt: string; // ISO
}

export interface ChatMessage {
	role: 'system' | 'user' | 'assistant';
	content: string;
}

export interface NewsSource {
	country: string;
	name: string;
	rssUrl: string;
}

export interface RssItem {
	title: string;
	link: string;
	description: string;
	pubDate: string;
}

// Params passed into the ingestion workflow. Optional — defaults to the full
// source list.
export interface IngestionParams {
	sources?: NewsSource[];
	limitPerSource?: number;
}
