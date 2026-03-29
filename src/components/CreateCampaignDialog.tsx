import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Plus } from "lucide-react";

interface CreateCampaignDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (campaignId: string) => void;
  campaignId?: string;
  initialValues?: any;
}

type FollowUpMode = "delay" | "absolute";
type FollowUpUnit = "hours" | "days" | "weeks";

const FOLLOW_UP_NOTICE = "Ignore if you already saw this.";
const FOLLOW_UP_UNITS: { value: FollowUpUnit; label: string; minutes: number }[] = [
  { value: "hours", label: "Hours", minutes: 60 },
  { value: "days", label: "Days", minutes: 1440 },
  { value: "weeks", label: "Weeks", minutes: 10080 },
];

interface CampaignFormState {
  name: string;
  senderId: string;
  subject: string;
  preheader: string;
  bodyText: string;
  bodyHtml: string;
  followUpMode: FollowUpMode;
  followUpDelayValue: string;
  followUpDelayUnit: FollowUpUnit;
  followUpAtDate: string;
  followUpAtTime: string;
  followUpSubject: string;
  followUpBody: string;
}

const ensureNotice = (text: string) => {
  const trimmed = text.trim();
  if (!trimmed) return FOLLOW_UP_NOTICE;
  return trimmed.toLowerCase().includes(FOLLOW_UP_NOTICE.toLowerCase())
    ? trimmed
    : `${trimmed}\n\n${FOLLOW_UP_NOTICE}`;
};

const getDelayMinutes = (value: string, unit: FollowUpUnit): number | null => {
  const numeric = Number(value);
  if (!value || Number.isNaN(numeric) || numeric <= 0) {
    return null;
  }
  const unitMinutes = FOLLOW_UP_UNITS.find((entry) => entry.value === unit)?.minutes ?? 60;
  return numeric * unitMinutes;
};

const splitDelay = (minutes?: number | null): { value: string; unit: FollowUpUnit } => {
  if (!minutes) {
    return { value: "", unit: "days" };
  }
  if (minutes % FOLLOW_UP_UNITS[2].minutes === 0) {
    return { value: String(minutes / FOLLOW_UP_UNITS[2].minutes), unit: "weeks" };
  }
  if (minutes % FOLLOW_UP_UNITS[1].minutes === 0) {
    return { value: String(minutes / FOLLOW_UP_UNITS[1].minutes), unit: "days" };
  }
  if (minutes % FOLLOW_UP_UNITS[0].minutes === 0) {
    return { value: String(minutes / FOLLOW_UP_UNITS[0].minutes), unit: "hours" };
  }
  return { value: String(minutes), unit: "hours" };
};

