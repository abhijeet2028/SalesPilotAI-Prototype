import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { LogOut, Mail, Users, TrendingUp, Send, Sparkles, Plus, BarChart3, Sun, Moon } from "lucide-react";
import { toast } from "sonner";
import type { User } from "@supabase/supabase-js";
import AddSenderDialog from "@/components/AddSenderDialog";
import AITemplateDialog from "@/components/AITemplateDialog";
import UploadContactsDialog from "@/components/UploadContactsDialog";
import CreateCampaignDialog from "@/components/CreateCampaignDialog";
import { Progress } from "@/components/ui/progress";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
} from "@/components/ui/chart";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { useTheme } from "next-themes";

type GuidedStep = 'create' | 'template' | 'contacts' | null;
type MetricsState = {
  totalCampaigns: number;
  totalSent: number;
  convertedContacts: number;
  conversionRate: number;
  totalContacts: number;
  failedMessages: number;
  bouncedMessages: number;
};

type TimelinePoint = {
  raw: string;
  label: string;
  sent: number;
  failed: number;
  bounced: number;
};

const TIMELINE_CHART_CONFIG = {
  sent: { label: "Sent Emails", color: "hsl(var(--primary))" },
  failed: { label: "Failed Sends", color: "hsl(var(--destructive))" },
  bounced: { label: "Bounced", color: "hsl(25 95% 53%)" },
};

const OUTCOME_CHART_CONFIG = {
  Sent: { label: "Sent", color: "hsl(var(--primary))" },
  Converted: { label: "Converted", color: "hsl(142 71% 45%)" },
  Failed: { label: "Failed", color: "hsl(var(--destructive))" },
  Bounced: { label: "Bounced", color: "hsl(25 95% 53%)" },
};

const STATUS_CHART_CONFIG = {
  count: { label: "Campaigns" },
};

const OUTCOME_COLOR_MAP: Record<string, string> = {
  Sent: "hsl(var(--primary))",
  Converted: "hsl(142 71% 45%)",
  Failed: "hsl(var(--destructive))",
  Bounced: "hsl(25 95% 53%)",
};

const STATUS_COLOR_MAP: Record<string, string> = {
  draft: "hsl(var(--muted-foreground))",
  scheduled: "hsl(42 95% 55%)",
  sending: "hsl(var(--primary))",
  completed: "hsl(142 71% 45%)",
  failed: "hsl(var(--destructive))",
};

// Helper function to send email via backend
async function sendMailToBackend(data: {userId: string, to: string, subject: string, text: string}) {
  const response = await fetch('http://localhost:5000/api/send-email', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.message || 'Failed to send email via backend');
  }
  const result = await response.json();
  return result.success;
}

