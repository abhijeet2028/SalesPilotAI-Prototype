import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Sparkles, Copy } from "lucide-react";

const FOLLOW_UP_NOTICE = "Ignore if you already saw this.";

type TemplateData = {
	subject: string;
	preheader: string;
	bodyText: string;
	bodyHtml: string;
};

type FollowUpData = {
	subject: string;
	bodyText: string;
};

type CampaignContext = {
	subject?: string | null;
	preheader?: string | null;
	body_text?: string | null;
	body_html?: string | null;
	follow_up_subject?: string | null;
	follow_up_body?: string | null;
	follow_up_delay_minutes?: number | null;
	follow_up_at?: string | null;
};

type FormState = {
	tone: string;
	targetAudience: string;
	productService: string;
	goal: string;
};

interface AITemplateDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	campaignId?: string;
	onSuccess?: (template: TemplateData) => void;
	onFollowUpGenerated?: (followUp: FollowUpData) => void;
}

const ensureNotice = (text: string) => {
	const trimmed = text.trim();
	if (!trimmed) return FOLLOW_UP_NOTICE;
	return trimmed.toLowerCase().includes(FOLLOW_UP_NOTICE.toLowerCase())
		? trimmed
		: `${trimmed}\n\n${FOLLOW_UP_NOTICE}`;
};

const toTemplateData = (campaign?: CampaignContext | null): TemplateData | null => {
	if (!campaign) return null;
	if (!campaign.subject && !campaign.body_text) return null;
	const bodyText = campaign.body_text ?? "";
	const bodyHtml = campaign.body_html ?? (bodyText ? `<p>${bodyText.replace(/\n/g, "</p><p>")}</p>` : "");
	return {
		subject: campaign.subject ?? "",
		preheader: campaign.preheader ?? "",
		bodyText,
		bodyHtml,
	};
};

const toFollowUpData = (campaign?: CampaignContext | null): FollowUpData | null => {
	if (!campaign?.follow_up_subject && !campaign?.follow_up_body) return null;
	return {
		subject: (campaign?.follow_up_subject ?? "").trim(),
		bodyText: ensureNotice(campaign?.follow_up_body ?? ""),
	};
};

const formatDelaySummary = (minutes?: number | null) => {
	if (!minutes) return "";
	if (minutes % 10080 === 0) {
		const weeks = minutes / 10080;
		return `${weeks} week${weeks === 1 ? "" : "s"}`;
	}
	if (minutes % 1440 === 0) {
		const days = minutes / 1440;
		return `${days} day${days === 1 ? "" : "s"}`;
	}
	if (minutes % 60 === 0) {
		const hours = minutes / 60;
		return `${hours} hour${hours === 1 ? "" : "s"}`;
	}
	return `${minutes} minute${minutes === 1 ? "" : "s"}`;
};

const formatAbsoluteSummary = (iso?: string | null) => {
	if (!iso) return "";
	try {
		return new Date(iso).toLocaleString();
	} catch (error) {
		console.warn("Failed to format follow-up timestamp", error);
		return "";
	}
};

const tones = [
	{ value: "professional", label: "Professional" },
	{ value: "friendly", label: "Friendly" },
	{ value: "casual", label: "Casual" },
	{ value: "formal", label: "Formal" },
	{ value: "persuasive", label: "Persuasive" },
];

const goals = [
	{ value: "book_meeting", label: "Book a Meeting" },
	{ value: "demo_request", label: "Request Demo" },
	{ value: "trial_signup", label: "Trial Signup" },
	{ value: "partnership", label: "Partnership Inquiry" },
	{ value: "feedback", label: "Get Feedback" },
];

const defaultFields = ["{{first_name}}", "{{company}}", "{{role}}", "{{calendly_link}}"];