const formatDelaySummary = (minutes: number) => {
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

const formatAbsoluteSummary = (date: string, time: string) => {
  if (!date || !time) return "";
  try {
    return new Date(`${date}T${time}:00`).toLocaleString();
  } catch (error) {
    console.warn("Failed to format follow-up timestamp", error);
    return `${date} ${time}`;
  }
};

const buildFormState = (initial?: any): CampaignFormState => {
  const storedDelay = typeof initial?.follow_up_delay_minutes === "number"
    ? initial.follow_up_delay_minutes
    : null;

  const baseMode: FollowUpMode = storedDelay !== null && !Number.isNaN(storedDelay)
    ? "delay"
    : initial?.follow_up_at
      ? "absolute"
      : "delay";

  const followUpAtDate = initial?.follow_up_at ? new Date(initial.follow_up_at) : null;
  const delayParts = splitDelay(storedDelay ?? undefined);

  return {
    name: initial?.name ?? "",
    senderId: initial?.sender_id ?? initial?.senderId ?? "",
    subject: initial?.subject ?? "",
    preheader: initial?.preheader ?? "",
    bodyText: initial?.body_text ?? initial?.bodyText ?? "",
    bodyHtml: initial?.body_html ?? initial?.bodyHtml ?? "",
    followUpMode: baseMode,
  followUpDelayValue: baseMode === "delay" ? delayParts.value : "",
  followUpDelayUnit: baseMode === "delay" ? delayParts.unit : "days",
    followUpAtDate: baseMode === "absolute" && followUpAtDate ? followUpAtDate.toISOString().slice(0, 10) : "",
    followUpAtTime: baseMode === "absolute" && followUpAtDate ? followUpAtDate.toTimeString().slice(0, 5) : "",
    followUpSubject: initial?.follow_up_subject ?? "",
    followUpBody: initial?.follow_up_body ?? "",
  };
};

const CreateCampaignDialog = ({ open, onOpenChange, onSuccess, campaignId, initialValues }: CreateCampaignDialogProps) => {
  const [loading, setLoading] = useState(false);
  const [senders, setSenders] = useState<any[]>([]);
  const [formData, setFormData] = useState<CampaignFormState>(buildFormState(initialValues));

  useEffect(() => {
    if (!open) return;
    fetchSenders();
    setFormData(buildFormState(initialValues));
  }, [open, initialValues]);

  const fetchSenders = async () => {
    try {
      const { data, error } = await supabase
        .from("senders")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setSenders(data || []);
    } catch (error) {
      console.error("Error fetching senders:", error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const bodyHtml = formData.bodyHtml || `<p>${formData.bodyText.replace(/\n/g, '</p><p>')}</p>`;
      const followUpDelayMinutes = formData.followUpMode === "delay"
        ? getDelayMinutes(formData.followUpDelayValue, formData.followUpDelayUnit)
        : null;

      const followUpAt = formData.followUpMode === "absolute" && formData.followUpAtDate && formData.followUpAtTime
        ? new Date(`${formData.followUpAtDate}T${formData.followUpAtTime}:00`).toISOString()
        : null;

      const followUpSubject = formData.followUpSubject.trim() || null;
      const rawFollowUpBody = formData.followUpBody.trim();
      const followUpBody = rawFollowUpBody ? ensureNotice(rawFollowUpBody) : null;

      const payload = {
        sender_id: formData.senderId,
        name: formData.name,
        subject: formData.subject,
        preheader: formData.preheader,
        body_text: formData.bodyText,
        body_html: bodyHtml,
        follow_up_at: formData.followUpMode === "delay" ? null : followUpAt,
        follow_up_subject: followUpSubject,
        follow_up_body: followUpBody,
        follow_up_delay_minutes: followUpDelayMinutes,
      };

      let createdId: string | null = null;
      if (campaignId) {
        const { error } = await supabase
          .from("campaigns")
          .update(payload)
          .eq("id", campaignId);

        if (error) throw error;
        createdId = campaignId;
      } else {
        const { data, error } = await supabase
          .from("campaigns")
          .insert({
            user_id: user.id,
            status: "draft",
            ...payload,
          })
          .select("id")
          .single();

        if (error) throw error;
        createdId = data?.id || null;
      }

      toast.success(campaignId ? "Campaign updated successfully!" : "Campaign created successfully!");
      onOpenChange(false);
      setFormData(buildFormState());
      onSuccess?.(createdId || "");
    } catch (error) {
      console.error("Error creating campaign:", error);
      toast.error(error instanceof Error ? error.message : "Failed to create campaign");
    } finally {
      setLoading(false);
    }
  };

  const followUpDelayMinutes = formData.followUpMode === "delay"
    ? getDelayMinutes(formData.followUpDelayValue, formData.followUpDelayUnit)
    : null;
  const delaySummary = followUpDelayMinutes ? formatDelaySummary(followUpDelayMinutes) : "";
  const absoluteSummary = formData.followUpMode === "absolute"
    ? formatAbsoluteSummary(formData.followUpAtDate, formData.followUpAtTime)
    : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-primary" />
            {campaignId ? "Edit Campaign" : "Create New Campaign"}
          </DialogTitle>
          <DialogDescription>
            Set up your email campaign with a sender and message content
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Campaign Name</Label>
            <Input
              id="name"
              placeholder="Q1 2025 Outreach"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="sender">Sender Account</Label>
            <Select
              value={formData.senderId}
              onValueChange={(value) => setFormData({ ...formData, senderId: value })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose a sender..." />
              </SelectTrigger>
              <SelectContent>
                {senders.length === 0 ? (
                  <div className="p-2 text-sm text-muted-foreground">
                    No senders available. Add one first.
                  </div>
                ) : (
                  senders.map((sender) => (
                    <SelectItem key={sender.id} value={sender.id}>
                      {sender.display_name || sender.email}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="subject">Subject</Label>
            <Input
              id="subject"
              placeholder="Enter campaign subject"
              value={formData.subject}
              onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="body">Body</Label>
            <Textarea
              id="body"
              placeholder="Enter campaign body"
              value={formData.bodyText}
              onChange={(e) => setFormData({ ...formData, bodyText: e.target.value })}
            />
          </div>

          <div className="grid gap-4 border rounded-md p-4">
            <div className="space-y-1">
              <Label className="font-bold">Follow-up</Label>
              <p className="text-xs text-muted-foreground">
                Configure when the follow-up email should go out. Generate the follow-up copy from the AI Template step.
              </p>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="follow-up-mode">Timing</Label>
              <Select
                value={formData.followUpMode}
                onValueChange={(value) => setFormData({ ...formData, followUpMode: value as FollowUpMode })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="delay">Custom delay after campaign send</SelectItem>
                  <SelectItem value="absolute">Specific date &amp; time</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {formData.followUpMode === "delay" ? (
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="follow-up-delay-value">Delay</Label>
                  <Input
                    id="follow-up-delay-value"
                    type="number"
                    min={1}
                    value={formData.followUpDelayValue}
                    onChange={(e) => setFormData({ ...formData, followUpDelayValue: e.target.value })}
                    placeholder="e.g. 3"
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="follow-up-delay-unit">Unit</Label>
                  <Select
                    value={formData.followUpDelayUnit}
                    onValueChange={(value) => setFormData({ ...formData, followUpDelayUnit: value as FollowUpUnit })}
                  >
                    <SelectTrigger id="follow-up-delay-unit">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FOLLOW_UP_UNITS.map((unit) => (
                        <SelectItem key={unit.value} value={unit.value}>
                          {unit.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="follow-up-date">Date</Label>
                  <Input
                    id="follow-up-date"
                    type="date"
                    value={formData.followUpAtDate}
                    onChange={(e) => setFormData({ ...formData, followUpAtDate: e.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="follow-up-time">Time</Label>
                  <Input
                    id="follow-up-time"
                    type="time"
                    value={formData.followUpAtTime}
                    onChange={(e) => setFormData({ ...formData, followUpAtTime: e.target.value })}
                  />
                </div>
              </div>
            )}

            {formData.followUpMode === "delay" && delaySummary && (
              <p className="text-xs text-muted-foreground">
                Follow-up will go out {delaySummary} after the campaign completes sending.
              </p>
            )}
            {formData.followUpMode === "absolute" && absoluteSummary && (
              <p className="text-xs text-muted-foreground">
                Follow-up will go out on {absoluteSummary}.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading || !formData.senderId}>
              {loading ? (campaignId ? "Updating..." : "Creating...") : (campaignId ? "Update Campaign" : "Create Campaign")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateCampaignDialog;