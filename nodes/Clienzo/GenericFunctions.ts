import type {
	IDataObject,
	INode,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

export type ClienzoContext = IExecuteFunctions | ILoadOptionsFunctions | IHookFunctions | IWebhookFunctions;

export const DEFAULT_BASE_URL = 'https://api.clienzo.co';

async function baseUrlOf(ctx: ClienzoContext): Promise<string> {
	const credentials = await ctx.getCredentials('clienzoApi');
	const raw = typeof credentials.baseUrl === 'string' && credentials.baseUrl.trim() ? credentials.baseUrl : DEFAULT_BASE_URL;
	return raw.trim().replace(/\/+$/, '');
}

/** The path under /v1/businesses/{businessId}. */
export function businessPath(businessId: string, rest: string): string {
	return `/v1/businesses/${encodeURIComponent(businessId)}${rest}`;
}

/**
 * One request to the Clienzo public API. Every non-2xx answer becomes a NodeApiError carrying the
 * API's own `error.message`, plus `Retry-After` on a 429 so a workflow can say when to try again.
 */
export async function clienzoApiRequest(
	this: ClienzoContext,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
	headers?: IDataObject,
	itemIndex?: number,
): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method,
		url: `${await baseUrlOf(this)}${path}`,
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
		headers: { Accept: 'application/json', ...(headers ?? {}) },
	};
	if (body !== undefined) options.body = body;
	if (qs !== undefined && Object.keys(qs).length) options.qs = qs;

	const response = (await this.helpers.httpRequestWithAuthentication.call(this, 'clienzoApi', options)) as {
		statusCode: number;
		headers: IDataObject;
		body: unknown;
	};

	const status = Number(response.statusCode);
	if (status >= 200 && status < 300) {
		const data = response.body;
		if (data && typeof data === 'object') {
			const out = data as IDataObject;
			if (String(response.headers?.['idempotent-replayed'] ?? '') === 'true') out.idempotentReplayed = true;
			return out;
		}
		return {};
	}

	const parsed = parseBody(response.body);
	const apiError = (parsed?.error ?? {}) as IDataObject;
	const message =
		typeof apiError.message === 'string' && apiError.message
			? apiError.message
			: `The Clienzo API answered with status ${status}.`;
	const notes: string[] = [];
	if (typeof apiError.type === 'string') notes.push(`Type: ${apiError.type}.`);
	if (typeof apiError.param === 'string') notes.push(`Field: ${apiError.param}.`);
	if (Array.isArray(apiError.details) && apiError.details.length > 1) {
		for (const d of apiError.details as IDataObject[]) notes.push(`${String(d.param ?? '')}: ${String(d.message ?? '')}`);
	}
	if (status === 429) {
		const retryAfter = response.headers?.['retry-after'];
		if (retryAfter !== undefined) notes.push(`Rate limited. Retry-After: ${String(retryAfter)} seconds.`);
		if (typeof apiError.resetsAt === 'string') notes.push(`The limit resets at ${apiError.resetsAt}.`);
	}

	throw new NodeApiError(this.getNode(), (parsed ?? { message }) as JsonObject, {
		message,
		description: notes.join(' ') || undefined,
		httpCode: String(status),
		...(itemIndex !== undefined ? { itemIndex } : {}),
	});
}

function parseBody(body: unknown): IDataObject | null {
	if (body && typeof body === 'object') return body as IDataObject;
	if (typeof body === 'string') {
		try {
			return JSON.parse(body) as IDataObject;
		} catch {
			return { message: body };
		}
	}
	return null;
}

/** A list endpoint with `{ data, has_more }` and a `starting_after` cursor. */
export async function clienzoApiRequestAllItems(
	this: IExecuteFunctions,
	path: string,
	qs: IDataObject,
	returnAll: boolean,
	limit: number,
	itemIndex: number,
): Promise<IDataObject[]> {
	const results: IDataObject[] = [];
	let cursor: string | undefined;
	for (;;) {
		const remaining = returnAll ? 100 : Math.min(100, limit - results.length);
		if (remaining <= 0) break;
		const query: IDataObject = { ...qs, limit: remaining };
		if (cursor) query.starting_after = cursor;
		const page = await clienzoApiRequest.call(this, 'GET', path, undefined, query, undefined, itemIndex);
		const data = Array.isArray(page.data) ? (page.data as IDataObject[]) : [];
		results.push(...data);
		if (!page.has_more || !data.length) break;
		cursor = String(data[data.length - 1].id);
	}
	return returnAll ? results : results.slice(0, limit);
}

export async function loadBusinesses(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const res = await clienzoApiRequest.call(this, 'GET', '/v1/businesses');
	const data = Array.isArray(res.data) ? (res.data as IDataObject[]) : [];
	return data.map((b) => ({
		name: `${String(b.name || b.id)}${b.isDefault ? ' (default)' : ''}`,
		value: String(b.id),
	}));
}

export async function loadConnections(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const businessId = this.getCurrentNodeParameter('businessId') as string | undefined;
	if (!businessId) return [];
	const res = await clienzoApiRequest.call(this, 'GET', businessPath(businessId, '/connections'));
	const data = Array.isArray(res.data) ? (res.data as IDataObject[]) : [];
	return data.map((c) => ({
		name: `${String(c.name || c.id)} (${String(c.provider)})${c.status && c.status !== 'active' ? ` [${String(c.status)}]` : ''}`,
		value: String(c.id),
		description: c.canPublish === false ? 'This network cannot be posted to yet' : undefined,
	}));
}

/** A list typed as text: comma or new-line separated, or an array from an expression. */
export function toList(value: unknown): string[] {
	if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
	if (typeof value !== 'string') return [];
	return value
		.split(/[\n,]/)
		.map((v) => v.trim())
		.filter(Boolean);
}

const ZONED = /(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * The API refuses a time without a timezone. n8n's date picker gives a local wall time, so it is read
 * in the workflow's timezone and sent as UTC.
 */
export function toZonedIso(value: string, timeZone: string): string {
	const v = String(value).trim();
	if (ZONED.test(v)) return v;
	const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(v);
	if (!m) return v;
	const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0);
	let utc = wall - offsetMs(wall, timeZone);
	utc = wall - offsetMs(utc, timeZone);
	return new Date(utc).toISOString();
}

function offsetMs(instant: number, timeZone: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
	}).formatToParts(new Date(instant));
	const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
	const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
	return asUtc - Math.floor(instant / 1000) * 1000;
}

/** An error for n8n's UI: API and operation errors as they are, anything else wrapped. */
export function asNodeError(node: INode, error: unknown, itemIndex?: number): NodeApiError | NodeOperationError {
	if (error instanceof NodeApiError || error instanceof NodeOperationError) return error;
	return new NodeOperationError(node, error as Error, itemIndex !== undefined ? { itemIndex } : {});
}
