import type { INodeProperties } from 'n8n-workflow';

export const businessIdField: INodeProperties = {
	displayName: 'Business Name or ID',
	name: 'businessId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getBusinesses' },
	required: true,
	default: '',
	description:
		'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	hint: 'The Clienzo business (client) to act for',
	displayOptions: { hide: { resource: ['business'] } },
};

export const resourceField: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Account', value: 'account', description: 'A connected social account' },
		{ name: 'Business', value: 'business' },
		{ name: 'Comment', value: 'comment', description: 'A comment in the Clienzo inbox' },
		{ name: 'Media', value: 'media' },
		{ name: 'Post', value: 'post' },
	],
	default: 'post',
};

export const operationFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['post'] } },
		options: [
			{ name: 'Create', value: 'create', description: 'Create a post: draft, scheduled or now', action: 'Create a post' },
			{ name: 'Delete', value: 'delete', description: 'Cancel a post that has not gone out', action: 'Delete a post' },
			{ name: 'Get', value: 'get', description: 'Get a post with its results and metrics', action: 'Get a post' },
			{ name: 'Get Many', value: 'getAll', description: 'Get many posts, newest first', action: 'Get many posts' },
			{
				name: 'Retry Failed Accounts',
				value: 'retry',
				description: 'Publish a post again to the accounts it failed on',
				action: 'Retry a post on its failed accounts',
			},
		],
		default: 'create',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['media'] } },
		options: [
			{
				name: 'Upload From URL',
				value: 'upload',
				description: 'Copy an image or video from a URL into the media library',
				action: 'Upload media from a URL',
			},
		],
		default: 'upload',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['comment'] } },
		options: [
			{ name: 'Get', value: 'get', description: 'Get a comment', action: 'Get a comment' },
			{ name: 'Get Many', value: 'getAll', description: 'Get many comments, newest first', action: 'Get many comments' },
			{ name: 'Reply', value: 'reply', description: 'Reply to a comment on its network', action: 'Reply to a comment' },
			{ name: 'Set Status', value: 'setStatus', description: 'Mark a comment open or done', action: 'Set the status of a comment' },
			{ name: 'Sync', value: 'sync', description: 'Ask the networks for new comments now', action: 'Sync comments' },
		],
		default: 'getAll',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['account'] } },
		options: [
			{ name: 'Get Many', value: 'getAll', description: 'Get the connected accounts of a business', action: 'Get many accounts' },
		],
		default: 'getAll',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['business'] } },
		options: [
			{ name: 'Get Many', value: 'getAll', description: 'Get the businesses this API key can use', action: 'Get many businesses' },
		],
		default: 'getAll',
	},
];

const TIKTOK_PRIVACY = [
	{ name: 'Not Set', value: '' },
	{ name: 'Followers', value: 'FOLLOWER_OF_CREATOR' },
	{ name: 'Friends', value: 'MUTUAL_FOLLOW_FRIENDS' },
	{ name: 'Only Me', value: 'SELF_ONLY' },
	{ name: 'Public', value: 'PUBLIC_TO_EVERYONE' },
];

const DAILYMOTION_CATEGORIES = [
	'animals', 'auto', 'creation', 'fun', 'kids', 'lifestyle', 'music', 'news', 'people', 'school',
	'shortfilms', 'sport', 'tech', 'travel', 'tv', 'videogames', 'webcam',
].map((c) => ({ name: c, value: c }));

const postCreate = { resource: ['post'], operation: ['create'] };

