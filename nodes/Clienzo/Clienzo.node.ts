import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	asNodeError,
	businessPath,
	clienzoApiRequest,
	clienzoApiRequestAllItems,
	loadBusinesses,
	loadConnections,
	toList,
	toZonedIso,
} from './GenericFunctions';
import {
	businessIdField,
	commentFields,
	mediaFields,
	operationFields,
	postFields,
	resourceField,
} from './descriptions';

export class Clienzo implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Clienzo',
		name: 'clienzo',
		icon: { light: 'file:../../icons/clienzo.svg', dark: 'file:../../icons/clienzo.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Schedule and publish social posts, upload media and answer comments with Clienzo',
		defaults: { name: 'Clienzo' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'clienzoApi', required: true }],
		properties: [resourceField, ...operationFields, businessIdField, ...postFields, ...mediaFields, ...commentFields],
	};

	methods = {
		loadOptions: {
			getBusinesses: loadBusinesses,
			getConnections: loadConnections,
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				let result: IDataObject | IDataObject[];

				if (resource === 'business') {
					const res = await clienzoApiRequest.call(this, 'GET', '/v1/businesses', undefined, undefined, undefined, i);
					result = (res.data as IDataObject[]) ?? [];
				} else {
					const businessId = String(this.getNodeParameter('businessId', i) || '').trim();
					if (!businessId) throw new NodeOperationError(this.getNode(), 'Pick a business.', { itemIndex: i });
					const at = (rest: string) => businessPath(businessId, rest);

					if (resource === 'account') {
						const res = await clienzoApiRequest.call(this, 'GET', at('/connections'), undefined, undefined, undefined, i);
						result = (res.data as IDataObject[]) ?? [];
					} else if (resource === 'post') {
						result = await runPost.call(this, operation, at, i);
					} else if (resource === 'media') {
						const url = this.getNodeParameter('url', i) as string;
						const options = this.getNodeParameter('options', i, {}) as IDataObject;
						const body: IDataObject = { url };
						if (options.name) body.name = options.name;
						const headers = options.idempotencyKey ? { 'Idempotency-Key': String(options.idempotencyKey) } : undefined;
						result = await clienzoApiRequest.call(this, 'POST', at('/media'), body, undefined, headers, i);
					} else if (resource === 'comment') {
						result = await runComment.call(this, operation, at, i);
					} else {
						throw new NodeOperationError(this.getNode(), `Unknown resource: ${resource}`, { itemIndex: i });
					}
				}

				const list = Array.isArray(result) ? result : [result];
				for (const json of list) returnData.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				throw asNodeError(this.getNode(), error, i);
			}
		}

		return [returnData];
	}
}

