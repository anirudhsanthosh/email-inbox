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

export interface EmailDomainConfig {
	postalHostname: string;
	domain: string;
	mxHostname?: string;
	dkimSelector?: string;
	dkimPublicKey?: string;
	dnsServers?: string[];
}

export class EmailDomainVerifier {
	private postalHostname: string;
	private domain: string;
	private mxHostname?: string;
	private dkimSelector?: string;
	private dkimPublicKey?: string;
	private results: VerificationResult[] = [];

	constructor(config: EmailDomainConfig) {
		this.postalHostname = config.postalHostname;
		this.domain = config.domain;
		this.mxHostname = config.mxHostname;
		this.dkimSelector = config.dkimSelector;
		this.dkimPublicKey = config.dkimPublicKey;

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

		if (this.mxHostname) {
			await this.verifyMxRecord();
		} else {
			await this.verifyMxRecordWithoutExpected();
		}

		await this.verifyDmarcRecord();
		await this.verifyPSRPCname();
		await this.verifyDomainSpfRecord();
		await this.verifyPsrpSpfRecord();

		// Verify default DKIM record (default._domainkey.<domain>)
		await this.verifyDefaultDkimRecord();

		if (this.dkimSelector) {
			await this.verifyDkimRecord();
		} else {
			this.results.push({
				record: `<selector>._domainkey.${this.domain}`,
				recordType: "TXT (DKIM)",
				status: "skip",
				message: `DKIM verification skipped (selector not provided)`,
				description: `DKIM public key record for email signing. Used to verify email authenticity. Postal allocates a custom selector when domains are added to the system. This record is on the domain (${this.domain}), not the postal hostname.`,
				expected: `v=DKIM1; t=s; h=sha256; p=<public-key> (selector and key provided by Postal when domain is added)`,
				actual: "not checked",
			});
		}

		return this.results;
	}

	private async getTxtRecords(domain: string): Promise<string[]> {
		try {
			const records = await dns.resolveTxt(domain);
			return records.map((txt) => txt.join(""));
		} catch (error) {
			return [];
		}
	}

	private async verifyDmarcRecord() {
		await this.verifyDmarcRecordForDomain(this.domain);
		await this.verifyDmarcRecordForDomain(`psrp.${this.domain}`);
	}

	private async verifyDmarcRecordForDomain(domain: string) {
		const dmarcDomain = `_dmarc.${domain}`;
		const txtRecords = await this.getTxtRecords(dmarcDomain);

		const dmarcRecord = txtRecords.find((txt) =>
			txt.toLowerCase().startsWith("v=dmarc1"),
		);

		if (!dmarcRecord) {
			this.results.push({
				record: `${dmarcDomain}`,
				recordType: "TXT (DMARC)",
				status: "fail",
				message: `DMARC record not found for ${dmarcDomain}`,
				description: `DMARC policy record for ${domain}. Defines how email receivers should handle emails that fail SPF/DKIM checks.`,
				expected: `v=DMARC1; p=quarantine; pct=1; aspf=r; sp=none; rua=mailto:report@outboundserve.com;`,
				actual: "not found",
			});
			return;
		}

		const normalized = dmarcRecord.toLowerCase();
		const hasVersion = normalized.includes("v=dmarc1");
		const hasPolicy = normalized.includes("p=quarantine");
		const hasPct = normalized.includes("pct=1");
		const hasAspf = normalized.includes("aspf=r");
		const hasSp = normalized.includes("sp=none");
		const hasRua = normalized.includes("rua=mailto:report@outboundserve.com");

		const isValid =
			hasVersion && hasPolicy && hasPct && hasAspf && hasSp && hasRua;

		this.results.push({
			record: `${dmarcDomain}`,
			recordType: "TXT (DMARC)",
			status: isValid ? "pass" : "fail",
			message: isValid
				? `DMARC record found with required components`
				: `DMARC record found but missing required components`,
			description: `DMARC policy record for ${domain}. Defines how email receivers should handle emails that fail SPF/DKIM checks.`,
			expected: `v=DMARC1; p=quarantine; pct=1; aspf=r; sp=none; rua=mailto:report@outboundserve.com;`,
			actual: dmarcRecord,
		});

		await this.verifyDmarcExternalDomains(dmarcRecord, domain);
	}

