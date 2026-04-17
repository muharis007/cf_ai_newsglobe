import { DurableObject } from 'cloudflare:workers';
import type { ChatMessage, Env } from '../types';

/**
 * ChatSession
 * -----------
 * One Durable Object instance per chat session (keyed by a client-generated
 * session id stored in localStorage). Holds a rolling window of the most
 * recent messages so the LLM has continuity across turns.
 *
 * State is kept in the DO's SQLite storage — it persists across Worker
 * evictions, region moves, and redeploys, no external database required.
 */
export class ChatSession extends DurableObject<Env> {
	private static readonly MAX_MESSAGES = 20;

	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		switch (url.pathname) {
			case '/history':
				return Response.json(await this.getHistory());
			case '/append':
				return this.handleAppend(request);
			case '/reset':
				await this.ctx.storage.deleteAll();
				return Response.json({ ok: true });
			default:
				return new Response('Not found', { status: 404 });
		}
	}

	private async handleAppend(request: Request): Promise<Response> {
		const msg = (await request.json()) as ChatMessage;
		if (!msg || !msg.role || typeof msg.content !== 'string') {
			return new Response('Bad message', { status: 400 });
		}
		await this.append(msg);
		return Response.json({ ok: true });
	}

	async getHistory(): Promise<ChatMessage[]> {
		const stored = (await this.ctx.storage.get<ChatMessage[]>('messages')) ?? [];
		return stored;
	}

	async append(message: ChatMessage): Promise<void> {
		const history = await this.getHistory();
		history.push(message);
		// Rolling window — keep the most recent N messages so context doesn't
		// grow unbounded.
		const trimmed = history.slice(-ChatSession.MAX_MESSAGES);
		await this.ctx.storage.put('messages', trimmed);
	}

	async appendMany(messages: ChatMessage[]): Promise<void> {
		for (const m of messages) await this.append(m);
	}
}
