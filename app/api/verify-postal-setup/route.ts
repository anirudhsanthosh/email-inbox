import { NextRequest, NextResponse } from 'next/server';
import { PostalSetupVerifier, type PostalSetupConfig } from '@/lib/verification/postal-setup-verifier';

export async function POST(request: NextRequest) {
	try {
		const body = await request.json();
		const config: PostalSetupConfig = {
			hostDomain: body.hostDomain,
			ipv4: body.ipv4,
			ipv6: body.ipv6,
			dnsServers: body.dnsServers,
		};

		if (!config.hostDomain) {
			return NextResponse.json(
				{ error: 'hostDomain is required' },
				{ status: 400 }
			);
		}

		const verifier = new PostalSetupVerifier(config);
		const results = await verifier.verify();

		return NextResponse.json({ results });
	} catch (error) {
		console.error('Error verifying postal setup:', error);
		return NextResponse.json(
			{ error: error instanceof Error ? error.message : 'Unknown error' },
			{ status: 500 }
		);
	}
}

