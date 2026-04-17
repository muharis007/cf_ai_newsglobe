import type { ChatMessage, Env } from '../types';
import { chatCompletion } from '../lib/llm';
import { formatContext, retrieveRelevantDigest } from '../lib/rag';

interface ChatRequest {
	sessionId: string;
	message: string;
}

/**
 * POST /api/chat
 * Body: { sessionId: string, message: string }
 *
 * 1. Look up the ChatSession DO for this session
 * 2. Retrieve prior messages (memory)
 * 3. Retrieve relevant digest entries from Vectorize (RAG)
 * 4. Compose system prompt + history + new user message
 * 5. Call Llama 3.3 and return the reply
 * 6. Persist both the user message and the assistant reply to the DO
 */
export async function handleChat(request: Request, env: Env): Promise<Response> {
	let body: ChatRequest;
	try {
		body = (await request.json()) as ChatRequest;
	} catch {
		return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
	}

	const { sessionId, message } = body;
	if (!sessionId || !message?.trim()) {
		return Response.json({ error: 'sessionId and message are required' }, { status: 400 });
	}
	if (message.length > 2000) {
		return Response.json({ error: 'Message too long (max 2000 chars)' }, { status: 400 });
	}

	// 1 & 2 — Durable Object lookup + history read
	const doId = env.CHAT_SESSION.idFromName(sessionId);
	const stub = env.CHAT_SESSION.get(doId);
	const historyRes = await stub.fetch('https://do/history');
	const history = (await historyRes.json()) as ChatMessage[];

	// 3 — RAG retrieval against the news index
	const retrieved = await retrieveRelevantDigest(env, message, 5);
	const context = formatContext(retrieved);

	// 4 — compose the final message array
	const systemBase = [
		'You are NewsGlobe, an assistant specializing in summarizing and discussing recent global news.',
		'Stay grounded in the retrieved digest entries — do not invent events, quotes, or statistics.',
		'If the user asks about something not covered in the digest, say so and offer what you do know.',
		'Keep answers concise (under 150 words unless the user explicitly asks for depth).',
	].join(' ');

	const systemMessage: ChatMessage = {
		role: 'system',
		content: context ? `${systemBase}\n\n${context}` : systemBase,
	};

	const userMessage: ChatMessage = { role: 'user', content: message };
	const messages: ChatMessage[] = [systemMessage, ...history, userMessage];

	// 5 — call the LLM
	let reply: string;
	try {
		reply = await chatCompletion(env, messages);
		if (!reply) reply = "I couldn't generate a response — try rephrasing?";
	} catch (err) {
		console.error('Chat completion failed:', err);
		return Response.json({ error: 'LLM request failed' }, { status: 502 });
	}

	// 6 — persist this turn to the DO (note: we don't persist the system
	// message since it's recomposed each turn with fresh RAG context).
	await stub.fetch('https://do/append', {
		method: 'POST',
		body: JSON.stringify(userMessage),
	});
	await stub.fetch('https://do/append', {
		method: 'POST',
		body: JSON.stringify({ role: 'assistant', content: reply } satisfies ChatMessage),
	});

	return Response.json({
		reply,
		sources: retrieved.map((r) => ({
			id: r.id,
			title: r.title,
			country: r.country,
			source: r.source,
			link: r.link,
		})),
	});
}

/**
 * POST /api/chat/reset
 * Body: { sessionId: string }
 * Clears the DO's message history for this session.
 */
export async function handleChatReset(request: Request, env: Env): Promise<Response> {
	const { sessionId } = (await request.json()) as { sessionId: string };
	if (!sessionId) return Response.json({ error: 'sessionId required' }, { status: 400 });
	const stub = env.CHAT_SESSION.get(env.CHAT_SESSION.idFromName(sessionId));
	await stub.fetch('https://do/reset');
	return Response.json({ ok: true });
}
