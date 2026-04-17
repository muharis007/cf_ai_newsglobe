import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import type { DigestEntry, Env, IngestionParams, NewsSource } from '../types';
import { DEFAULT_SOURCES } from '../lib/sources';
import { fetchRss, makeItemId } from '../lib/rss';
import { embed, summarizeArticle } from '../lib/llm';

/**
 * NewsIngestionWorkflow
 * ---------------------
 * Runs on a cron (every 6h) or on-demand via the /api/ingest endpoint.
 *
 * Each step is independently retryable and its output is durably persisted,
 * so if the Worker is evicted mid-run the workflow resumes without re-doing
 * already-completed steps.
 *
 * Pipeline:
 *   1. Fetch RSS feeds (one step per source so one flaky feed doesn't kill the run)
 *   2. Summarize each new article with Llama 3.3
 *   3. Embed each summary with bge-base-en-v1.5
 *   4. Upsert into Vectorize + KV in parallel
 */
export class NewsIngestionWorkflow extends WorkflowEntrypoint<Env, IngestionParams> {
	async run(event: WorkflowEvent<IngestionParams>, step: WorkflowStep) {
		const sources: NewsSource[] = event.payload?.sources ?? DEFAULT_SOURCES;
		const limitPerSource = event.payload?.limitPerSource ?? 3;

		// Step 1 — fetch every source. One step per source so retries are granular.
		const rawItems = await Promise.all(
			sources.map((src) =>
				step.do(
					`fetch-${src.name}`,
					{
						retries: { limit: 2, delay: '10 seconds', backoff: 'exponential' },
						timeout: '1 minute',
					},
					async () => {
						const items = await fetchRss(src.rssUrl, limitPerSource);
						return items.map((it) => ({ source: src, item: it }));
					}
				)
			)
		);
		const flat = rawItems.flat();

		// Step 2 — assign stable ids and de-dupe against KV (skip articles we
		// already processed in a previous run).
		const deduped = await step.do('dedupe', async () => {
			const withIds = await Promise.all(
				flat.map(async (entry) => ({
					id: await makeItemId(entry.item.link),
					...entry,
				}))
			);
			const checks = await Promise.all(
				withIds.map(async (entry) => {
					const existing = await this.env.DIGEST_KV.get(`digest:${entry.id}`);
					return existing ? null : entry;
				})
			);
			return checks.filter((e): e is NonNullable<typeof e> => e !== null);
		});

		if (deduped.length === 0) {
			return { ingested: 0, skipped: flat.length, note: 'No new articles since last run.' };
		}

		// Step 3 — summarize + embed each new article. Each article gets its own
		// step so a single bad input doesn't force us to re-summarize the rest.
		const processed: DigestEntry[] = [];
		for (const entry of deduped) {
			const result = await step.do(
				`process-${entry.id}`,
				{
					retries: { limit: 2, delay: '5 seconds', backoff: 'exponential' },
					timeout: '45 seconds',
				},
				async () => {
					const summary = await summarizeArticle(this.env, {
						title: entry.item.title,
						description: entry.item.description,
						country: entry.source.country,
						source: entry.source.name,
					});

					const vector = await embed(this.env, `${entry.item.title}. ${summary}`);

					const digest: DigestEntry = {
						id: entry.id,
						title: entry.item.title,
						summary,
						country: entry.source.country,
						source: entry.source.name,
						link: entry.item.link,
						publishedAt: safeDate(entry.item.pubDate),
						ingestedAt: new Date().toISOString(),
					};
					return { digest, vector };
				}
			);
			processed.push(result.digest);

			// Step 4 — store. Separate step so a storage blip doesn't re-run the LLM.
			await step.do(`store-${entry.id}`, async () => {
				await Promise.all([
					this.env.DIGEST_KV.put(`digest:${result.digest.id}`, JSON.stringify(result.digest), {
						// Keep entries around for 7 days — the "24-hour digest" surface
						// slices the freshest ones, but RAG benefits from a larger pool.
						expirationTtl: 60 * 60 * 24 * 7,
					}),
					this.env.NEWS_INDEX.upsert([
						{
							id: result.digest.id,
							values: result.vector,
						},
					]),
				]);
			});
		}

		// Step 5 — update the feed index (a sorted list of ids for fast retrieval).
		await step.do('update-feed-index', async () => {
			const existing = await this.env.DIGEST_KV.get('feed:index');
			const current: string[] = existing ? JSON.parse(existing) : [];
			const next = [...processed.map((p) => p.id), ...current].slice(0, 200);
			await this.env.DIGEST_KV.put('feed:index', JSON.stringify(next));
		});

		return {
			ingested: processed.length,
			skipped: flat.length - deduped.length,
			total: flat.length,
		};
	}
}

function safeDate(input: string): string {
	const d = new Date(input);
	return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}