const formatFollowUpDelay = (minutes?: number | null) => {
  if (!minutes) return "";
  if (minutes % (60 * 24) === 0) {
    const days = minutes / (60 * 24);
    return `${days} day${days === 1 ? "" : "s"}`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
};

const Dashboard = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [showAddSender, setShowAddSender] = useState(false);
  const [showAITemplate, setShowAITemplate] = useState(false);
  const [showUploadContacts, setShowUploadContacts] = useState(false);
  const [showCreateCampaign, setShowCreateCampaign] = useState(false);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [guidedStep, setGuidedStep] = useState<GuidedStep>(null);
  const [sendingProgress, setSendingProgress] = useState<Record<string, { total: number; sent: number; status: string }>>({});
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metrics, setMetrics] = useState<MetricsState>({
    totalCampaigns: 0,
    totalSent: 0,
    convertedContacts: 0,
    conversionRate: 0,
    totalContacts: 0,
    failedMessages: 0,
    bouncedMessages: 0,
  });
  const [timelineData, setTimelineData] = useState<TimelinePoint[]>([]);
  const [showInsights, setShowInsights] = useState(false);
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [themeMounted, setThemeMounted] = useState(false);
  const toggleTheme = useCallback(() => {
    const nextTheme = (resolvedTheme ?? theme) === "dark" ? "light" : "dark";
    setTheme(nextTheme);
  }, [resolvedTheme, theme, setTheme]);

  useEffect(() => {
    setThemeMounted(true);
  }, []);

  const fetchMetrics = useCallback(async () => {
    setMetricsLoading(true);
    try {
      const [campaignsResp, contactsResp, sentResp, failedResp, bouncedResp, convertedResp] = await Promise.all([
        supabase.from('campaigns').select('id', { count: 'exact', head: true }),
        supabase.from('contacts').select('id', { count: 'exact', head: true }),
        supabase.from('messages').select('id', { count: 'exact', head: true }).eq('status', 'sent'),
        supabase.from('messages').select('id', { count: 'exact', head: true }).eq('status', 'failed'),
        supabase.from('messages').select('id', { count: 'exact', head: true }).eq('status', 'bounced'),
        supabase.from('events').select('message_id', { count: 'exact', head: true }).eq('event_type', 'replied'),
      ]);

      const aggregateErrors = [
        campaignsResp.error,
        contactsResp.error,
        sentResp.error,
        failedResp.error,
        bouncedResp.error,
        convertedResp.error,
      ].filter(Boolean);

      if (aggregateErrors.length > 0) {
        throw aggregateErrors[0];
      }

      const totalCampaigns = campaignsResp.count ?? 0;
      const totalContacts = contactsResp.count ?? 0;
      const totalSent = sentResp.count ?? 0;
      const failedMessages = failedResp.count ?? 0;
      const bouncedMessages = bouncedResp.count ?? 0;
      const convertedContacts = convertedResp.count ?? 0;
      const conversionRate = totalSent > 0 ? parseFloat(((convertedContacts / totalSent) * 100).toFixed(1)) : 0;

      setMetrics({
        totalCampaigns,
        totalSent,
        convertedContacts,
        conversionRate,
        totalContacts,
        failedMessages,
        bouncedMessages,
      });

      const windowStart = new Date();
      windowStart.setDate(windowStart.getDate() - 14);
      const windowStartIso = windowStart.toISOString();

      const { data: recentMessages, error: timelineError } = await supabase
        .from('messages')
        .select('created_at, sent_at, status')
        .gte('created_at', windowStartIso);

      if (timelineError) {
        throw timelineError;
      }

      const timelineMap = new Map<string, { sent: number; failed: number; bounced: number }>();

      for (let i = 0; i <= 14; i++) {
        const day = new Date(windowStart);
        day.setDate(windowStart.getDate() + i);
        const key = day.toISOString().slice(0, 10);
        timelineMap.set(key, { sent: 0, failed: 0, bounced: 0 });
      }

      for (const message of recentMessages ?? []) {
        const isoSource = message.sent_at ?? message.created_at;
        if (!isoSource) continue;
        const key = isoSource.slice(0, 10);
        if (!timelineMap.has(key)) {
          timelineMap.set(key, { sent: 0, failed: 0, bounced: 0 });
        }
        const entry = timelineMap.get(key)!;
        if (message.status === 'sent') {
          entry.sent += 1;
        } else if (message.status === 'failed') {
          entry.failed += 1;
        } else if (message.status === 'bounced') {
          entry.bounced += 1;
        }
      }

      const orderedTimeline = Array.from(timelineMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([raw, counts]) => ({
          raw,
          label: new Date(raw).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          ...counts,
        }));

      setTimelineData(orderedTimeline);
    } catch (error) {
      console.error('Error fetching metrics:', error);
      toast.error('Failed to load dashboard metrics');
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  const fetchCampaigns = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('campaigns')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      const baseCampaigns = data || [];

      // Augment with history: sent count and last sent timestamp
      const ids = baseCampaigns.map(c => c.id);
      if (ids.length > 0) {
        const { data: msgs, error: msgErr } = await supabase
          .from('messages')
          .select('campaign_id, sent_at, status')
          .in('campaign_id', ids);
        if (!msgErr && msgs) {
          const sentMap: Record<string, { sentCount: number; lastSentAt: string | null }> = {};
          for (const c of baseCampaigns) {
            sentMap[c.id] = { sentCount: 0, lastSentAt: null };
          }
          msgs.forEach(m => {
            if (m.status === 'sent') {
              sentMap[m.campaign_id].sentCount += 1;
              if (!sentMap[m.campaign_id].lastSentAt || (m.sent_at && m.sent_at > sentMap[m.campaign_id].lastSentAt!)) {
                sentMap[m.campaign_id].lastSentAt = m.sent_at;
              }
            }
          });
          setCampaigns(baseCampaigns.map(c => ({ ...c, sentCount: sentMap[c.id]?.sentCount || 0, lastSentAt: sentMap[c.id]?.lastSentAt || null })) as any);
        } else {
          setCampaigns(baseCampaigns);
        }
      } else {
        setCampaigns(baseCampaigns);
      }
    } catch (error: any) {
      console.error('Error fetching campaigns:', error.message || error);
      toast.error(`Failed to load campaigns: ${error.message || 'Unknown error'}`);
    }
  }, []);

  useEffect(() => {
    const checkUser = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/auth");
        return;
      }
      setUser(session.user);
      await Promise.all([fetchCampaigns(), fetchMetrics()]);
      setLoading(false);
    };

    checkUser();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (!session) {
        navigate("/auth");
      } else {
        fetchCampaigns();
        fetchMetrics();
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate, fetchCampaigns, fetchMetrics]);

  // Rate-limited sending loop (client-side queue demo)
  const startCampaignSend = async (campaign: any) => {
    try {
      // Load sender to get per-minute limit
      const { data: sender, error: senderErr } = await supabase
        .from('senders')
        .select('per_minute_limit, id')
        .eq('id', campaign.sender_id)
        .single();
      if (senderErr) throw senderErr;
      const perMinute = Math.max(1, sender?.per_minute_limit || 2);

      // Load contacts for this campaign
      const { data: contacts, error: contactsErr } = await supabase
        .from('contacts')
        .select('id, email, first_name, last_name, company, role')
        .eq('campaign_id', campaign.id);
      if (contactsErr) throw contactsErr;
      const total = contacts?.length || 0;
      if (total === 0) {
        toast.error('No contacts to send');
        return;
      }

      // Load existing messages to avoid duplicates
      const { data: existingMsgs } = await supabase
        .from('messages')
        .select('contact_id')
        .eq('campaign_id', campaign.id);
      const existingSet = new Set((existingMsgs || []).map(m => m.contact_id));

      // Update campaign status to sending
      await supabase.from('campaigns').update({ status: 'sending' }).eq('id', campaign.id);
      setSendingProgress(prev => ({ ...prev, [campaign.id]: { total, sent: 0, status: 'sending' } }));
      fetchCampaigns();
    fetchMetrics();

      // Helper: personalize with tokens from contact
      const applyTokens = (template: string, contact: any) => {
        if (!template) return template;
        const tokenMap: Record<string, string> = {
          '{{first_name}}': contact.first_name || '',
          '{{last_name}}': contact.last_name || '',
          '{{company}}': contact.company || '',
          '{{role}}': contact.role || '',
          '{Name}': contact.first_name || '',
          '{Company}': contact.company || '',
          '{Designation}': contact.role || '',
        };
        let result = template;
        for (const [token, value] of Object.entries(tokenMap)) {
          result = result.split(token).join(value);
        }
        return result;
      };

      // Process in batches per minute (using 1000ms step for demo purposes)
      let index = 0;
      const batchSize = perMinute;
      const processBatch = async () => {
        const end = Math.min(index + batchSize, total);
        const batch = (contacts || []).slice(index, end);
        // Create messages if not exists and mark sent
        for (const contact of batch) {
          if (!existingSet.has(contact.id)) {
            // Personalize
            const subj = applyTokens(campaign.subject, contact);
            const bodyText = applyTokens(campaign.body_text, contact);
            const bodyHtml = campaign.body_html || `<p>${bodyText.replace(/\n/g, '</p><p>')}</p>`;

            // Retry up to 3 times for robustness (simulating send + persist)
            let attempts = 0;
            let success = false;
            let lastErr: any = null;
            let emailSentSuccessfully = false;
            if (user?.id) { // Ensure user is logged in to get userId
              while (attempts < 3 && !emailSentSuccessfully) {
                attempts++;
                try {
                  await sendMailToBackend({
                    userId: user.id,
                    to: contact.email,
                    subject: subj,
                    text: bodyText,
                  });
                  emailSentSuccessfully = true;
                } catch (e: any) {
                  lastErr = e;
                  console.warn(`Attempt ${attempts} to send email to ${contact.email} failed: ${e.message}`);
                  await new Promise(r => setTimeout(r, 300)); // Wait before retrying
                }
              }
            } else {
              lastErr = new Error("User not authenticated for sending email.");
            }

            // Log the message status in Supabase based on backend response
            if (emailSentSuccessfully) {
              const { error: insertErr } = await supabase
                .from('messages')
                .insert({
                  campaign_id: campaign.id,
                  contact_id: contact.id,
                  sender_id: campaign.sender_id,
                  subject: subj,
                  body_text: bodyText,
                  body_html: bodyHtml,
                  status: 'sent',
                  sent_at: new Date().toISOString(),
                });
              if (insertErr) throw insertErr;
            } else {
              await supabase.from('messages').insert({
                campaign_id: campaign.id,
                contact_id: contact.id,
                sender_id: campaign.sender_id,
                subject: subj,
                body_text: bodyText,
                body_html: bodyHtml,
                status: 'failed',
                error_message: lastErr?.message || 'Unknown error',
              });
            }
          }
        }
        index = end;
        setSendingProgress(prev => ({ ...prev, [campaign.id]: { total, sent: Math.min(end, total), status: index >= total ? 'completed' : 'sending' } }));
        if (index < total) {
          setTimeout(processBatch, 1000);
        } else {
          const completedAt = new Date();
          const completionPayload: Record<string, any> = {
            status: 'completed',
            completed_at: completedAt.toISOString(),
          };

          if (!campaign.follow_up_at && campaign.follow_up_delay_minutes) {
            const scheduled = new Date(completedAt.getTime() + campaign.follow_up_delay_minutes * 60000);
            completionPayload.follow_up_at = scheduled.toISOString();
          }

          await supabase.from('campaigns').update(completionPayload).eq('id', campaign.id);
          toast.success('Campaign completed');
          fetchCampaigns();
          fetchMetrics();
        }
      };

      processBatch();
    } catch (err) {
      console.error(err);
      toast.error('Failed to start sending');
    }
  };

  const statsCards = useMemo(() => [
    {
      name: "Total Campaigns",
      value: metricsLoading ? "..." : metrics.totalCampaigns.toLocaleString(),
      icon: Mail,
      description: "All campaigns to date",
      color: "text-primary",
    },
    {
      name: "Total Sent",
      value: metricsLoading ? "..." : metrics.totalSent.toLocaleString(),
      icon: Send,
      description: "Delivered emails",
      color: "text-success",
    },
    {
      name: "Conversion Rate",
      value: metricsLoading
        ? "..."
        : metrics.totalSent > 0
          ? `${metrics.conversionRate.toFixed(1)}%`
          : "0%",
      icon: TrendingUp,
      description: metricsLoading ? "Calculating" : `${metrics.convertedContacts.toLocaleString()} conversions logged`,
      color: "text-warning",
    },
    {
      name: "Contacts",
      value: metricsLoading ? "..." : metrics.totalContacts.toLocaleString(),
      icon: Users,
      description: "Unique prospects in campaigns",
      color: "text-accent",
    },
  ], [metrics, metricsLoading]);

  const campaignStatusData = useMemo(() => {
    if (campaigns.length === 0) {
      return [];
    }
    const counts: Record<string, number> = {};
    campaigns.forEach((campaign) => {
      const statusKey = (campaign.status || 'unknown').toLowerCase();
      counts[statusKey] = (counts[statusKey] || 0) + 1;
    });
    return Object.entries(counts).map(([status, count]) => ({
      status,
      label: status.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()),
      count,
    }));
  }, [campaigns]);

  const messageOutcomeData = useMemo(() => [
    { name: 'Sent', value: metrics.totalSent },
    { name: 'Converted', value: metrics.convertedContacts },
    { name: 'Failed', value: metrics.failedMessages },
    { name: 'Bounced', value: metrics.bouncedMessages },
  ], [metrics]);

  const hasTimelineActivity = useMemo(
    () => timelineData.some((point) => point.sent + point.failed + point.bounced > 0),
    [timelineData],
  );

  const hasOutcomeData = useMemo(
    () => messageOutcomeData.some((item) => item.value > 0),
    [messageOutcomeData],
  );

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    toast.success("Signed out successfully");
    navigate("/auth");
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-primary/5">
      {/* Header */}
      <header className="border-b border-border/40 bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              SalesPilotAI
            </h1>
          </div>
          <div className="flex items-center gap-4">
            {themeMounted && (
              <Button
                variant="outline"
                size="icon"
                onClick={toggleTheme}
                className="h-9 w-9"
                aria-label="Toggle color theme"
              >
                {(resolvedTheme ?? theme) === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            )}
            <span className="text-sm text-muted-foreground">
              {user?.email}
            </span>
            <Button variant="ghost" size="sm" onClick={handleSignOut}>
              <LogOut className="h-4 w-4 mr-2" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        {/* Welcome Section */}
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-2">Welcome back!</h2>
          <p className="text-muted-foreground">
            Manage your email campaigns and track performance
          </p>
        </div>

        {/* Quick Actions */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5 mb-8">
          <Card 
            className="border-primary/20 bg-gradient-to-br from-primary/5 to-transparent hover:shadow-lg transition-all cursor-pointer"
            onClick={() => { setGuidedStep('create'); setShowCreateCampaign(true); }}
          >
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">New Campaign</CardTitle>
              <Plus className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                Create a new email campaign
              </p>
            </CardContent>
          </Card>
          
          <Card 
            className="border-accent/20 bg-gradient-to-br from-accent/5 to-transparent hover:shadow-lg transition-all cursor-pointer"
            onClick={() => setShowAddSender(true)}
          >
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Add Sender</CardTitle>
              <Mail className="h-4 w-4 text-accent" />
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                Configure email sender account
              </p>
            </CardContent>
          </Card>
          
          <Card 
            className="border-success/20 bg-gradient-to-br from-success/5 to-transparent hover:shadow-lg transition-all cursor-pointer"
            onClick={() => setShowUploadContacts(true)}
          >
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Upload Contacts</CardTitle>
              <Users className="h-4 w-4 text-success" />
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                Import contacts from CSV
              </p>
            </CardContent>
          </Card>
          
          <Card 
            className="border-warning/20 bg-gradient-to-br from-warning/5 to-transparent hover:shadow-lg transition-all cursor-pointer"
            onClick={() => setShowAITemplate(true)}
          >
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">AI Templates</CardTitle>
              <Sparkles className="h-4 w-4 text-warning" />
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                Generate email with AI
              </p>
            </CardContent>
          </Card>

          <Sheet open={showInsights} onOpenChange={setShowInsights}>
            <SheetTrigger asChild>
              <Card className="border-muted/60 bg-gradient-to-br from-background to-primary/5 hover:shadow-lg transition-all cursor-pointer">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Visual Insights</CardTitle>
                  <BarChart3 className="h-4 w-4 text-primary" />
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground">
                    Open interactive charts &amp; performance highlights
                  </p>
                </CardContent>
              </Card>
            </SheetTrigger>
            <SheetContent side="bottom" className="h-[80vh] overflow-hidden">
              <SheetHeader>
                <SheetTitle>Visual Insights</SheetTitle>
                <SheetDescription>
                  Explore your outreach trends, conversion momentum, and campaign health in one glance.
                </SheetDescription>
              </SheetHeader>
              <div className="mt-6 flex h-[calc(100%-4.5rem)] flex-col overflow-hidden">
                <div className="flex-1 overflow-y-auto pr-2">
                  <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                    <Card>
                      <CardHeader className="flex flex-col gap-1">
                        <CardTitle className="text-base">Send Volume</CardTitle>
                        <CardDescription>14-day view of sends, fails, and bounces</CardDescription>
                      </CardHeader>
                      <CardContent className="h-[260px]">
                        {timelineData.length === 0 ? (
                          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                            {metricsLoading ? "Loading metrics..." : "No send activity recorded yet"}
                          </div>
                        ) : hasTimelineActivity ? (
                          <ChartContainer config={TIMELINE_CHART_CONFIG} className="!aspect-auto h-full w-full">
                            <AreaChart data={timelineData}>
                              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                              <XAxis dataKey="label" />
                              <YAxis allowDecimals={false} />
                              <ChartTooltip content={<ChartTooltipContent />} />
                              <ChartLegend content={<ChartLegendContent />} />
                              <Area type="monotone" dataKey="sent" stroke="var(--color-sent)" fill="var(--color-sent)" fillOpacity={0.12} strokeWidth={2} />
                              <Area type="monotone" dataKey="failed" stroke="var(--color-failed)" fill="var(--color-failed)" fillOpacity={0.08} strokeWidth={2} strokeDasharray="6 4" />
                              <Area type="monotone" dataKey="bounced" stroke="var(--color-bounced)" fill="var(--color-bounced)" fillOpacity={0.08} strokeWidth={2} strokeDasharray="3 3" />
                            </AreaChart>
                          </ChartContainer>
                        ) : (
                          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                            No send activity in the selected window
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader className="flex flex-col gap-1">
                        <CardTitle className="text-base">Email Outcomes</CardTitle>
                        <CardDescription>Compare conversions against other states</CardDescription>
                      </CardHeader>
                      <CardContent className="h-[260px]">
                        {hasOutcomeData ? (
                          <ChartContainer config={OUTCOME_CHART_CONFIG} className="!aspect-auto h-full w-full">
                            <BarChart data={messageOutcomeData} layout="vertical" margin={{ left: 24 }}>
                              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                              <XAxis type="number" allowDecimals={false} />
                              <YAxis type="category" dataKey="name" width={96} />
                              <ChartTooltip content={<ChartTooltipContent />} />
                              <Bar dataKey="value" radius={[0, 6, 6, 0]}>
                                {messageOutcomeData.map((item) => (
                                  <Cell key={item.name} fill={OUTCOME_COLOR_MAP[item.name] || 'hsl(var(--primary))'} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ChartContainer>
                        ) : (
                          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                            {metricsLoading ? "Loading metrics..." : "No email events logged yet"}
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader className="flex flex-col gap-1">
                        <CardTitle className="text-base">Campaign Status Mix</CardTitle>
                        <CardDescription>See how work-in-progress campaigns stack up</CardDescription>
                      </CardHeader>
                      <CardContent className="h-[260px]">
                        {campaignStatusData.length === 0 ? (
                          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                            {campaigns.length === 0 ? "Create a campaign to see status trends" : "No status data available"}
                          </div>
                        ) : (
                          <ChartContainer config={STATUS_CHART_CONFIG} className="!aspect-auto h-full w-full">
                            <BarChart data={campaignStatusData}>
                              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                              <XAxis dataKey="label" />
                              <YAxis allowDecimals={false} />
                              <ChartTooltip content={<ChartTooltipContent />} />
                              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                                {campaignStatusData.map((item) => (
                                  <Cell key={item.status} fill={STATUS_COLOR_MAP[item.status] || 'hsl(var(--primary))'} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ChartContainer>
                        )}
                      </CardContent>
                    </Card>
                  </div>

                  <div className="mt-6 grid gap-4 sm:grid-cols-2">
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-base">Conversion Pulse</CardTitle>
                        <CardDescription>Quick glance at your current conversion momentum</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="flex flex-col gap-3">
                          <div>
                            <p className="text-sm text-muted-foreground">Converted Contacts</p>
                            <p className="text-2xl font-semibold">{metrics.convertedContacts.toLocaleString()}</p>
                          </div>
                          <div className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                            {metrics.totalSent > 0
                              ? `You're converting ${metrics.conversionRate.toFixed(1)}% of sent emails.`
                              : "Send a campaign to start measuring conversions."}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-base">Deliverability Watch</CardTitle>
                        <CardDescription>Track friction points impacting reach</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="grid grid-cols-2 gap-4 text-sm">
                          <div className="rounded-md bg-muted/60 p-3">
                            <span className="text-muted-foreground">Failed</span>
                            <p className="text-xl font-semibold">{metrics.failedMessages.toLocaleString()}</p>
                          </div>
                          <div className="rounded-md bg-muted/60 p-3">
                            <span className="text-muted-foreground">Bounced</span>
                            <p className="text-xl font-semibold">{metrics.bouncedMessages.toLocaleString()}</p>
                          </div>
                        </div>
                        <p className="mt-3 text-xs text-muted-foreground">
                          Keep bounced mail under control to protect your sender reputation. Investigate spikes promptly.
                        </p>
                      </CardContent>
                    </Card>
                  </div>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>

        {/* Stats Grid */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-8">
          {statsCards.map((stat) => (
            <Card key={stat.name} className="hover:shadow-md transition-shadow">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{stat.name}</CardTitle>
                <stat.icon className={`h-4 w-4 ${stat.color}`} />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stat.value}</div>
                <p className="text-xs text-muted-foreground">
                  {stat.description}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Recent Campaigns */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Campaigns</CardTitle>
            <CardDescription>
              Your latest email campaigns and their performance
            </CardDescription>
          </CardHeader>
          <CardContent>
            {campaigns.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Mail className="h-12 w-12 text-muted-foreground/50 mb-4" />
                <h3 className="font-semibold text-lg mb-2">No campaigns yet</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Create your first campaign to start reaching your audience
                </p>
                <Button onClick={() => { setGuidedStep('create'); setShowCreateCampaign(true); }}>
                  <Plus className="h-4 w-4 mr-2" />
                  Create Campaign
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                {campaigns.map((c) => (
                  <div key={c.id} className="flex items-center justify-between border rounded-md p-4">
                    <div>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">Status: {c.status}</div>
                      {c.follow_up_delay_minutes && (
                        <div className="text-xs text-muted-foreground">
                          Follow-up delay: {formatFollowUpDelay(c.follow_up_delay_minutes)} after completion
                        </div>
                      )}
                      {c.follow_up_at && (
                        <div className="text-xs text-muted-foreground">Follow-up scheduled for: {new Date(c.follow_up_at).toLocaleString()}</div>
                      )}
                      {typeof c.sentCount !== 'undefined' && (
                        <div className="text-xs text-muted-foreground">Sent: {c.sentCount}{c.lastSentAt ? ` • Last: ${new Date(c.lastSentAt).toLocaleString()}` : ''}</div>
                      )}
                      {sendingProgress[c.id] && (
                        <div className="mt-2">
                          <div className="text-xs mb-1">{sendingProgress[c.id].sent}/{sendingProgress[c.id].total} sent</div>
                          <div className="w-full h-2 bg-muted rounded">
                            <div className="h-2 bg-primary rounded" style={{ width: `${Math.min(100, Math.round((sendingProgress[c.id].sent / Math.max(1, sendingProgress[c.id].total)) * 100))}%` }} />
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={() => { setActiveCampaignId(c.id); setShowUploadContacts(true); }}>Upload CSV</Button>
                      <Button variant="outline" size="sm" onClick={() => { setActiveCampaignId(c.id); setShowAITemplate(true); }}>Generate Emails</Button>
                      <Button size="sm" onClick={async () => {
                        try {
                          const { error } = await supabase.from('campaigns').update({ status: 'scheduled' }).eq('id', c.id);
                          if (error) throw error;
                          toast.success('Campaign scheduled to start');
                          fetchCampaigns();
                          fetchMetrics();
                          // The client-side sending loop (startCampaignSend) will handle the actual sending.
                          // No need to invoke the server-side 'send-campaign' function for local Postfix setup.
                          startCampaignSend(c); // Manually trigger the client-side sending loop
                        } catch (err) {
                          toast.error('Failed to start campaign');
                        }
                      }}>Start Campaign</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Dialogs */}
      <AddSenderDialog 
        open={showAddSender} 
        onOpenChange={setShowAddSender}
        onSuccess={() => {
          fetchCampaigns();
          fetchMetrics();
        }}
      />
      <AITemplateDialog 
        open={showAITemplate} 
        onOpenChange={(open) => {
          setShowAITemplate(open);
          if (!open && guidedStep === 'template') {
            setGuidedStep(null);
          }
        }}
        campaignId={activeCampaignId || undefined}
        onSuccess={async (tpl) => {
          if (!activeCampaignId) {
            toast.error('Select a campaign before applying the template');
            return;
          }
          try {
            const { error } = await supabase.from('campaigns').update({
              subject: tpl.subject,
              preheader: tpl.preheader,
              body_text: tpl.bodyText,
              body_html: tpl.bodyHtml,
            }).eq('id', activeCampaignId);
            if (error) throw error;
            toast.success('Campaign content updated from AI template');
            fetchCampaigns();
          } catch (err) {
            console.error(err);
            toast.error('Failed to apply AI template');
          }
          if (guidedStep === 'template') {
            setShowAITemplate(false);
            setShowUploadContacts(true);
            setGuidedStep('contacts');
          }
        }}
        onFollowUpGenerated={async (followUp) => {
          if (!activeCampaignId) {
            toast.error('Select a campaign before saving the follow-up');
            return;
          }
          try {
            const { error } = await supabase.from('campaigns').update({
              follow_up_subject: followUp.subject,
              follow_up_body: followUp.bodyText,
            }).eq('id', activeCampaignId);
            if (error) throw error;
            toast.success('Follow-up saved to campaign');
            fetchCampaigns();
          } catch (err) {
            console.error(err);
            toast.error('Failed to save follow-up copy');
          }
        }}
      />
      <UploadContactsDialog 
        open={showUploadContacts} 
        onOpenChange={(open) => {
          setShowUploadContacts(open);
          if (!open && guidedStep === 'contacts') {
            setGuidedStep(null);
          }
        }}
        campaigns={campaigns}
        defaultCampaignId={activeCampaignId || undefined}
        onSuccess={() => {
          // After contacts upload, proceed to Start Campaign in guided flow
          if (guidedStep === 'contacts') {
            setShowUploadContacts(false);
            // Optionally trigger start/schedule here or show a toast prompt
            toast.success("Contacts ready. You can start the campaign from Recent Campaigns.");
            setGuidedStep(null);
          }
          fetchCampaigns();
          fetchMetrics();
        }}
      />
      <CreateCampaignDialog 
        open={showCreateCampaign} 
        onOpenChange={(open) => {
          setShowCreateCampaign(open);
          if (!open && guidedStep === 'create' && !activeCampaignId) {
            // if user closes without creating, reset flow
            setGuidedStep(null);
          }
        }}
        onSuccess={(newCampaignId) => {
          fetchCampaigns();
          fetchMetrics();
          setActiveCampaignId(newCampaignId || null);
          if (guidedStep === 'create') {
            // After campaign creation, ensure a sender exists; otherwise prompt Add Sender first
            setShowCreateCampaign(false);
            setShowAITemplate(true);
            setGuidedStep('template');
          }
        }}
        campaignId={activeCampaignId || undefined}
      />
    </div>
  );
};

export default Dashboard;
