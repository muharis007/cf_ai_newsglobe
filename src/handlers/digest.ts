import type { DigestEntry, Env } from '../types';

/**
 * GET /api/digest
 * Query params:
 *   - limit: number of entries (default 20, max 50)
 *   - country: optional filter
 *
 * Reads the feed index from KV and hydrates each entry.
 */
export async function handleDigest(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url);
	const limit = Math.min(parseInt(url.searchParams.get('limit') ?? '20', 10) || 20, 50);
	const country = url.searchParams.get('country');

	const indexRaw = await env.DIGEST_KV.get('feed:index');
	if (!indexRaw) {
		return Response.json({ entries: [], note: 'No digest yet — trigger an ingestion run.' });
	}

	const ids: string[] = JSON.parse(indexRaw);
	const entries: DigestEntry[] = [];

	// Hydrate in batches of 10 to keep KV calls reasonable.
	for (let i = 0; i < ids.length && entries.length < limit; i += 10) {
		const batch = ids.slice(i, i + 10);
		const fetched = await Promise.all(
			batch.map(async (id) => {
				const raw = await env.DIGEST_KV.get(`digest:${id}`);
				return raw ? (JSON.parse(raw) as DigestEntry) : null;
			})
		);
		for (const e of fetched) {
			if (!e) continue;
			if (country && e.country.toLowerCase() !== country.toLowerCase()) continue;
			entries.push(e);
			if (entries.length >= limit) break;
		}
	}

	return Response.json({ entries, count: entries.length });
}
