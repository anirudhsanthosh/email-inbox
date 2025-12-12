import dns from "node:dns/promises";
import dnsSync from "node:dns";

export interface VerificationResult {
	record: string;
	status: "pass" | "fail" | "skip";
	message: string;
	expected?: string;
	actual?: string;
	description?: string;
	recordType?: string;
}

export interface PostalSetupConfig {
	hostDomain: string;
	ipv4?: string[];
	ipv6?: string[];
	dnsServers?: string[];
}

export class PostalSetupVerifier {
	private hostDomain: string;
	private ipv4?: string[];
	private ipv6?: string[];
	private results: VerificationResult[] = [];

	constructor(config: PostalSetupConfig) {
		this.hostDomain = config.hostDomain;
		this.ipv4 = config.ipv4;
		this.ipv6 = config.ipv6;

		const dnsServers =
			config.dnsServers || [
				"1.1.1.1",
				"1.0.0.1",
				"8.8.8.8",
				"8.8.4.4",
			];
		dnsSync.setServers(dnsServers);
	}

	async verify(): Promise<VerificationResult[]> {
		this.results = [];

		if (this.ipv4 && this.ipv4.length > 0) {
			await this.verifyARecord(this.hostDomain, this.ipv4);
		}

		if (this.ipv6 && this.ipv6.length > 0) {
			await this.verifyAAAARecord(this.hostDomain, this.ipv6);
		}

		await this.verifySpfSpfRecord();
		await this.verifyRpSpfRecord();
		await this.verifyHostSpfRecord();

		if (this.ipv4 && this.ipv4.length > 0) {
			await this.verifyARecord(`rp.${this.hostDomain}`, this.ipv4);
		}

		if (this.ipv6 && this.ipv6.length > 0) {
			await this.verifyAAAARecord(`rp.${this.hostDomain}`, this.ipv6);
		}

		await this.verifyMxRecord();
		await this.verifyDkimRecord();

		return this.results;
	}

	private async verifyARecord(domain: string, expectedIps: string[]) {
		const isRpDomain = domain.startsWith("rp.");
		try {
			const addresses = await dns.resolve4(domain);
			const found = expectedIps.some((ip) => addresses.includes(ip));
			const foundIps = expectedIps.filter((ip) => addresses.includes(ip));
			const missingIps = expectedIps.filter((ip) => !addresses.includes(ip));

			this.results.push({
				record: `${domain}`,
				recordType: "A",
				status: found ? "pass" : "fail",
				message: found
					? `A record found with ${foundIps.length > 1 ? `some` : `the`} expected IPv4 address${foundIps.length > 1 ? `es` : ``}${missingIps.length > 0 ? ` (${missingIps.length} missing)` : ``}`
					: `A record does not match any expected IPv4 address`,
				description: isRpDomain
					? `A record for return path domain. Points to the IPv4 address of the postal server for return path handling.`
					: `A record for postal hostname. Points to the IPv4 address of the postal server for API, management interface, and SMTP access.`,
				expected: expectedIps.join(", "),
				actual: addresses.join(", ") || "not found",
			});
		} catch (error) {
			this.results.push({
				record: `${domain}`,
				recordType: "A",
				status: "fail",
				message: `Failed to resolve A record: ${error instanceof Error ? error.message : String(error)}`,
				description: isRpDomain
					? `A record for return path domain. Points to the IPv4 address of the postal server for return path handling.`
					: `A record for postal hostname. Points to the IPv4 address of the postal server for API, management interface, and SMTP access.`,
				expected: expectedIps.join(", "),
				actual: "not found",
			});
		}
	}

	private async verifyAAAARecord(domain: string, expectedIps: string[]) {
		const isRpDomain = domain.startsWith("rp.");
		try {
			const addresses = await dns.resolve6(domain);
			const found = expectedIps.some((ip) => addresses.includes(ip));
			const foundIps = expectedIps.filter((ip) => addresses.includes(ip));
			const missingIps = expectedIps.filter((ip) => !addresses.includes(ip));

			this.results.push({
				record: `${domain}`,
				recordType: "AAAA",
				status: found ? "pass" : "fail",
				message: found
					? `AAAA record found with ${foundIps.length > 1 ? `some` : `the`} expected IPv6 address${foundIps.length > 1 ? `es` : ``}${missingIps.length > 0 ? ` (${missingIps.length} missing)` : ``}`
					: `AAAA record does not match any expected IPv6 address`,
				description: isRpDomain
					? `AAAA record for return path domain. Points to the IPv6 address of the postal server for return path handling.`
					: `AAAA record for postal hostname. Points to the IPv6 address of the postal server for API, management interface, and SMTP access.`,
				expected: expectedIps.join(", "),
				actual: addresses.join(", ") || "not found",
			});
		} catch (error) {
			this.results.push({
				record: `${domain}`,
				recordType: "AAAA",
				status: "fail",
				message: `Failed to resolve AAAA record: ${error instanceof Error ? error.message : String(error)}`,
				description: isRpDomain
					? `AAAA record for return path domain. Points to the IPv6 address of the postal server for return path handling.`
					: `AAAA record for postal hostname. Points to the IPv6 address of the postal server for API, management interface, and SMTP access.`,
				expected: expectedIps.join(", "),
				actual: "not found",
			});
		}
	}