	private async verifyDmarcExternalDomains(
		dmarcRecord: string,
		dmarcDomain: string,
	) {
		const ruaMatches = dmarcRecord.match(/rua=([^;]+)/gi);
		const rufMatches = dmarcRecord.match(/ruf=([^;]+)/gi);

		const externalDomains = new Set<string>();

		if (ruaMatches) {
			for (const rua of ruaMatches) {
				const emailMatches = rua.match(/mailto:([^!@]+@([^\s!;]+))/gi);
				if (emailMatches) {
					for (const email of emailMatches) {
						const domainMatch = email.match(/@([^\s!;]+)/i);
						if (domainMatch && domainMatch[1]) {
							const domain = domainMatch[1].toLowerCase();
							if (
								domain !== this.domain.toLowerCase() &&
								domain !== `psrp.${this.domain}`.toLowerCase()
							) {
								externalDomains.add(domain);
							}
						}
					}
				}
			}
		}

		if (rufMatches) {
			for (const ruf of rufMatches) {
				const emailMatches = ruf.match(/mailto:([^!@]+@([^\s!;]+))/gi);
				if (emailMatches) {
					for (const email of emailMatches) {
						const domainMatch = email.match(/@([^\s!;]+)/i);
						if (domainMatch && domainMatch[1]) {
							const domain = domainMatch[1].toLowerCase();
							if (
								domain !== this.domain.toLowerCase() &&
								domain !== `psrp.${this.domain}`.toLowerCase()
							) {
								externalDomains.add(domain);
							}
						}
					}
				}
			}
		}

		for (const externalDomain of externalDomains) {
			await this.verifyExternalDomainAcceptsReports(
				externalDomain,
				dmarcDomain,
			);
		}
	}

	private async verifyExternalDomainAcceptsReports(
		domain: string,
		dmarcSourceDomain: string,
	) {
		try {
			const mxRecords = await dns.resolveMx(domain);
			if (mxRecords.length === 0) {
				this.results.push({
					record: `DMARC External Domain MX ${domain} (from ${dmarcSourceDomain})`,
					status: "fail",
					message: `External domain ${domain} has no MX records - cannot accept DMARC reports`,
					expected: "MX records to accept email reports",
					actual: "no MX records found",
				});
				return;
			}

			const authRecord1 = `${this.domain}._report._dmarc.${domain}`;
			const authRecord2 = `psrp.${this.domain}._report._dmarc.${domain}`;

			const auth1TxtRecords = await this.getTxtRecords(authRecord1);
			const auth2TxtRecords = await this.getTxtRecords(authRecord2);

			const auth1Valid = auth1TxtRecords.some((txt) =>
				txt.toLowerCase().includes("v=dmarc1"),
			);
			const auth2Valid = auth2TxtRecords.some((txt) =>
				txt.toLowerCase().includes("v=dmarc1"),
			);

			const shouldHaveAuth1 = dmarcSourceDomain === this.domain;
			const shouldHaveAuth2 = dmarcSourceDomain === `psrp.${this.domain}`;

			const hasRequiredAuth =
				(shouldHaveAuth1 && auth1Valid) || (shouldHaveAuth2 && auth2Valid);

			if (!auth1Valid) {
				this.results.push({
					record: `${authRecord1}`,
					recordType: "TXT (DMARC Auth)",
					status: shouldHaveAuth1 ? "fail" : "skip",
					message: shouldHaveAuth1
						? `DMARC report authorization record not found for ${this.domain}`
						: `DMARC report authorization record not checked (not required for this source)`,
					description: `DMARC report authorization record. External domain ${domain} must authorize ${this.domain} to send DMARC reports.`,
					expected: `v=DMARC1`,
					actual: auth1TxtRecords.length > 0 ? auth1TxtRecords.join(", ") : "not found",
				});
			} else {
				this.results.push({
					record: `${authRecord1}`,
					recordType: "TXT (DMARC Auth)",
					status: "pass",
					message: `DMARC report authorization record found for ${this.domain}`,
					description: `DMARC report authorization record. External domain ${domain} authorizes ${this.domain} to send DMARC reports.`,
					expected: `v=DMARC1`,
					actual: auth1TxtRecords.find((txt) =>
						txt.toLowerCase().includes("v=dmarc1"),
					) || auth1TxtRecords[0],
				});
			}

			if (!auth2Valid) {
				this.results.push({
					record: `${authRecord2}`,
					recordType: "TXT (DMARC Auth)",
					status: shouldHaveAuth2 ? "fail" : "skip",
					message: shouldHaveAuth2
						? `DMARC report authorization record not found for psrp.${this.domain}`
						: `DMARC report authorization record not checked (not required for this source)`,
					description: `DMARC report authorization record. External domain ${domain} must authorize psrp.${this.domain} to send DMARC reports.`,
					expected: `v=DMARC1`,
					actual: auth2TxtRecords.length > 0 ? auth2TxtRecords.join(", ") : "not found",
				});
			} else {
				this.results.push({
					record: `${authRecord2}`,
					recordType: "TXT (DMARC Auth)",
					status: "pass",
					message: `DMARC report authorization record found for psrp.${this.domain}`,
					description: `DMARC report authorization record. External domain ${domain} authorizes psrp.${this.domain} to send DMARC reports.`,
					expected: `v=DMARC1`,
					actual: auth2TxtRecords.find((txt) =>
						txt.toLowerCase().includes("v=dmarc1"),
					) || auth2TxtRecords[0],
				});
			}

			const overallStatus =
				mxRecords.length > 0 && hasRequiredAuth ? "pass" : "fail";
			const overallMessage =
				mxRecords.length > 0 && hasRequiredAuth
					? `External domain ${domain} can accept DMARC reports (has MX records and authorization)`
					: `External domain ${domain} missing required configuration for DMARC reports`;

			this.results.push({
				record: `${domain} (from ${dmarcSourceDomain})`,
				recordType: "External Domain Summary",
				status: overallStatus,
				message: overallMessage,
				description: `Summary verification for external domain ${domain} referenced in ${dmarcSourceDomain} DMARC record. Checks MX records and DMARC report authorization.`,
				expected: "MX records and DMARC report authorization",
				actual: `MX: ${mxRecords.map((mx) => `${mx.priority} ${mx.exchange}`).join(", ")}, Auth: ${auth1Valid ? "✓" : "✗"} ${auth2Valid ? "✓" : "✗"}`,
			});
		} catch (error) {
			this.results.push({
				record: `${domain} (from ${dmarcSourceDomain})`,
				recordType: "MX",
				status: "fail",
				message: `Failed to verify external domain ${domain}: ${error instanceof Error ? error.message : String(error)}`,
				description: `MX records for external domain ${domain} (referenced in ${dmarcSourceDomain} DMARC rua/ruf). Required to receive DMARC aggregate/forensic reports.`,
				expected: "MX records to accept email reports",
				actual: "error resolving domain",
			});
		}
	}

	private async verifyMxRecord() {
		if (!this.mxHostname) {
			return;
		}

		try {
			const mxRecords = await dns.resolveMx(this.domain);

			const found = mxRecords.some(
				(mx) => mx.exchange.toLowerCase() === this.mxHostname!.toLowerCase(),
			);

			const mxList = mxRecords.map((mx) => `${mx.priority} ${mx.exchange}`).join(", ");

			this.results.push({
				record: `${this.domain}`,
				recordType: "MX",
				status: found ? "pass" : "fail",
				message: found
					? `MX record found for ${this.domain} pointing to ${this.mxHostname}`
					: `MX record for ${this.domain} does not point to ${this.mxHostname}`,
				description: `MX record for the domain (${this.domain}). Specifies the mail server that handles incoming email for this domain. Should point to the postal hostname or a dedicated mail subdomain.`,
				expected: this.mxHostname,
				actual: mxList || "not found",
			});
		} catch (error) {
			const errorMessage =
				error instanceof Error ? error.message : String(error);
			this.results.push({
				record: `${this.domain}`,
				recordType: "MX",
				status: "fail",
				message:
					errorMessage.includes("ENOTFOUND") ||
					errorMessage.includes("ENODATA")
						? `MX record not found for ${this.domain}`
						: `Failed to resolve MX record for ${this.domain}: ${errorMessage}`,
				description: `MX record for the domain (${this.domain}). Specifies the mail server that handles incoming email for this domain. Should point to the postal hostname or a dedicated mail subdomain.`,
				expected: this.mxHostname,
				actual: "not found",
			});
		}
	}

