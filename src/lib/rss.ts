import { XMLParser } from 'fast-xml-parser';
import type { RssItem } from '../types';

const parser = new XMLParser({
	ignoreAttributes: false,
	attributeNamePrefix: '@_',
	trimValues: true,
});

/**
 * Fetch and parse an RSS/Atom feed. Returns a normalized list of items.
 * Tolerant of the various shape differences between RSS 2.0 and Atom.
 */
export async function fetchRss(url: string, limit = 5): Promise<RssItem[]> {
	const res = await fetch(url, {
		headers: {
			// Some feeds block default fetchers — pretend to be a real client.
			'User-Agent': 'cf-ai-newsglobe/1.0 (+https://github.com/yourname/cf_ai_newsglobe)',
			Accept: 'application/rss+xml, application/xml, text/xml, application/atom+xml;q=0.9, */*;q=0.8',
		},
	});
	if (!res.ok) {
		throw new Error(`RSS fetch failed for ${url}: ${res.status}`);
	}
	const text = await res.text();
	const parsed = parser.parse(text);

	// RSS 2.0: rss.channel.item[]
	// Atom: feed.entry[]
	// RDF:  RDF.item[]
	const items = parsed?.rss?.channel?.item ?? parsed?.feed?.entry ?? parsed?.['rdf:RDF']?.item ?? [];
	const array = Array.isArray(items) ? items : [items];

	return array.slice(0, limit).map((raw: any): RssItem => {
		const title = typeof raw.title === 'string' ? raw.title : raw.title?.['#text'] ?? '';
		const link =
			typeof raw.link === 'string'
				? raw.link
				: raw.link?.['@_href'] ?? raw.link?.['#text'] ?? raw.guid?.['#text'] ?? raw.guid ?? '';
		const description =
			typeof raw.description === 'string'
				? raw.description
				: raw.description?.['#text'] ?? raw.summary ?? raw.content ?? '';
		const pubDate = raw.pubDate ?? raw.published ?? raw.updated ?? raw['dc:date'] ?? new Date().toISOString();

		return {
			title: stripHtml(String(title)).trim(),
			link: String(link).trim(),
			description: stripHtml(String(description)).trim().slice(0, 2000),
			pubDate: String(pubDate),
		};
	});
}

// Minimal HTML stripper — feed descriptions often come as escaped HTML.
function stripHtml(input: string): string {
	return input
		.replace(/<[^>]*>/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&nbsp;/g, ' ')
		.replace(/\s+/g, ' ');
}

/**
 * Stable ID for an item — used as KV key and Vectorize vector id.
 * Based on the link URL so the same article across runs collapses to one id.
 */
export async function makeItemId(link: string): Promise<string> {
	const buf = new TextEncoder().encode(link);
	const hash = await crypto.subtle.digest('SHA-1', buf);
	return Array.from(new Uint8Array(hash))
		.slice(0, 12)
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}
