import type { Env } from '../types';

/**
 * POST /api/ingest
 * Manually triggers a new instance of the news ingestion workflow.
 * Useful for demos — avoids waiting for the cron.
 *
 * Optional body: { limitPerSource?: number }
 */
export async function handleTriggerIngestion(request: Request, env: Env): Promise<Response> {
	let params: Record<string, unknown> = {};
	try {
		const text = await request.text();
		if (text) params = JSON.parse(text);
	} catch {
		// Empty / bad body — fall through with defaults.
	}

	const instance = await env.NEWS_INGESTION.create({ params });
	return Response.json({
		ok: true,
		instanceId: instance.id,
		status: await instance.status(),
	});
}

/**
 * GET /api/ingest/:id — check status of a workflow instance
 */
export async function handleIngestionStatus(id: string, env: Env): Promise<Response> {
	try {
		const instance = await env.NEWS_INGESTION.get(id);
		return Response.json({ id, status: await instance.status() });
	} catch {
		return Response.json({ error: 'Instance not found' }, { status: 404 });
	}
}
