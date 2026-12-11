import { createHmac, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes } from 'n8n-workflow';

import { asNodeError, businessPath, clienzoApiRequest, loadBusinesses } from '../Clienzo/GenericFunctions';

// helpers/webhooks.js EVENT_TYPES in the Clienzo API.
const EVENTS = [
	{ name: 'Account Connection Expired', value: 'connection.expired', description: 'A connected account has to be reconnected' },
	{ name: 'Media Copy Failed', value: 'media.ingest_failed', description: 'An API request could not copy a file in from a URL' },
	{ name: 'Post Failed', value: 'post.failed', description: 'A post could not be published on any account' },
	{ name: 'Post Partially Published', value: 'post.partially_published', description: 'A post went out on some accounts and failed on others' },
	{ name: 'Post Published', value: 'post.published', description: 'A post went out on every account it targeted' },
	{ name: 'Post Scheduled', value: 'post.scheduled', description: 'A post was scheduled or moved to another time' },
];

// Clienzo signs `<t>.<body>`; a signature older than this is refused, as the API docs ask.
const TOLERANCE_S = 5 * 60;

export function verifyClienzoSignature(secret: string, rawBody: string, header: string, nowS: number): boolean {
	if (!secret || !header) return false;
	let t: number | null = null;
	const signatures: string[] = [];
	for (const part of header.split(',')) {
		const i = part.indexOf('=');
		if (i < 0) continue;
		const k = part.slice(0, i).trim();
		const v = part.slice(i + 1).trim();
		if (k === 't') t = Number(v);
		else if (k === 'v1' && /^[0-9a-f]{64}$/.test(v)) signatures.push(v);
	}
	if (t === null || !Number.isInteger(t) || Math.abs(nowS - t) > TOLERANCE_S || !signatures.length) return false;
	const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest();
	return signatures.some((s) => timingSafeEqual(Buffer.from(s, 'hex'), expected));
}

function isNotFound(error: unknown): boolean {
	return error instanceof NodeApiError && String(error.httpCode) === '404';
}

export class ClienzoTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Clienzo Trigger',
		name: 'clienzoTrigger',
		icon: { light: 'file:../../icons/clienzo.svg', dark: 'file:../../icons/clienzo.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description:
			'Starts the workflow when a Clienzo post, account or media event happens. Needs an API key with the webhooks:manage scope.',
		defaults: { name: 'Clienzo Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'clienzoApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName:
					'Your API key needs the webhooks:manage scope. Clienzo only sends to an https URL on a public address, so a local n8n on http://localhost cannot receive events.',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Business Name or ID',
				name: 'businessId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getBusinesses' },
				required: true,
				default: '',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				hint: 'The business whose events start this workflow',
			},
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				options: EVENTS,
				required: true,
				default: ['post.published', 'post.failed'],
			},
		],
	};

	methods = {
		loadOptions: {
			getBusinesses: loadBusinesses,
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (!staticData.webhookId) return false;
				const businessId = this.getNodeParameter('businessId') as string;
				try {
					const endpoint = await clienzoApiRequest.call(
						this,
						'GET',
						businessPath(businessId, `/webhooks/${encodeURIComponent(String(staticData.webhookId))}`),
					);
					const events = (this.getNodeParameter('events') as string[]).slice().sort().join(',');
					const sameEvents = ((endpoint.events as string[]) ?? []).slice().sort().join(',') === events;
					if (endpoint.url === this.getNodeWebhookUrl('default') && sameEvents && !endpoint.disabledAt && staticData.secret) {
						return true;
					}
					return false;
				} catch (error) {
					if (isNotFound(error)) {
						delete staticData.webhookId;
						delete staticData.secret;
						return false;
					}
					throw asNodeError(this.getNode(), error);
				}
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				const businessId = this.getNodeParameter('businessId') as string;
				const events = this.getNodeParameter('events') as string[];
				const url = this.getNodeWebhookUrl('default');
				const endpoint = await clienzoApiRequest.call(this, 'POST', businessPath(businessId, '/webhooks'), { url, events });
				if (!endpoint.id || !endpoint.secret) return false;
				staticData.webhookId = endpoint.id as string;
				staticData.secret = endpoint.secret as string;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (staticData.webhookId) {
					const businessId = this.getNodeParameter('businessId') as string;
					try {
						await clienzoApiRequest.call(
							this,
							'DELETE',
							businessPath(businessId, `/webhooks/${encodeURIComponent(String(staticData.webhookId))}`),
						);
					} catch (error) {
						if (!isNotFound(error)) return false;
					}
				}
				delete staticData.webhookId;
				delete staticData.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const staticData = this.getWorkflowStaticData('node');
		const secret = typeof staticData.secret === 'string' ? staticData.secret : '';
		const header = String(this.getHeaderData()['clienzo-signature'] ?? '');
		const raw = (req as unknown as { rawBody?: Buffer | string }).rawBody;
		const rawBody = raw !== undefined ? raw.toString() : JSON.stringify(req.body ?? {});

		if (!verifyClienzoSignature(secret, rawBody, header, Math.floor(Date.now() / 1000))) {
			const res = this.getResponseObject();
			res.status(401).send('Invalid Clienzo-Signature').end();
			return { noWebhookResponse: true };
		}

		const body = this.getBodyData() as IDataObject;
		const events = this.getNodeParameter('events') as string[];
		if (typeof body.type === 'string' && !events.includes(body.type)) return {};

		return { workflowData: [this.helpers.returnJsonArray(body)] };
	}
}
