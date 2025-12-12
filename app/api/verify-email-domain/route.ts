import { NextRequest, NextResponse } from 'next/server';
import { EmailDomainVerifier, type EmailDomainConfig } from '@/lib/verification/email-domain-verifier';

export async function POST(request: NextRequest) {
	try {
		const body = await request.json();
		const config: EmailDomainConfig = {
			postalHostname: body.postalHostname,
			domain: body.domain,
			mxHostname: body.mxHostname,
			dkimSelector: body.dkimSelector,
			dkimPublicKey: body.dkimPublicKey,
			dnsServers: body.dnsServers,
		};

		if (!config.postalHostname || !config.domain) {
			return NextResponse.json(
				{ error: 'postalHostname and domain are required' },
				{ status: 400 }
			);
		}

		const verifier = new EmailDomainVerifier(config);
		const results = await verifier.verify();

		return NextResponse.json({ results });
	} catch (error) {
		console.error('Error verifying email domain:', error);
		return NextResponse.json(
			{ error: error instanceof Error ? error.message : 'Unknown error' },
			{ status: 500 }
		);
	}
}

