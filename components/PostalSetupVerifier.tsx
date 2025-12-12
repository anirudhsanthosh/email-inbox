'use client';

import { useState, useMemo, useEffect } from 'react';
import { useLocalStorage } from 'usehooks-ts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Loader2, CheckCircle2, XCircle, MinusCircle, Copy, Check } from 'lucide-react';
import type { VerificationResult } from '@/lib/verification/postal-setup-verifier';

export default function PostalSetupVerifier() {
	const [mounted, setMounted] = useState(false);
	const [hostDomain, setHostDomain] = useLocalStorage('postal-setup-hostDomain', '', { initializeWithValue: false });
	const [ipv4, setIpv4] = useLocalStorage('postal-setup-ipv4', '', { initializeWithValue: false });
	const [ipv6, setIpv6] = useLocalStorage('postal-setup-ipv6', '', { initializeWithValue: false });
	const [loading, setLoading] = useState(false);
	const [results, setResults] = useState<VerificationResult[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [copiedId, setCopiedId] = useState<string | null>(null);

	const handleCopy = async (text: string, id: string) => {
		try {
			await navigator.clipboard.writeText(text);
			setCopiedId(id);
			setTimeout(() => setCopiedId(null), 2000);
		} catch (err) {
			console.error('Failed to copy:', err);
		}
	};

	useEffect(() => {
		setMounted(true);
	}, []);

	const handleVerify = async () => {
		if (!hostDomain.trim()) {
			setError('Host domain is required');
			return;
		}

		setLoading(true);
		setError(null);
		setResults(null);

		try {
			const ipv4Array = ipv4.split(',').map(ip => ip.trim()).filter(ip => ip.length > 0);
			const ipv6Array = ipv6.split(',').map(ip => ip.trim()).filter(ip => ip.length > 0);

			const response = await fetch('/api/verify-postal-setup', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
				},
				body: JSON.stringify({
					hostDomain: hostDomain.trim(),
					ipv4: ipv4Array.length > 0 ? ipv4Array : undefined,
					ipv6: ipv6Array.length > 0 ? ipv6Array : undefined,
				}),
			});

			if (!response.ok) {
				const data = await response.json();
				throw new Error(data.error || 'Verification failed');
			}

			const data = await response.json();
			setResults(data.results);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'An error occurred');
		} finally {
			setLoading(false);
		}
	};

	const getStatusIcon = (status: string) => {
		switch (status) {
			case 'pass':
				return <CheckCircle2 className="h-4 w-4 text-green-500" />;
			case 'fail':
				return <XCircle className="h-4 w-4 text-red-500" />;
			case 'skip':
				return <MinusCircle className="h-4 w-4 text-yellow-500" />;
			default:
				return null;
		}
	};

	const getStatusBadge = (status: string) => {
		switch (status) {
			case 'pass':
				return <Badge className="bg-green-600 text-white font-semibold px-3 py-1 text-sm">✓ Pass</Badge>;
			case 'fail':
				return <Badge className="bg-red-600 text-white font-semibold px-3 py-1 text-sm">✗ Fail</Badge>;
			case 'skip':
				return <Badge className="bg-yellow-600 text-white font-semibold px-3 py-1 text-sm">⊘ Skip</Badge>;
			default:
				return null;
		}
	};

	const getStatusBorderColor = (status: string) => {
		switch (status) {
			case 'pass':
				return 'border-green-600 border-2';
			case 'fail':
				return 'border-red-600 border-2';
			case 'skip':
				return 'border-yellow-600 border-2';
			default:
				return 'border';
		}
	};

	// Filter state
	const [statusFilter, setStatusFilter] = useState<('pass' | 'fail' | 'skip')[]>(['pass', 'fail', 'skip']);
	const [recordTypeFilter, setRecordTypeFilter] = useState<string>('all');
	const [subRecordTypeFilter, setSubRecordTypeFilter] = useState<string>('all');

	// Extract unique record types and sub record types
	const recordTypes = useMemo(() => {
		if (!results) return [];
		const types = new Set(results.map(r => r.recordType || '').filter(Boolean));
		return Array.from(types).sort();
	}, [results]);

	// Filter results
	const filteredResults = useMemo(() => {
		if (!results) return [];
		return results.filter(result => {
			const statusMatch = statusFilter.length === 0 || statusFilter.includes(result.status as 'pass' | 'fail' | 'skip');
			const recordTypeMatch = recordTypeFilter === 'all' || result.recordType === recordTypeFilter;
			const subTypeMatch = subRecordTypeFilter === 'all' || 
				(result.recordType?.includes(`(${subRecordTypeFilter})`) ?? false);
			return statusMatch && recordTypeMatch && subTypeMatch;
		});
	}, [results, statusFilter, recordTypeFilter, subRecordTypeFilter]);

	const toggleStatus = (status: 'pass' | 'fail' | 'skip') => {
		setStatusFilter(prev => {
			if (prev.includes(status)) {
				// Remove status if already selected
				const newFilter = prev.filter(s => s !== status);
				// If all are deselected, select all
				return newFilter.length === 0 ? ['pass', 'fail', 'skip'] : newFilter;
			} else {
				// Add status if not selected
				return [...prev, status];
			}
		});
	};

	const selectAllStatuses = () => {
		setStatusFilter(['pass', 'fail', 'skip']);
	};

	// Extract unique sub record types
	const getUniqueSubRecordTypes = () => {
		if (!results) return [];
		const subTypes = new Set<string>();
		results.forEach(r => {
			const match = r.recordType?.match(/\(([^)]+)\)/);
			if (match) subTypes.add(match[1]);
		});
		return Array.from(subTypes).sort();
	};

	if (!mounted) {
		return (
			<div className="space-y-6">
				<Card>
					<CardContent className="pt-6">
						<div className="text-center text-muted-foreground">Loading...</div>
					</CardContent>
				</Card>
			</div>
		);
	}

	return (
		<div className="space-y-6">
			<Card>
				<CardHeader>
					<CardTitle>Postal Setup Verification</CardTitle>
					<CardDescription>
						Verify DNS records for a Postal server installation
					</CardDescription>
				</CardHeader>
				<CardContent className="space-y-4">
					<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
						<div className="space-y-2">
							<Label htmlFor="hostDomain">Postal Host Domain *</Label>
							<Input
								id="hostDomain"
								value={hostDomain}
								onChange={(e) => setHostDomain(e.target.value)}
								placeholder="e.g., postal.example.com"
							/>
						</div>

						<div className="space-y-2">
							<Label htmlFor="ipv4">IPv4 Addresses (comma-separated)</Label>
							<Input
								id="ipv4"
								value={ipv4}
								onChange={(e) => setIpv4(e.target.value)}
								placeholder="e.g., 192.168.1.1, 192.168.1.2"
							/>
						</div>

						<div className="space-y-2 md:col-span-2">
							<Label htmlFor="ipv6">IPv6 Addresses (comma-separated)</Label>
							<Input
								id="ipv6"
								value={ipv6}
								onChange={(e) => setIpv6(e.target.value)}
								placeholder="e.g., 2001:db8::1"
							/>
						</div>
					</div>

					{error && (
						<div className="p-3 bg-red-50 border border-red-200 rounded-md text-red-700 text-sm">
							{error}
						</div>
					)}

					<Button onClick={handleVerify} disabled={loading} className="w-full">
						{loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
						{loading ? 'Verifying...' : 'Verify DNS Records'}
					</Button>
				</CardContent>
			</Card>

			{results && (
				<Card>
					<CardHeader>
						<CardTitle className="text-2xl font-bold mb-4">Verification Results</CardTitle>
						<div className="flex flex-wrap items-center gap-4 p-4 bg-muted/50 rounded-lg border-2">
							<div className="flex items-center gap-2">
								<Badge className="bg-green-600 text-white font-semibold">
									✓ {results.filter(r => r.status === 'pass').length} Passed
								</Badge>
							</div>
							<div className="flex items-center gap-2">
								<Badge className="bg-red-600 text-white font-semibold">
									✗ {results.filter(r => r.status === 'fail').length} Failed
								</Badge>
							</div>
							<div className="flex items-center gap-2">
								<Badge className="bg-yellow-600 text-white font-semibold">
									⊘ {results.filter(r => r.status === 'skip').length} Skipped
								</Badge>
							</div>
							<div className="flex items-center gap-2 ml-auto">
								<span className="text-sm font-semibold text-muted-foreground">
									Total: {results.length}
								</span>
							</div>
						</div>
					</CardHeader>
					<CardContent>
						{/* Filters */}
						<div className="mb-6 space-y-4">
							<div className="flex flex-wrap gap-3 items-center">
								<div className="flex items-center gap-2">
									<Label className="text-sm font-semibold">Status:</Label>
									<div className="flex gap-2">
										<Button
											variant={statusFilter.length === 3 ? 'default' : 'outline'}
											size="sm"
											onClick={selectAllStatuses}
										>
											All
										</Button>
										<Button
											variant={statusFilter.includes('pass') ? 'default' : 'outline'}
											size="sm"
											className={statusFilter.includes('pass') ? 'bg-green-600 hover:bg-green-700 text-white' : ''}
											onClick={() => toggleStatus('pass')}
										>
											Pass
										</Button>
										<Button
											variant={statusFilter.includes('fail') ? 'default' : 'outline'}
											size="sm"
											className={statusFilter.includes('fail') ? 'bg-red-600 hover:bg-red-700 text-white' : ''}
											onClick={() => toggleStatus('fail')}
										>
											Fail
										</Button>
										<Button
											variant={statusFilter.includes('skip') ? 'default' : 'outline'}
											size="sm"
											className={statusFilter.includes('skip') ? 'bg-yellow-600 hover:bg-yellow-700 text-white' : ''}
											onClick={() => toggleStatus('skip')}
										>
											Skip
										</Button>
									</div>
								</div>
								{recordTypes.length > 0 && (
									<div className="flex items-center gap-2">
										<Label className="text-sm font-semibold">Record Type:</Label>
										<select
											value={recordTypeFilter}
											onChange={(e) => setRecordTypeFilter(e.target.value)}
											className="px-3 py-1.5 text-sm border rounded-md bg-background"
										>
											<option value="all">All</option>
											{recordTypes.map(type => (
												<option key={type} value={type}>{type}</option>
											))}
										</select>
									</div>
								)}
								{getUniqueSubRecordTypes().length > 0 && (
									<div className="flex items-center gap-2">
										<Label className="text-sm font-semibold">Sub Type:</Label>
										<select
											value={subRecordTypeFilter}
											onChange={(e) => setSubRecordTypeFilter(e.target.value)}
											className="px-3 py-1.5 text-sm border rounded-md bg-background"
										>
											<option value="all">All</option>
											{getUniqueSubRecordTypes().map(type => (
												<option key={type} value={type}>{type}</option>
											))}
										</select>
									</div>
								)}
							</div>
						</div>
						<div className="space-y-4">
							{filteredResults.length === 0 ? (
								<p className="text-center text-muted-foreground py-8">No results match the selected filters.</p>
							) : (
								filteredResults.map((result, index) => (
									<div
										key={index}
										className={`p-4 rounded-lg space-y-2 overflow-hidden ${getStatusBorderColor(result.status)}`}
									>
										<div className="flex items-center justify-between gap-2 flex-wrap">
											<div className="flex items-center gap-2 min-w-0 flex-1">
												{getStatusIcon(result.status)}
												<span className="font-semibold break-words">{result.record}</span>
												{result.recordType && (
													<Badge variant="outline" className="shrink-0">{result.recordType}</Badge>
												)}
											</div>
											{getStatusBadge(result.status)}
										</div>
										<p className="text-sm text-muted-foreground break-words">
											{result.message}
										</p>
										{result.description && (
											<p className="text-xs text-muted-foreground break-words">
												{result.description}
											</p>
										)}
										{result.expected && (
											<div className="mt-2">
												<div className="flex items-center justify-between gap-2 mb-1">
													<p className="text-xs font-semibold text-muted-foreground">
														Expected:
													</p>
													<Button
														variant="ghost"
														size="sm"
														className="h-6 px-2"
														onClick={() => handleCopy(result.expected!, `expected-${index}`)}
													>
														{copiedId === `expected-${index}` ? (
															<Check className="h-3 w-3 text-green-600" />
														) : (
															<Copy className="h-3 w-3" />
														)}
													</Button>
												</div>
												<code className="text-xs bg-muted p-1 rounded block break-words overflow-wrap-anywhere whitespace-pre-wrap">
													{result.expected}
												</code>
											</div>
										)}
										{result.actual && (
											<div className="mt-2">
												<div className="flex items-center justify-between gap-2 mb-1">
													<p className="text-xs font-semibold text-muted-foreground">
														Actual:
													</p>
													<Button
														variant="ghost"
														size="sm"
														className="h-6 px-2"
														onClick={() => handleCopy(result.actual!, `actual-${index}`)}
													>
														{copiedId === `actual-${index}` ? (
															<Check className="h-3 w-3 text-green-600" />
														) : (
															<Copy className="h-3 w-3" />
														)}
													</Button>
												</div>
												<code className="text-xs bg-muted p-1 rounded block break-words overflow-wrap-anywhere whitespace-pre-wrap">
													{result.actual}
												</code>
											</div>
										)}
									</div>
								))
							)}
						</div>
					</CardContent>
				</Card>
			)}
		</div>
	);
}

