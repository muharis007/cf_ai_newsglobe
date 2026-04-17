import type { NewsSource } from '../types';

// A curated set of public RSS feeds from major outlets, tagged by country of
// publication. Easy to extend — just add entries. Feeds are all free and
// don't require API keys.
export const DEFAULT_SOURCES: NewsSource[] = [
	{ country: 'United States', name: 'NPR Top Stories', rssUrl: 'https://feeds.npr.org/1001/rss.xml' },
	{ country: 'United Kingdom', name: 'BBC World', rssUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
	{ country: 'United Kingdom', name: 'The Guardian World', rssUrl: 'https://www.theguardian.com/world/rss' },
	{ country: 'Qatar', name: 'Al Jazeera', rssUrl: 'https://www.aljazeera.com/xml/rss/all.xml' },
	{ country: 'Germany', name: 'Deutsche Welle', rssUrl: 'https://rss.dw.com/rdf/rss-en-all' },
	{ country: 'France', name: 'France24', rssUrl: 'https://www.france24.com/en/rss' },
	{ country: 'Japan', name: 'NHK World', rssUrl: 'https://www3.nhk.or.jp/nhkworld/en/news/feeds/' },
	{ country: 'Australia', name: 'ABC News AU', rssUrl: 'https://www.abc.net.au/news/feed/45910/rss.xml' },
	{ country: 'Canada', name: 'CBC World', rssUrl: 'https://www.cbc.ca/webfeed/rss/rss-world' },
	{ country: 'India', name: 'The Hindu World', rssUrl: 'https://www.thehindu.com/news/international/feeder/default.rss' },
];