	private async verifyMxRecordWithoutExpected() {
		try {
			const mxRecords = await dns.resolveMx(this.domain);
			const mxList = mxRecords.map((mx) => `${mx.priority} ${mx.exchange}`).join(", ");

			this.results.push({
				record: `${this.domain}`,
				recordType: "MX",
				status: "skip",
				message: `MX verification skipped (MX hostname not provided), but MX record found`,
				description: `MX record for the domain (${this.domain}). Specifies the mail server that handles incoming email for this domain. Should point to the postal hostname or a dedicated mail subdomain.`,
				expected: `<mx-hostname> (e.g., ${this.postalHostname} or mx1.${this.postalHostname})`,
				actual: mxList || "not found",
			});
		} catch (error) {
			const errorMessage =
				error instanceof Error ? error.message : String(error);
			this.results.push({
				record: `${this.domain}`,
				recordType: "MX",
				status: "skip",
				message:
					errorMessage.includes("ENOTFOUND") ||
					errorMessage.includes("ENODATA")
						? `MX verification skipped (MX hostname not provided), and MX record not found for ${this.domain}`
						: `MX verification skipped (MX hostname not provided), but failed to resolve MX record: ${errorMessage}`,
				description: `MX record for the domain (${this.domain}). Specifies the mail server that handles incoming email for this domain. Should point to the postal hostname or a dedicated mail subdomain.`,
				expected: `<mx-hostname> (e.g., ${this.postalHostname} or mx1.${this.postalHostname})`,
				actual: "not found",
			});
		}
	}

	private async verifyPSRPCname() {
		const cnameDomain = `psrp.${this.domain}`;
		const expectedTarget = `rp.${this.postalHostname}`;

		try {
			const cnameRecords = await dns.resolveCname(cnameDomain);
			const found = cnameRecords.some(
				(cname) => cname.toLowerCase() === expectedTarget.toLowerCase(),
			);

			this.results.push({
				record: `${cnameDomain}`,
				recordType: "CNAME",
				status: found ? "pass" : "fail",
				message: found
					? `CNAME record found pointing to ${expectedTarget}`
					: `CNAME record does not point to ${expectedTarget}`,
				description: `CNAME record pointing psrp subdomain to the postal return path domain for return path handling.`,
				expected: expectedTarget,
				actual: cnameRecords.join(", ") || "not found",
			});
		} catch (error) {
			const errorMessage =
				error instanceof Error ? error.message : String(error);
			this.results.push({
				record: `${cnameDomain}`,
				recordType: "CNAME",
				status: "fail",
				message:
					errorMessage.includes("ENOTFOUND") ||
					errorMessage.includes("ENODATA")
						? `CNAME record not found for ${cnameDomain}`
						: `Failed to resolve CNAME record: ${errorMessage}`,
				description: `CNAME record pointing psrp subdomain to the postal return path domain for return path handling.`,
				expected: expectedTarget,
				actual: "not found",
			});
		}
	}

	private async verifyDomainSpfRecord() {
		const txtRecords = await this.getTxtRecords(this.domain);
		const spfRecord = txtRecords.find((txt) =>
			txt.toLowerCase().startsWith("v=spf1"),
		);

		if (!spfRecord) {
			this.results.push({
				record: `SPF ${this.domain}`,
				status: "fail",
				message: `SPF record not found for ${this.domain} (or -all, - takes precedence)`,
				expected: `v=spf1 a mx include:spf.${this.postalHostname} ~all`,
				actual: "not found",
			});
			return;
		}

		const includesSpf = spfRecord.includes(`include:spf.${this.postalHostname}`);
		const includesMx = /\bmx\b/.test(spfRecord.toLowerCase());
		const includesA = /\ba\b/.test(spfRecord.toLowerCase());
		const hasValidAll = this.hasValidAllQualifier(spfRecord);

		const isValid = includesSpf && includesMx && includesA && hasValidAll;

		this.results.push({
			record: `${this.domain}`,
			recordType: "TXT (SPF)",
			status: isValid ? "pass" : "fail",
			message: isValid
				? `SPF record found and includes required mechanisms (or -all, - takes precedence)`
				: `SPF record found but missing required mechanisms (should use include:spf.${this.postalHostname}) (or -all, - takes precedence)`,
			description: `SPF record for the main domain. Authorizes which servers can send email on behalf of this domain.`,
			expected: `v=spf1 a mx include:spf.${this.postalHostname} ~all`,
			actual: spfRecord,
		});
	}

