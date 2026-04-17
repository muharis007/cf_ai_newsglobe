import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import type { DigestEntry, Env, IngestionParams, NewsSource } from '../types';
import { DEFAULT_SOURCES } from '../lib/sources';
import { fetchRss, makeItemId } from '../lib/rss';
import { embed, summarizeArticle } from '../lib/llm';

export class NewsIngestionWorkflow extends WorkflowEntrypoint<Env, IngestionParams> {
	async run(event: WorkflowEvent<IngestionParams>, step: WorkflowStep) {
		const sources: NewsSource[] = event.payload?.sources ?? DEFAULT_SOURCES;
		const limitPerSource = event.payload?.limitPerSource ?? 3;

		// Step 1 — fetch each source independently; failures are caught and skipped.
		const rawItems: { source: NewsSource; item: Awaited<ReturnType<typeof fetchRss>>[0] }[] = [];
		for (const src of sources) {
			const items = await step.do(`fetch-${src.name}`, async () => {
				try {
					const fetched = await fetchRss(src.rssUrl, limitPerSource);
					return fetched.map((it) => ({ source: src, item: it }));
				} catch (err) {
					console.warn(`Skipping ${src.name}: ${(err as Error).message}`);
					return [];
				}
			});
			rawItems.push(...items);
		}

		if (rawItems.length === 0) {
			return { ingested: 0, note: 'All sources failed.' };
		}

		// Step 2 — dedupe against KV
		const deduped = await step.do('dedupe', async () => {
			const withIds = await Promise.all(
				rawItems.map(async (entry) => ({ id: await makeItemId(entry.item.link), ...entry }))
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
			return { ingested: 0, skipped: rawItems.length, note: 'No new articles.' };
		}

		// Steps 3+4 — summarize, embed, store each article
		const processed: DigestEntry[] = [];
		for (const entry of deduped) {
			try {
				const result = await step.do(`process-${entry.id}`, async () => {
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
				});

				await step.do(`store-${entry.id}`, async () => {
					await Promise.all([
						this.env.DIGEST_KV.put(`digest:${result.digest.id}`, JSON.stringify(result.digest), {
							expirationTtl: 60 * 60 * 24 * 7,
						}),
						this.env.NEWS_INDEX.upsert([{ id: result.digest.id, values: result.vector }]),
					]);
				});
				processed.push(result.digest);
			} catch (err) {
				console.warn(`Skipping article ${entry.id}: ${(err as Error).message}`);
			}
		}

		// Step 5 — update feed index
		await step.do('update-feed-index', async () => {
			const existing = await this.env.DIGEST_KV.get('feed:index');
			const current: string[] = existing ? JSON.parse(existing) : [];
			const next = [...processed.map((p) => p.id), ...current].slice(0, 200);
			await this.env.DIGEST_KV.put('feed:index', JSON.stringify(next));
		});

		return { ingested: processed.length, skipped: rawItems.length - deduped.length };
	}
}

function safeDate(input: string): string {
	const d = new Date(input);
	return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}