async function runPost(
	this: IExecuteFunctions,
	operation: string,
	at: (rest: string) => string,
	i: number,
): Promise<IDataObject | IDataObject[]> {
	if (operation === 'get') {
		const id = encodeURIComponent(this.getNodeParameter('postId', i) as string);
		return clienzoApiRequest.call(this, 'GET', at(`/posts/${id}`), undefined, undefined, undefined, i);
	}
	if (operation === 'delete') {
		const id = encodeURIComponent(this.getNodeParameter('postId', i) as string);
		return clienzoApiRequest.call(this, 'DELETE', at(`/posts/${id}`), undefined, undefined, undefined, i);
	}
	if (operation === 'retry') {
		const id = encodeURIComponent(this.getNodeParameter('postId', i) as string);
		return clienzoApiRequest.call(this, 'POST', at(`/posts/${id}/retry`), {}, undefined, undefined, i);
	}
	if (operation === 'getAll') {
		const returnAll = this.getNodeParameter('returnAll', i) as boolean;
		const limit = returnAll ? 0 : (this.getNodeParameter('limit', i) as number);
		const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
		const qs: IDataObject = {};
		if (filters.status) qs.status = filters.status;
		return clienzoApiRequestAllItems.call(this, at('/posts'), qs, returnAll, limit, i);
	}
	if (operation === 'create') {
		const { body, query, headers } = buildCreatePost.call(this, i);
		return clienzoApiRequest.call(this, 'POST', at('/posts'), body, query, headers, i);
	}
	throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`, { itemIndex: i });
}

function buildCreatePost(
	this: IExecuteFunctions,
	i: number,
): { body: IDataObject; query: IDataObject; headers?: IDataObject } {
	const body: IDataObject = {};

	// ---- schedule ----
	const schedule = this.getNodeParameter('schedule', i) as string;
	if (schedule === 'at') {
		const value = this.getNodeParameter('scheduledAt', i) as string;
		if (!value) throw new NodeOperationError(this.getNode(), 'Set Publish At, or pick another schedule.', { itemIndex: i });
		body.schedule = toZonedIso(String(value), this.getTimezone());
	} else {
		body.schedule = schedule;
	}

	// ---- content ----
	const text = this.getNodeParameter('text', i, '') as string;
	if (text) body.text = text;
	const media = toList(this.getNodeParameter('media', i, ''));
	if (media.length) body.media = media;

	const extra = this.getNodeParameter('additionalFields', i, {}) as IDataObject;
	for (const key of [
		'coverUrl', 'title', 'body', 'canonicalUrl', 'youtubeTitle', 'dailymotionTitle', 'dailymotionCategory',
		'dailymotionLanguage', 'firstComment',
	]) {
		if (typeof extra[key] === 'string' && extra[key] !== '') body[key] = extra[key];
	}
	if (extra.type && extra.type !== 'auto') body.type = extra.type;
	if (typeof extra.madeForKids === 'boolean') body.madeForKids = extra.madeForKids;
	if (extra.tags !== undefined && extra.tags !== '') body.tags = toList(extra.tags);

	// ---- targets ----
	const mode = this.getNodeParameter('targetMode', i) as string;
	if (mode === 'all') {
		body.targets = ['all'];
	} else {
		const picked = toList(this.getNodeParameter('targets', i, []));
		const settings = ((this.getNodeParameter('accountSettings', i, {}) as IDataObject).account ?? []) as IDataObject[];
		const objects = new Map<string, IDataObject>();
		for (const s of settings) {
			const connection = String(s.connection ?? '').trim();
			if (!connection) continue;
			const target: IDataObject = { connection };
			if (typeof s.text === 'string' && s.text !== '') target.text = s.text;
			const ownMedia = toList(s.media);
			if (ownMedia.length) target.media = ownMedia;
			if (typeof s.boardId === 'string' && s.boardId.trim()) target.boardId = s.boardId.trim();
			if (s.asReel === true) target.asReel = true;
			if (typeof s.privacy === 'string' && s.privacy) target.privacy = s.privacy;
			const tiktok: IDataObject = {};
			if (typeof s.tiktokPrivacy === 'string' && s.tiktokPrivacy) tiktok.privacy = s.tiktokPrivacy;
			const flags: Array<[string, string]> = [
				['tiktokAllowComment', 'allowComment'],
				['tiktokAllowDuet', 'allowDuet'],
				['tiktokAllowStitch', 'allowStitch'],
				['tiktokDisclose', 'disclose'],
				['tiktokYourBrand', 'yourBrand'],
				['tiktokBrandedContent', 'brandedContent'],
			];
			for (const [from, to] of flags) if (s[from] === true) tiktok[to] = true;
			if (typeof s.tiktokCoverMs === 'number' && s.tiktokCoverMs >= 0) tiktok.coverMs = s.tiktokCoverMs;
			if (Object.keys(tiktok).length) target.tiktok = tiktok;
			objects.set(connection, target);
		}
		const ids = [...picked, ...[...objects.keys()].filter((id) => !picked.includes(id))];
		if (!ids.length) {
			throw new NodeOperationError(this.getNode(), 'Pick at least one account, or choose All Accounts.', { itemIndex: i });
		}
		body.targets = ids.map((id) => objects.get(id) ?? id);
	}

	// ---- options ----
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const query: IDataObject = {};
	if (options.dryRun === true) query.dry_run = 'true';
	const headers = options.idempotencyKey ? { 'Idempotency-Key': String(options.idempotencyKey) } : undefined;
	return { body, query, headers };
}

async function runComment(
	this: IExecuteFunctions,
	operation: string,
	at: (rest: string) => string,
	i: number,
): Promise<IDataObject | IDataObject[]> {
	if (operation === 'getAll') {
		const returnAll = this.getNodeParameter('returnAll', i) as boolean;
		const limit = returnAll ? 0 : (this.getNodeParameter('limit', i) as number);
		const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
		const qs: IDataObject = {};
		if (filters.status) qs.status = filters.status;
		if (filters.since) qs.since = toZonedIso(String(filters.since), this.getTimezone());
		return clienzoApiRequestAllItems.call(this, at('/comments'), qs, returnAll, limit, i);
	}
	if (operation === 'sync') {
		return clienzoApiRequest.call(this, 'POST', at('/comments/sync'), {}, undefined, undefined, i);
	}
	const id = encodeURIComponent(this.getNodeParameter('commentId', i) as string);
	if (operation === 'get') return clienzoApiRequest.call(this, 'GET', at(`/comments/${id}`), undefined, undefined, undefined, i);
	if (operation === 'reply') {
		const text = this.getNodeParameter('text', i) as string;
		return clienzoApiRequest.call(this, 'POST', at(`/comments/${id}/reply`), { text }, undefined, undefined, i);
	}
	if (operation === 'setStatus') {
		const status = this.getNodeParameter('status', i) as string;
		return clienzoApiRequest.call(this, 'POST', at(`/comments/${id}/status`), { status }, undefined, undefined, i);
	}
	throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`, { itemIndex: i });
}