	private async verifyPsrpSpfRecord() {
		const psrpDomain = `psrp.${this.domain}`;
		const txtRecords = await this.getTxtRecords(psrpDomain);
		const spfRecord = txtRecords.find((txt) =>
			txt.toLowerCase().startsWith("v=spf1"),
		);

		if (!spfRecord) {
			this.results.push({
				record: `${psrpDomain}`,
				recordType: "TXT (SPF)",
				status: "fail",
				message: `SPF record not found for ${psrpDomain} (or -all, - takes precedence)`,
				description: `SPF record for the psrp subdomain. Same format as main domain SPF.`,
				expected: `v=spf1 a mx include:spf.${this.postalHostname} ~all`,
				actual: "not found",
			});
			return;
		}

		const includesSpf = spfRecord.includes(`include:spf.${this.postalHostname}`);
		const includesMx = /\bmx\b/.test(spfRecord.toLowerCase());
		const includesA = /\ba\b/.test(spfRecord.toLowerCase());
		const hasValidAll = this.hasValidAllQualifier(spfRecord);

		const isValid = includesSpf && includesMx && includesA && hasValidAll;

		this.results.push({
			record: `${psrpDomain}`,
			recordType: "TXT (SPF)",
			status: isValid ? "pass" : "fail",
			message: isValid
				? `SPF record found and includes required mechanisms (or -all, - takes precedence)`
				: `SPF record found but missing required mechanisms (should use include:spf.${this.postalHostname}) (or -all, - takes precedence)`,
			description: `SPF record for the psrp subdomain. Same format as main domain SPF.`,
			expected: `v=spf1 a mx include:spf.${this.postalHostname} ~all`,
			actual: spfRecord,
		});
	}

	private hasValidAllQualifier(spfRecord: string): boolean {
		const normalized = spfRecord.toLowerCase().trim();
		return /\s-all\s*$/.test(normalized) || /\s~all\s*$/.test(normalized);
	}

	private extractPublicKey(dkimRecord: string): string | null {
		const pMatch = dkimRecord.match(/p=([^;]+)/i);
		return pMatch ? pMatch[1].trim() : null;
	}

	private checkDkimSecurity(dkimRecord: string): string[] {
		const warnings: string[] = [];
		const normalized = dkimRecord.toLowerCase();

		if (!normalized.includes("t=s")) {
			warnings.push("Missing 't=s' flag (secure mode)");
		}

		if (!normalized.includes("h=sha256")) {
			warnings.push("Missing 'h=sha256' (should use SHA-256 hash algorithm)");
		}

		return warnings;
	}

	private async verifyDefaultDkimRecord() {
		// Check for default DKIM record: default._domainkey.<domain>
		const defaultDkimDomain = `default._domainkey.${this.domain}`;
		const txtRecords = await this.getTxtRecords(defaultDkimDomain);

		// DKIM records typically contain v=DKIM1 and p=publickey
		const dkimRecord = txtRecords.find(
			(txt) =>
				txt.toLowerCase().includes("v=dkim1") ||
				txt.includes("p="),
		);

		if (!dkimRecord) {
			this.results.push({
				record: `${defaultDkimDomain}`,
				recordType: "TXT (DKIM - Default)",
				status: "fail",
				message: `Default DKIM record not found for ${defaultDkimDomain}`,
				description: `Default DKIM public key record for email signing. Some email services use the 'default' selector as a fallback when no specific selector is provided. This record is on the domain (${this.domain}), not the postal hostname.`,
				expected: `v=DKIM1; t=s; h=sha256; p=<public-key>`,
				actual: "not found",
			});
			return;
		}

		// Extract public key from record
		const recordPublicKey = this.extractPublicKey(dkimRecord);
		const securityWarnings = this.checkDkimSecurity(dkimRecord);

		// Verify record exists and check security settings
		const hasPublicKey = !!recordPublicKey;

		let message = "";
		if (hasPublicKey && securityWarnings.length === 0) {
			message = `Default DKIM record found with secure settings`;
		} else if (hasPublicKey && securityWarnings.length > 0) {
			message = `Default DKIM record found but missing security settings: ${securityWarnings.join(", ")}`;
		} else {
			message = `Default DKIM record found but no public key detected`;
		}

		this.results.push({
			record: `${defaultDkimDomain}`,
			recordType: "TXT (DKIM - Default)",
			status: hasPublicKey ? (securityWarnings.length > 0 ? "pass" : "pass") : "fail",
			message: message,
			description: `Default DKIM public key record for email signing. Some email services use the 'default' selector as a fallback when no specific selector is provided. This record is on the domain (${this.domain}), not the postal hostname.${securityWarnings.length > 0 ? ` ⚠ Security warnings: ${securityWarnings.join(", ")}` : ""}`,
			expected: `v=DKIM1; t=s; h=sha256; p=<public-key>`,
			actual: dkimRecord,
		});
	}