export const postFields: INodeProperties[] = [
	// ---- create ----
	{
		displayName: 'Accounts',
		name: 'targetMode',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: postCreate },
		options: [
			{
				name: 'Selected Accounts',
				value: 'selected',
				description: 'Pick the connected accounts to post to',
			},
			{
				name: 'All Accounts',
				value: 'all',
				description: 'Every active account that can take this post. Pinterest and TikTok are never included.',
			},
		],
		default: 'selected',
	},
	{
		displayName: 'Account Names or IDs',
		name: 'targets',
		type: 'multiOptions',
		typeOptions: { loadOptionsMethod: 'getConnections', loadOptionsDependsOn: ['businessId'] },
		default: [],
		description:
		'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
		hint: 'Connected accounts of the business to post to',
		displayOptions: { show: { ...postCreate, targetMode: ['selected'] } },
	},
	{
		displayName: 'Text',
		name: 'text',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		description: 'The caption every account uses unless it has its own in Account Settings. Required for a text post.',
		displayOptions: { show: postCreate },
	},
	{
		displayName: 'Media URLs',
		name: 'media',
		type: 'string',
		default: '',
		placeholder: 'https://example.com/photo.jpg',
		description:
			'Image or video URLs, separated by commas or new lines. URLs from outside your Clienzo media library are copied in first, which needs the media:write scope.',
		displayOptions: { show: postCreate },
	},
	{
		displayName: 'Schedule',
		name: 'schedule',
		type: 'options',
		displayOptions: { show: postCreate },
		options: [
			{ name: 'Save as Draft', value: 'draft', description: 'Save without scheduling. Nothing is published.' },
			{ name: 'Publish Now', value: 'now', description: 'Publish right away to the real accounts' },
			{ name: 'At a Date and Time', value: 'at', description: 'Schedule for a time' },
		],
		default: 'draft',
	},
	{
		displayName: 'Publish At',
		name: 'scheduledAt',
		type: 'dateTime',
		required: true,
		default: '',
		description:
			"When to publish. A time without a timezone is read in the workflow's timezone. A time more than a minute in the past is refused.",
		displayOptions: { show: { ...postCreate, schedule: ['at'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: postCreate },
		options: [
			{
				displayName: 'Article Body',
				name: 'body',
				type: 'string',
				typeOptions: { rows: 6 },
				default: '',
				description: 'Article only, required there. Markdown.',
			},
			{
				displayName: 'Article Canonical URL',
				name: 'canonicalUrl',
				type: 'string',
				default: '',
				description: 'Article only. Must start with http:// or https://.',
			},
			{
				displayName: 'Article Tags',
				name: 'tags',
				type: 'string',
				default: '',
				description: 'Article only. Up to 4, separated by commas.',
			},
			{
				displayName: 'Article Title',
				name: 'title',
				type: 'string',
				default: '',
				description: 'Article only, required there',
			},
			{
				displayName: 'Cover URL',
				name: 'coverUrl',
				type: 'string',
				default: '',
				description: 'On a video post, the cover image. On an article, the header image.',
			},
			{
				displayName: 'Dailymotion Category',
				name: 'dailymotionCategory',
				type: 'options',
				options: DAILYMOTION_CATEGORIES,
				default: 'news',
				description: 'Video to Dailymotion: the category',
			},
			{
				displayName: 'Dailymotion Language',
				name: 'dailymotionLanguage',
				type: 'string',
				default: '',
				placeholder: 'en',
				description: 'Video to Dailymotion: the spoken language as a two-letter code',
			},
			{
				displayName: 'Dailymotion Title',
				name: 'dailymotionTitle',
				type: 'string',
				default: '',
				description: 'Video to Dailymotion: the video title, up to 255 characters',
			},
			{
				displayName: 'First Comment',
				name: 'firstComment',
				type: 'string',
				typeOptions: { rows: 2 },
				default: '',
				description:
					'Posted as a comment on the post right after it is published, on the networks that allow one. Not allowed on articles.',
			},
			{
				displayName: 'Made for Kids',
				name: 'madeForKids',
				type: 'boolean',
				default: false,
				description: 'Whether the video is made for kids (YouTube and Dailymotion)',
			},
			{
				displayName: 'Post Type',
				name: 'type',
				type: 'options',
				options: [
					{ name: 'Article', value: 'article' },
					{ name: 'Auto', value: 'auto', description: 'Decided from the media URLs' },
					{ name: 'Image', value: 'image' },
					{ name: 'Text', value: 'text' },
					{ name: 'Video', value: 'video' },
				],
				default: 'auto',
			},
			{
				displayName: 'YouTube Title',
				name: 'youtubeTitle',
				type: 'string',
				default: '',
				description: 'Video to YouTube: the video title, up to 100 characters. Without it, the first line of the text is used.',
			},
		],
	},
	{
		displayName: 'Account Settings',
		name: 'accountSettings',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Account Setting',
		default: {},
		description:
			'Per-account caption, media and network options. An account set here is posted to even if it is not picked above. Pinterest needs a board and TikTok needs a privacy choice (unless saved as a draft).',
		displayOptions: { show: { ...postCreate, targetMode: ['selected'] } },
		options: [
			{
				displayName: 'Account',
				name: 'account',
				values: [
					{
						displayName: 'Account Name or ID',
						name: 'connection',
						type: 'options',
						typeOptions: { loadOptionsMethod: 'getConnections', loadOptionsDependsOn: ['businessId'] },
						default: '',
						description:
							'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
					},
					{
						displayName: 'Caption',
						name: 'text',
						type: 'string',
						typeOptions: { rows: 3 },
						default: '',
						description:
							"This network's own caption instead of the main text. Every account on the same network shares it.",
					},
					{
						displayName: 'Facebook: Post as Reel',
						name: 'asReel',
						type: 'boolean',
						default: false,
						description: 'Whether to post a Facebook video as a Reel',
					},
					{
						displayName: 'Media URLs',
						name: 'media',
						type: 'string',
						default: '',
						description: "This network's own media, separated by commas or new lines",
					},
					{
						displayName: 'Pinterest: Board ID',
						name: 'boardId',
						type: 'string',
						default: '',
						description: "Required for Pinterest: the board's ID from Pinterest",
					},
					{
						displayName: 'TikTok: Allow Comments',
						name: 'tiktokAllowComment',
						type: 'boolean',
						default: false,
						description: 'Whether to allow comments on the TikTok post',
					},
					{
						displayName: 'TikTok: Allow Duet',
						name: 'tiktokAllowDuet',
						type: 'boolean',
						default: false,
						description: 'Whether to allow duets',
					},
					{
						displayName: 'TikTok: Allow Stitch',
						name: 'tiktokAllowStitch',
						type: 'boolean',
						default: false,
						description: 'Whether to allow stitches',
					},
					{
						displayName: 'TikTok: Branded Content',
						name: 'tiktokBrandedContent',
						type: 'boolean',
						default: false,
						description: 'Whether the post is a paid partnership',
					},
					{
						displayName: 'TikTok: Cover Frame (Ms)',
						name: 'tiktokCoverMs',
						type: 'number',
						default: -1,
						description: 'The video frame used as the cover, in milliseconds. -1 lets TikTok pick.',
					},
					{
						displayName: 'TikTok: Disclose Promotion',
						name: 'tiktokDisclose',
						type: 'boolean',
						default: false,
						description: 'Whether the post promotes something',
					},
					{
						displayName: 'TikTok: Privacy',
						name: 'tiktokPrivacy',
						type: 'options',
						options: TIKTOK_PRIVACY,
						default: '',
						description: 'Who can see the TikTok post. Required to schedule or publish on TikTok. Ask the account owner.',
					},
					{
						displayName: 'TikTok: Your Brand',
						name: 'tiktokYourBrand',
						type: 'boolean',
						default: false,
						description: 'Whether the post promotes your own business',
					},
					{
						displayName: 'YouTube: Privacy',
						name: 'privacy',
						type: 'options',
						options: [
							{ name: 'Not Set', value: '' },
							{ name: 'Private', value: 'private' },
							{ name: 'Public', value: 'public' },
							{ name: 'Unlisted', value: 'unlisted' },
						],
						default: '',
					},
				],
			},
		],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: postCreate },
		options: [
			{
				displayName: 'Dry Run',
				name: 'dryRun',
				type: 'boolean',
				default: false,
				description: 'Whether to only check the post. Nothing is saved, copied or counted.',
			},
			{
				displayName: 'Idempotency Key',
				name: 'idempotencyKey',
				type: 'string',
				default: '',
				description:
					'A unique value for this post. Sending the same key and body again within 24 hours returns the first answer instead of creating a second post.',
			},
		],
	},

	// ---- get / delete / retry ----
	{
		displayName: 'Post ID',
		name: 'postId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['post'], operation: ['get', 'delete', 'retry'] } },
	},

	// ---- getAll ----
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { resource: ['post', 'comment'], operation: ['getAll'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['post', 'comment'], operation: ['getAll'], returnAll: [false] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['post'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				options: [
					{ name: 'Draft', value: 'draft' },
					{ name: 'Failed', value: 'failed' },
					{ name: 'Published', value: 'published', description: 'Includes partially published posts' },
					{ name: 'Publishing', value: 'publishing' },
					{ name: 'Scheduled', value: 'scheduled' },
				],
				default: 'scheduled',
			},
		],
	},
];