	private async getTxtRecords(domain: string): Promise<string[]> {
		try {
			const records = await dns.resolveTxt(domain);
			return records.map((txt) => txt.join(""));
		} catch (error) {
			return [];
		}
	}

	private hasValidAllQualifier(spfRecord: string): boolean {
		const normalized = spfRecord.toLowerCase().trim();
		return /\s-all\s*$/.test(normalized) || /\s~all\s*$/.test(normalized);
	}

	private async verifySpfSpfRecord() {
		const spfDomain = `spf.${this.hostDomain}`;
		const txtRecords = await this.getTxtRecords(spfDomain);

		const spfRecord = txtRecords.find((txt) =>
			txt.toLowerCase().startsWith("v=spf1"),
		);

		if (!spfRecord) {
			const expectedIpv4 = this.ipv4 && this.ipv4.length > 0 ? this.ipv4.map((ip) => `ip4:${ip}`).join(" ") : "";
			const expectedIpv6 = this.ipv6 && this.ipv6.length > 0 ? this.ipv6.map((ip) => `ip6:${ip}`).join(" ") : "";
			const expected = `v=spf1 ${expectedIpv4} ${expectedIpv6} ~all (or -all)`.trim().replace(/\s+/g, " ");

			this.results.push({
				record: `${spfDomain}`,
				recordType: "TXT (SPF)",
				status: "fail",
				message: `SPF record not found for ${spfDomain}`,
				description: `Global SPF record for postal server. Allows domains to reference this record instead of individually listing server IPs. Makes future IP changes easier.`,
				expected: expected,
				actual: "not found",
			});
			return;
		}

		const hasIpv4 =
			this.ipv4 &&
			this.ipv4.length > 0 &&
			this.ipv4.some(
				(ip) =>
					spfRecord.includes(`ip4:${ip}`) ||
					spfRecord.includes(`ip4:${ip}/32`) ||
					spfRecord.includes(`ip4:${ip}/`),
			);
		const hasIpv6 =
			this.ipv6 &&
			this.ipv6.length > 0 &&
			this.ipv6.some(
				(ip) =>
					spfRecord.includes(`ip6:${ip}`) ||
					spfRecord.includes(`ip6:${ip}/128`) ||
					spfRecord.includes(`ip6:${ip}/`),
			);

		const hasValidAll = this.hasValidAllQualifier(spfRecord);

		const isValid = (!this.ipv4 || this.ipv4.length === 0 || hasIpv4) && (!this.ipv6 || this.ipv6.length === 0 || hasIpv6) && hasValidAll;

		const expectedIpv4 = this.ipv4 && this.ipv4.length > 0 ? this.ipv4.map((ip) => `ip4:${ip}`).join(" ") : "";
		const expectedIpv6 = this.ipv6 && this.ipv6.length > 0 ? this.ipv6.map((ip) => `ip6:${ip}`).join(" ") : "";
		const expected = `v=spf1 ${expectedIpv4} ${expectedIpv6} ~all (or -all)`.trim().replace(/\s+/g, " ");

		this.results.push({
			record: `${spfDomain}`,
			recordType: "TXT (SPF)",
			status: isValid ? "pass" : "fail",
			message: isValid
				? `SPF record found and contains required IP addresses`
				: `SPF record found but missing required IP addresses`,
			description: `Global SPF record for postal server. Allows domains to reference this record instead of individually listing server IPs. Makes future IP changes easier.`,
			expected: expected,
			actual: spfRecord,
		});
	}

	private async verifyRpSpfRecord() {
		const rpDomain = `rp.${this.hostDomain}`;
		const txtRecords = await this.getTxtRecords(rpDomain);

		const spfRecord = txtRecords.find((txt) =>
			txt.toLowerCase().startsWith("v=spf1"),
		);

		if (!spfRecord) {
			this.results.push({
				record: `${rpDomain}`,
				recordType: "TXT (SPF)",
				status: "fail",
				message: `SPF record not found for ${rpDomain} (or -all, - takes precedence)`,
				description: `SPF record for return path domain. Authorizes which servers can send email using this return path domain. Must include the global SPF record via include: mechanism.`,
				expected: `v=spf1 a mx include:spf.${this.hostDomain} ~all`,
				actual: "not found",
			});
			return;
		}

		const includesSpf = spfRecord.includes(`include:spf.${this.hostDomain}`);
		const includesMx = /\bmx\b/.test(spfRecord.toLowerCase());
		const includesA = /\ba\b/.test(spfRecord.toLowerCase());
		const hasValidAll = this.hasValidAllQualifier(spfRecord);

		const isValid = includesSpf && includesMx && includesA && hasValidAll;

		this.results.push({
			record: `${rpDomain}`,
			recordType: "TXT (SPF)",
			status: isValid ? "pass" : "fail",
			message: isValid
				? `SPF record found and includes required mechanisms (or -all, - takes precedence)`
				: `SPF record found but missing required mechanisms (should use include:spf.${this.hostDomain}) (or -all, - takes precedence)`,
			description: `SPF record for return path domain. Authorizes which servers can send email using this return path domain. Must include the global SPF record via include: mechanism.`,
			expected: `v=spf1 a mx include:spf.${this.hostDomain} ~all`,
			actual: spfRecord,
		});
	}