const AITemplateDialog = ({
	open,
	onOpenChange,
	campaignId,
	onSuccess,
	onFollowUpGenerated,
}: AITemplateDialogProps) => {
	const [loadingTemplate, setLoadingTemplate] = useState(false);
	const [loadingFollowUp, setLoadingFollowUp] = useState(false);
	const [campaignContext, setCampaignContext] = useState<CampaignContext | null>(null);
	const [template, setTemplate] = useState<TemplateData | null>(null);
	const [followUp, setFollowUp] = useState<FollowUpData | null>(null);
	const [formState, setFormState] = useState<FormState>({
		tone: "professional",
		targetAudience: "",
		productService: "",
		goal: "book_meeting",
	});
	const [contextLoading, setContextLoading] = useState(false);

	useEffect(() => {
		if (!open) return;
		let active = true;

		const loadCampaign = async () => {
			if (!campaignId) {
				setCampaignContext(null);
				setTemplate(null);
				setFollowUp(null);
				return;
			}
			setContextLoading(true);
			try {
				const { data, error } = await supabase
					.from("campaigns")
					.select(
						"subject, preheader, body_text, body_html, follow_up_subject, follow_up_body, follow_up_delay_minutes, follow_up_at",
					)
					.eq("id", campaignId)
					.single();

				if (!active) return;
				if (error) throw error;

				setCampaignContext(data ?? null);
				setTemplate(toTemplateData(data));
				setFollowUp(toFollowUpData(data));
			} catch (err) {
				console.error("Error loading campaign context:", err);
				toast.error("Failed to load campaign context");
				setCampaignContext(null);
				setTemplate(null);
				setFollowUp(null);
			} finally {
				if (active) setContextLoading(false);
			}
		};

		loadCampaign();

		return () => {
			active = false;
		};
	}, [open, campaignId]);

	const scheduleSummary = useMemo(() => {
		if (!campaignContext) return "";
		if (campaignContext.follow_up_delay_minutes) {
			return `Follow-up scheduled ${formatDelaySummary(campaignContext.follow_up_delay_minutes)} after send.`;
		}
		const absolute = formatAbsoluteSummary(campaignContext.follow_up_at);
		if (absolute) {
			return `Follow-up scheduled for ${absolute}.`;
		}
		return "";
	}, [campaignContext]);

	const activeTemplate = template ?? toTemplateData(campaignContext);

	const handleGenerateTemplate = async () => {
		setLoadingTemplate(true);
		try {
			const { data, error } = await supabase.functions.invoke("generate-email-template", {
				body: {
					tone: formState.tone,
					targetAudience: formState.targetAudience,
					productService: formState.productService,
					goal: formState.goal,
					customFields: defaultFields,
				},
			});

			if (error) throw error;

			const normalized: TemplateData = {
				subject: data?.subject ?? "",
				preheader: data?.preheader ?? "",
				bodyText: data?.bodyText ?? "",
				bodyHtml: data?.bodyHtml ?? (data?.bodyText ? `<p>${data.bodyText.replace(/\n/g, "</p><p>")}</p>` : ""),
			};

			setTemplate(normalized);
			setFollowUp(null);
			setCampaignContext((prev) =>
				prev
					? {
							...prev,
							subject: normalized.subject,
							preheader: normalized.preheader,
							body_text: normalized.bodyText,
							body_html: normalized.bodyHtml,
						}
					: prev,
			);

			if (normalized.subject && normalized.bodyText) {
				onSuccess?.(normalized);
			}

			toast.success("Email template generated");
		} catch (err) {
			console.error("Error generating template:", err);
			toast.error(err instanceof Error ? err.message : "Failed to generate template");
		} finally {
			setLoadingTemplate(false);
		}
	};

	const handleGenerateFollowUp = async () => {
		const source = activeTemplate;
		if (!source) {
			toast.error("Generate or load a primary email first");
			return;
		}

		setLoadingFollowUp(true);

		try {
			const payload: Record<string, unknown> = {
				isFollowUp: true,
				originalEmail: {
					subject: source.subject,
					preheader: source.preheader,
					bodyText: source.bodyText,
					bodyHtml: source.bodyHtml,
				},
			};

			if (campaignContext?.follow_up_delay_minutes) {
				payload.delayDescription = formatDelaySummary(campaignContext.follow_up_delay_minutes);
			} else if (campaignContext?.follow_up_at) {
				payload.followUpAtIso = campaignContext.follow_up_at;
			}

			const { data, error } = await supabase.functions.invoke("generate-email-template", {
				body: payload,
			});

			if (error) throw error;

			const subject = (data?.subject ?? "").trim() || (source.subject ? `Re: ${source.subject}` : "Follow-up");
			const bodyText = ensureNotice(data?.bodyText ?? "");

			const followUpPayload: FollowUpData = {
				subject,
				bodyText,
			};

			setFollowUp(followUpPayload);
			setCampaignContext((prev) =>
				prev
					? {
							...prev,
							follow_up_subject: followUpPayload.subject,
							follow_up_body: followUpPayload.bodyText,
						}
					: prev,
			);
			onFollowUpGenerated?.(followUpPayload);
			toast.success("Follow-up generated");
		} catch (err) {
			console.error("Error generating follow-up:", err);
			toast.error(err instanceof Error ? err.message : "Failed to generate follow-up");
		} finally {
			setLoadingFollowUp(false);
		}
	};

	const copyToClipboard = (value: string) => {
		navigator.clipboard.writeText(value);
		toast.success("Copied to clipboard");
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-[720px] max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<Sparkles className="h-5 w-5 text-primary" />
						AI Email Template Generator
					</DialogTitle>
					<DialogDescription>Generate the primary outreach email and a follow-up from Gemini AI.</DialogDescription>
				</DialogHeader>

				<div className="space-y-4">
					<div className="grid gap-2">
						<Label htmlFor="tone">Email Tone</Label>
						<Select
							value={formState.tone}
							onValueChange={(value) => setFormState((prev) => ({ ...prev, tone: value }))}
						>
							<SelectTrigger id="tone">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{tones.map((tone) => (
									<SelectItem key={tone.value} value={tone.value}>
										{tone.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					<div className="grid gap-2">
						<Label htmlFor="targetAudience">Target Audience</Label>
						<Input
							id="targetAudience"
							placeholder="e.g., Marketing Directors at SaaS companies"
							value={formState.targetAudience}
							onChange={(event) =>
								setFormState((prev) => ({ ...prev, targetAudience: event.target.value }))
							}
						/>
					</div>

					<div className="grid gap-2">
						<Label htmlFor="productService">Your Product/Service</Label>
						<Textarea
							id="productService"
							rows={3}
							placeholder="Brief description of your offer..."
							value={formState.productService}
							onChange={(event) =>
								setFormState((prev) => ({ ...prev, productService: event.target.value }))
							}
						/>
					</div>

					<div className="grid gap-2">
						<Label htmlFor="goal">Campaign Goal</Label>
						<Select
							value={formState.goal}
							onValueChange={(value) => setFormState((prev) => ({ ...prev, goal: value }))}
						>
							<SelectTrigger id="goal">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{goals.map((goal) => (
									<SelectItem key={goal.value} value={goal.value}>
										{goal.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					<Button
						onClick={handleGenerateTemplate}
						disabled={
							loadingTemplate || !formState.targetAudience.trim() || !formState.productService.trim()
						}
						className="w-full"
					>
						{loadingTemplate ? (
							<>
								<div className="mr-2 h-4 w-4 animate-spin rounded-full border-b-2 border-white" />
								Generating...
							</>
						) : (
							<>
								<Sparkles className="mr-2 h-4 w-4" />
								Generate Template
							</>
						)}
					</Button>

					{contextLoading && (
						<div className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
							Loading campaign context...
						</div>
					)}

					{activeTemplate && (
						<div className="mt-6 space-y-6 border-t pt-6">
							<div className="space-y-2">
								<div className="flex items-center justify-between">
									<Label>Subject</Label>
									<Button variant="ghost" size="sm" onClick={() => copyToClipboard(activeTemplate.subject)}>
										<Copy className="h-3 w-3" />
									</Button>
								</div>
								<div className="rounded-md bg-muted p-3 text-sm">{activeTemplate.subject || "(none)"}</div>
							</div>

							<div className="space-y-2">
								<div className="flex items-center justify-between">
									<Label>Preheader</Label>
									<Button variant="ghost" size="sm" onClick={() => copyToClipboard(activeTemplate.preheader)}>
										<Copy className="h-3 w-3" />
									</Button>
								</div>
								<div className="rounded-md bg-muted p-3 text-sm">{activeTemplate.preheader || "(none)"}</div>
							</div>

							<div className="space-y-2">
								<div className="flex items-center justify-between">
									<Label>Email Body (Plain Text)</Label>
									<Button variant="ghost" size="sm" onClick={() => copyToClipboard(activeTemplate.bodyText)}>
										<Copy className="h-3 w-3" />
									</Button>
								</div>
								<Textarea value={activeTemplate.bodyText} readOnly rows={10} className="font-mono text-sm" />
							</div>

							<div className="space-y-3 border-t pt-4">
								<div className="flex items-center justify-between">
									<Label className="font-semibold">Follow-up</Label>
									<Button variant="outline" size="sm" onClick={handleGenerateFollowUp} disabled={loadingFollowUp}>
										{loadingFollowUp ? (
											<>
												<div className="mr-2 h-4 w-4 animate-spin rounded-full border-b-2 border-current" />
												Generating...
											</>
										) : (
											<>
												<Sparkles className="mr-2 h-4 w-4" />
												Generate Follow-up
											</>
										)}
									</Button>
								</div>
								<p className="text-xs text-muted-foreground">
									Follow-up copy always includes "{FOLLOW_UP_NOTICE}" so recipients can safely ignore duplicates.
								</p>
								{scheduleSummary && (
									<p className="text-xs text-muted-foreground">{scheduleSummary}</p>
								)}

								{followUp ? (
									<div className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
										<div className="flex items-center justify-between">
											<span className="font-medium">{followUp.subject}</span>
											<Button variant="ghost" size="sm" onClick={() => copyToClipboard(followUp.bodyText)}>
												<Copy className="h-3 w-3" />
											</Button>
										</div>
										<pre className="whitespace-pre-wrap text-xs text-muted-foreground">{followUp.bodyText}</pre>
									</div>
								) : (
									<div className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
										Generate a follow-up to preview the AI copy here.
									</div>
								)}
							</div>
						</div>
					)}
				</div>

				<DialogFooter>
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Close
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
};

export default AITemplateDialog;