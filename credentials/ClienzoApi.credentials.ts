import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class ClienzoApi implements ICredentialType {
	name = 'clienzoApi';

	displayName = 'Clienzo API';

	icon: Icon = { light: 'file:../icons/clienzo.svg', dark: 'file:../icons/clienzo.svg' };

	documentationUrl = 'https://clienzo.co/docs#authentication';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			placeholder: 'czk_live_...',
			description:
				'Create a key on the API Keys page of the Clienzo app (app.clienzo.co/api-keys). The Clienzo Trigger node also needs the webhooks:manage scope, which a key only gets when you pick it.',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.clienzo.co',
			description: 'Leave as it is unless you run your own copy of the Clienzo API for testing',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/v1/me',
			method: 'GET',
		},
	};
}
