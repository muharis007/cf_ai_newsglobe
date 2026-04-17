import type { NewsSource } from '../types';

export const DEFAULT_SOURCES: NewsSource[] = [
	{ country: 'United States', name: 'NPR Top Stories', rssUrl: 'https://feeds.npr.org/1001/rss.xml' },
	{ country: 'United Kingdom', name: 'BBC World', rssUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
	{ country: 'Qatar', name: 'Al Jazeera', rssUrl: 'https://www.aljazeera.com/xml/rss/all.xml' },
	{ country: 'Germany', name: 'Deutsche Welle', rssUrl: 'https://rss.dw.com/atom/rss-en-all' },
	{ country: 'France', name: 'France24', rssUrl: 'https://www.france24.com/en/rss' },
	{ country: 'Australia', name: 'ABC News AU', rssUrl: 'https://www.abc.net.au/news/feed/51120/rss.xml' },
	{ country: 'India', name: 'The Hindu World', rssUrl: 'https://www.thehindu.com/news/international/feeder/default.rss' },
	{ country: 'Switzerland', name: 'Swissinfo World', rssUrl: 'https://www.swissinfo.ch/eng/rss/world' },
];