	private async verifyDkimRecord() {
		if (!this.dkimSelector) {
			return;
		}

		const dkimDomain = `${this.dkimSelector}._domainkey.${this.domain}`;
		const txtRecords = await this.getTxtRecords(dkimDomain);

		const dkimRecord = txtRecords.find(
			(txt) =>
				txt.toLowerCase().includes("v=dkim1") ||
				txt.includes("p="),
		);

		if (!dkimRecord) {
			this.results.push({
				record: `${dkimDomain}`,
				recordType: "TXT (DKIM)",
				status: "fail",
				message: `DKIM record not found for ${dkimDomain}`,
				description: `DKIM public key record for email signing. Used to verify email authenticity. Postal allocates a custom selector (${this.dkimSelector}) when domains are added. This record is on the domain (${this.domain}), not the postal hostname.`,
				expected: `v=DKIM1; t=s; h=sha256; p=<public-key>`,
				actual: "not found",
			});
			return;
		}

		const recordPublicKey = this.extractPublicKey(dkimRecord);
		const securityWarnings = this.checkDkimSecurity(dkimRecord);

		if (this.dkimPublicKey) {
			const providedPublicKey = this.dkimPublicKey.includes("p=")
				? this.extractPublicKey(this.dkimPublicKey) || this.dkimPublicKey
				: this.dkimPublicKey;

			const publicKeyMatches =
				recordPublicKey && recordPublicKey === providedPublicKey;

			const isValid = !!recordPublicKey && publicKeyMatches;

			let message = "";
			if (isValid && securityWarnings.length === 0) {
				message = `DKIM record found with matching public key and secure settings`;
			} else if (isValid && securityWarnings.length > 0) {
				message = `DKIM record found with matching public key but missing security settings: ${securityWarnings.join(", ")}`;
			} else {
				message = `DKIM record found but public key does not match`;
			}

			this.results.push({
				record: `${dkimDomain}`,
				recordType: "TXT (DKIM)",
				status: isValid ? (securityWarnings.length > 0 ? "pass" : "pass") : "fail",
				message: message,
				description: `DKIM public key record for email signing. Used to verify email authenticity. Postal allocates a custom selector (${this.dkimSelector}) when domains are added. This record is on the domain (${this.domain}), not the postal hostname.${securityWarnings.length > 0 ? ` ⚠ Security warnings: ${securityWarnings.join(", ")}` : ""}`,
				expected: `v=DKIM1; t=s; h=sha256; p=${providedPublicKey.substring(0, 20)}...`,
				actual: dkimRecord,
			});
		} else {
			const hasPublicKey = !!recordPublicKey;

			let message = "";
			if (hasPublicKey && securityWarnings.length === 0) {
				message = `DKIM record found with secure settings (public key verification skipped)`;
			} else if (hasPublicKey && securityWarnings.length > 0) {
				message = `DKIM record found but missing security settings: ${securityWarnings.join(", ")} (public key verification skipped)`;
			} else {
				message = `DKIM record found but no public key detected`;
			}

			this.results.push({
				record: `${dkimDomain}`,
				recordType: "TXT (DKIM)",
				status: hasPublicKey ? (securityWarnings.length > 0 ? "pass" : "pass") : "fail",
				message: message,
				description: `DKIM public key record for email signing. Used to verify email authenticity. Postal allocates a custom selector (${this.dkimSelector}) when domains are added. This record is on the domain (${this.domain}), not the postal hostname. Public key verification skipped.${securityWarnings.length > 0 ? ` ⚠ Security warnings: ${securityWarnings.join(", ")}` : ""}`,
				expected: `v=DKIM1; t=s; h=sha256; p=<public-key>`,
				actual: dkimRecord,
			});
		}
	}
}