	private async verifyHostSpfRecord() {
		const txtRecords = await this.getTxtRecords(this.hostDomain);
		const spfRecord = txtRecords.find((txt) =>
			txt.toLowerCase().startsWith("v=spf1"),
		);

		if (!spfRecord) {
			this.results.push({
				record: `${this.hostDomain}`,
				recordType: "TXT (SPF)",
				status: "skip",
				message: `SPF record not found for ${this.hostDomain} (not required by Postal docs, but may be needed for your setup)`,
				description: `SPF record for the root postal hostname. Optional - not in official Postal documentation but may be needed depending on your email setup.`,
				expected: `SPF record including spf.${this.hostDomain}, mx, a (optional)`,
				actual: "not found",
			});
			return;
		}

		const includesSpf =
			spfRecord.includes(`include:spf.${this.hostDomain}`) ||
			spfRecord.includes(`spf.${this.hostDomain}`);
		const includesMx = /\bmx\b/.test(spfRecord.toLowerCase());
		const includesA = /\ba\b/.test(spfRecord.toLowerCase());
		const hasValidAll = this.hasValidAllQualifier(spfRecord);

		const isValid = includesSpf && includesMx && includesA && hasValidAll;

		this.results.push({
			record: `${this.hostDomain}`,
			recordType: "TXT (SPF)",
			status: isValid ? "pass" : "fail",
			message: isValid
				? `SPF record found and includes required mechanisms`
				: `SPF record found but missing required mechanisms`,
			description: `SPF record for the root postal hostname. Optional - not in official Postal documentation but may be needed depending on your email setup.`,
			expected: `SPF record including spf.${this.hostDomain}, mx, a (optional - not in Postal docs)`,
			actual: spfRecord,
		});
	}

	private async verifyMxRecord() {
		const rpDomain = `rp.${this.hostDomain}`;
		try {
			const mxRecords = await dns.resolveMx(rpDomain);

			const found = mxRecords.some(
				(mx) => mx.exchange.toLowerCase() === this.hostDomain.toLowerCase(),
			);

			const mxList = mxRecords.map((mx) => `${mx.priority} ${mx.exchange}`).join(", ");

			this.results.push({
				record: `${rpDomain}`,
				recordType: "MX",
				status: found ? "pass" : "fail",
				message: found
					? `MX record found pointing to ${this.hostDomain}`
					: `MX record does not point to ${this.hostDomain}`,
				description: `MX record for return path domain. Specifies the mail server that handles email for the return path domain. Must point to the postal hostname.`,
				expected: this.hostDomain,
				actual: mxList || "not found",
			});
		} catch (error) {
			this.results.push({
				record: `${rpDomain}`,
				recordType: "MX",
				status: "fail",
				message: `Failed to resolve MX record: ${error instanceof Error ? error.message : String(error)}`,
				description: `MX record for return path domain. Specifies the mail server that handles email for the return path domain. Must point to the postal hostname.`,
				expected: this.hostDomain,
				actual: "not found",
			});
		}
	}

	private async verifyDkimRecord() {
		const dkimDomain = `postal._domainkey.rp.${this.hostDomain}`;
		const txtRecords = await this.getTxtRecords(dkimDomain);

		const dkimRecord = txtRecords.find(
			(txt) =>
				txt.toLowerCase().includes("v=dkim1") ||
				txt.includes("k=") ||
				txt.includes("p="),
		);

		if (!dkimRecord) {
			this.results.push({
				record: `${dkimDomain}`,
				recordType: "TXT (DKIM)",
				status: "fail",
				message: `DKIM record not found for ${dkimDomain}`,
				description: `DKIM public key record for email signing. Used to verify email authenticity. This record is located on the return path domain (rp.${this.hostDomain}).`,
				expected: "Valid DKIM record (v=DKIM1; k=selector; p=public-key)",
				actual: "not found",
			});
			return;
		}

		this.results.push({
			record: `${dkimDomain}`,
			recordType: "TXT (DKIM)",
			status: "pass",
			message: `DKIM record found`,
			description: `DKIM public key record for email signing. Used to verify email authenticity. This record is located on the return path domain (rp.${this.hostDomain}).`,
			expected: "Valid DKIM record (v=DKIM1; k=selector; p=public-key)",
			actual: dkimRecord,
		});
	}
}

