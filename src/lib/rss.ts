import type { RssItem } from '../types';

export async function fetchRss(url: string, limit = 5): Promise<RssItem[]> {
	const res = await fetch(url, {
		headers: {
			'User-Agent': 'cf-ai-newsglobe/1.0',
			Accept: 'application/rss+xml, application/xml, text/xml, */*',
		},
	});
	if (!res.ok) throw new Error(`RSS fetch failed for ${url}: ${res.status}`);
	const text = await res.text();
	return parseRss(text, limit);
}

function parseRss(xml: string, limit: number): RssItem[] {
	const items: RssItem[] = [];
	const itemRegex = /<item[^>]*>([\s\S]*?)<\/item>/gi;
	const entryRegex = /<entry[^>]*>([\s\S]*?)<\/entry>/gi;

	const blocks: string[] = [];
	let m: RegExpExecArray | null;
	while ((m = itemRegex.exec(xml)) !== null) blocks.push(m[1]);
	while ((m = entryRegex.exec(xml)) !== null) blocks.push(m[1]);

	for (const block of blocks.slice(0, limit)) {
		const title = extractTag(block, 'title');
		const link = extractLink(block);
		const description = extractTag(block, 'description') || extractTag(block, 'summary') || extractTag(block, 'content');
		const pubDate = extractTag(block, 'pubDate') || extractTag(block, 'published') || extractTag(block, 'updated') || new Date().toISOString();
		if (title && link) {
			items.push({ title: stripHtml(title).trim(), link: link.trim(), description: stripHtml(description).trim().slice(0, 2000), pubDate });
		}
	}
	return items;
}

function extractTag(xml: string, tag: string): string {
	const m = xml.match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, 'i'));
	return m ? m[1].trim() : '';
}

function extractLink(xml: string): string {
	const href = xml.match(/<link[^>]+href=["']([^"']+)["']/i);
	if (href) return href[1];
	const tag = xml.match(/<link[^>]*>(?:<!\\[CDATA\\[)?([\s\S]*?)(?:\\]\\]>)?<\/link>/i);
	if (tag) return tag[1].trim();
	const guid = xml.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i);
	return guid ? guid[1].trim() : '';
}

function stripHtml(input: string): string {
	return input.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
}

export async function makeItemId(link: string): Promise<string> {
	const buf = new TextEncoder().encode(link);
	const hash = await crypto.subtle.digest('SHA-1', buf);
	return Array.from(new Uint8Array(hash)).slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}
