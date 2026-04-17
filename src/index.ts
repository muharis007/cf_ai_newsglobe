import type { Env } from './types';
import { handleChat, handleChatReset } from './handlers/chat';
import { handleDigest } from './handlers/digest';
import { handleTriggerIngestion, handleIngestionStatus } from './handlers/trigger';

// Re-export the DO and Workflow classes — the runtime looks them up by name
// based on the wrangler.jsonc bindings.
export { ChatSession } from './durable-objects/chat-session';
export { NewsIngestionWorkflow } from './workflows/news-ingestion';

export default {
	async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
		const url = new URL(request.url);

		// Everything under /api/* is a worker route. Everything else is the SPA.
		if (!url.pathname.startsWith('/api/')) {
			return env.ASSETS.fetch(request);
		}

		try {
			// --- Chat ---
			if (url.pathname === '/api/chat' && request.method === 'POST') {
				return await handleChat(request, env);
			}
			if (url.pathname === '/api/chat/reset' && request.method === 'POST') {
				return await handleChatReset(request, env);
			}

			// --- Digest feed ---
			if (url.pathname === '/api/digest' && request.method === 'GET') {
				return await handleDigest(request, env);
			}

			// --- Ingestion control ---
			if (url.pathname === '/api/ingest' && request.method === 'POST') {
				return await handleTriggerIngestion(request, env);
			}
			const statusMatch = url.pathname.match(/^\/api\/ingest\/([^/]+)$/);
			if (statusMatch && request.method === 'GET') {
				return await handleIngestionStatus(statusMatch[1], env);
			}

			// --- Health check ---
			if (url.pathname === '/api/health') {
				return Response.json({ ok: true, service: 'cf-ai-newsglobe' });
			}

			return Response.json({ error: 'Not found' }, { status: 404 });
		} catch (err) {
			console.error('Unhandled error:', err);
			return Response.json(
				{ error: 'Internal server error', detail: err instanceof Error ? err.message : String(err) },
				{ status: 500 }
			);
		}
	},

	/**
	 * Cron handler — fires on the schedule defined in wrangler.jsonc
	 * (every 6 hours). Spawns a new workflow instance to ingest news.
	 */
	async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
		console.log(`Cron tick at ${event.cron} — triggering news ingestion workflow`);
		ctx.waitUntil(
			env.NEWS_INGESTION.create({ params: {} }).then((instance) => {
				console.log(`Started ingestion workflow ${instance.id}`);
			})
		);
	},
};