export const mediaFields: INodeProperties[] = [
	{
		displayName: 'URL',
		name: 'url',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'https://example.com/photo.jpg',
		description: 'The https address of a JPEG, PNG, WebP, GIF, MP4, MOV or WebM file',
		displayOptions: { show: { resource: ['media'], operation: ['upload'] } },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['media'], operation: ['upload'] } },
		options: [
			{
				displayName: 'Idempotency Key',
				name: 'idempotencyKey',
				type: 'string',
				default: '',
				description: 'A unique value for this upload, so a retried request does not copy the file twice',
			},
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				description: 'A name for the file in the media library, up to 100 characters',
			},
		],
	},
];

export const commentFields: INodeProperties[] = [
	{
		displayName: 'Comment ID',
		name: 'commentId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['comment'], operation: ['get', 'reply', 'setStatus'] } },
	},
	{
		displayName: 'Text',
		name: 'text',
		type: 'string',
		typeOptions: { rows: 3 },
		required: true,
		default: '',
		description: 'The reply to post on the network. It is public once sent.',
		displayOptions: { show: { resource: ['comment'], operation: ['reply'] } },
	},
	{
		displayName: 'Status',
		name: 'status',
		type: 'options',
		options: [
			{ name: 'Done', value: 'done' },
			{ name: 'Open', value: 'open' },
		],
		default: 'done',
		description: 'Clienzo bookkeeping only. Nothing is sent to the network.',
		displayOptions: { show: { resource: ['comment'], operation: ['setStatus'] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['comment'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'Since',
				name: 'since',
				type: 'dateTime',
				default: '',
				description: 'Only comments made at or after this time',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				options: [
					{ name: 'Done', value: 'done' },
					{ name: 'Open', value: 'open' },
				],
				default: 'open',
			},
		],
	},
];
