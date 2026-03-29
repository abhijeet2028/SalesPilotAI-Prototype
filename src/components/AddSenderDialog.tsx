import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Mail, Lock, Server } from "lucide-react";

interface AddSenderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const AddSenderDialog = ({ open, onOpenChange, onSuccess }: AddSenderDialogProps) => {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    email: "",
    displayName: "",
    smtpPassword: "",
    smtpHost: "smtp.gmail.com",
    smtpPort: "587",
    dailyQuota: "500",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const { error } = await supabase.functions.invoke('upsert-sender', {
        body: {
          user_id: user.id,
          email: formData.email,
          display_name: formData.displayName,
          smtp_password: formData.smtpPassword,
          smtp_host: formData.smtpHost,
          smtp_port: parseInt(formData.smtpPort),
          daily_quota: parseInt(formData.dailyQuota),
        }
      });
      if (error) throw error;

      toast.success("Sender account added successfully!");
      onOpenChange(false);
      setFormData({
        email: "",
        displayName: "",
        smtpPassword: "",
        smtpHost: "smtp.gmail.com",
        smtpPort: "587",
        dailyQuota: "500",
      });
      onSuccess?.();
    } catch (error) {
      console.error("Error adding sender:", error);
      toast.error(error instanceof Error ? error.message : "Failed to add sender");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Add Email Sender</DialogTitle>
          <DialogDescription>
            Configure your email sending account. For Gmail, use an app password.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email Address</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                id="email"
                type="email"
                placeholder="sender@company.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
                className="pl-10"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="displayName">Display Name (Optional)</Label>
            <Input
              id="displayName"
              placeholder="Company Name"
              value={formData.displayName}
              onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="smtpPassword">SMTP App Password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                id="smtpPassword"
                type="password"
                placeholder="••••••••••••••••"
                value={formData.smtpPassword}
                onChange={(e) => setFormData({ ...formData, smtpPassword: e.target.value })}
                required
                className="pl-10"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              For Gmail: Generate an app password in your Google Account settings
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="smtpHost">SMTP Host</Label>
              <div className="relative">
                <Server className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="smtpHost"
                  value={formData.smtpHost}
                  onChange={(e) => setFormData({ ...formData, smtpHost: e.target.value })}
                  required
                  className="pl-10"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="smtpPort">SMTP Port</Label>
              <Input
                id="smtpPort"
                type="number"
                value={formData.smtpPort}
                onChange={(e) => setFormData({ ...formData, smtpPort: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="dailyQuota">Daily Sending Quota</Label>
            <Input
              id="dailyQuota"
              type="number"
              value={formData.dailyQuota}
              onChange={(e) => setFormData({ ...formData, dailyQuota: e.target.value })}
              required
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Adding..." : "Add Sender"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AddSenderDialog;