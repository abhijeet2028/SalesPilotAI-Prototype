import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Upload, FileSpreadsheet } from "lucide-react";
import Papa from "papaparse";

interface UploadContactsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaigns: any[];
  defaultCampaignId?: string;
  onSuccess?: (uploadedCount: number) => void;
}

const UploadContactsDialog = ({ open, onOpenChange, campaigns, defaultCampaignId, onSuccess }: UploadContactsDialogProps) => {
  const [loading, setLoading] = useState(false);
  const [selectedCampaign, setSelectedCampaign] = useState("");
  const [file, setFile] = useState<File | null>(null);

  // Initialize the selected campaign when dialog opens or default changes
  useEffect(() => {
    if (open && defaultCampaignId) {
      setSelectedCampaign(defaultCampaignId);
    }
  }, [open, defaultCampaignId]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile && selectedFile.type === "text/csv") {
      setFile(selectedFile);
    } else {
      toast.error("Please select a valid CSV file");
    }
  };

  const parseCSV = async (file: File): Promise<any[]> => {
    return new Promise((resolve, reject) => {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        dynamicTyping: false,
        transformHeader: (header) => header.toLowerCase().replace(/\s+/g, '_'),
        complete: (results) => resolve(results.data as any[]),
        error: (err) => reject(err),
      });
    });
  };

  const handleUpload = async () => {
    if (!file || !selectedCampaign) {
      toast.error("Please select both a campaign and a CSV file");
      return;
    }

    setLoading(true);
    try {
      const contacts = await parseCSV(file);

      const sanitized = contacts
        .filter(c => (c.email || '').toString().trim() !== '')
        .map(c => {
          const lower: any = {};
          Object.keys(c).forEach(k => {
            lower[k.toLowerCase()] = c[k];
          });
          const email = (lower.email || '').toString().trim();
          const first_name = (lower.first_name || lower.firstname || lower.name || '').toString().trim();
          const last_name = (lower.last_name || lower.lastname || '').toString().trim();
          const company = (lower.company || lower.organisation || lower.organization || '').toString().trim();
          const role = (lower.role || lower.designation || lower.title || '').toString().trim();
          const reserved = new Set(['email','first_name','firstname','name','last_name','lastname','company','organisation','organization','role','designation','title']);
          const custom_fields = Object.keys(lower)
            .filter(key => !reserved.has(key))
            .reduce((obj, key) => ({ ...obj, [key]: lower[key] }), {} as Record<string, any>);
          return { email, first_name, last_name, company, role, custom_fields };
        });

      // Chunked insert to Supabase for scalability
      const BATCH_SIZE = 1000;
      let insertedCount = 0;
      for (let i = 0; i < sanitized.length; i += BATCH_SIZE) {
        const chunk = sanitized.slice(i, i + BATCH_SIZE).map(contact => ({
          campaign_id: selectedCampaign,
          email: contact.email,
          first_name: contact.first_name,
          last_name: contact.last_name,
          company: contact.company,
          role: contact.role,
          custom_fields: contact.custom_fields
        }));
        if (chunk.length === 0) continue;
        const { error } = await supabase
          .from('contacts')
          .insert(chunk, { count: 'exact' });
        if (error) throw error;
        insertedCount += chunk.length;
      }

      toast.success(`Successfully uploaded ${insertedCount} contacts!`);
      onOpenChange(false);
      setFile(null);
      setSelectedCampaign("");
      onSuccess?.(insertedCount);
    } catch (error) {
      console.error("Error uploading contacts:", error);
      toast.error(error instanceof Error ? error.message : "Failed to upload contacts");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            Upload Contacts
          </DialogTitle>
          <DialogDescription>
            Upload a CSV file with your contacts. Required columns: email. Optional: first_name, last_name, company, role
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="campaign">Select Campaign</Label>
            <Select value={selectedCampaign} onValueChange={setSelectedCampaign}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a campaign..." />
              </SelectTrigger>
              <SelectContent>
                {campaigns.length === 0 ? (
                  <div className="p-2 text-sm text-muted-foreground">
                    No campaigns available. Create one first.
                  </div>
                ) : (
                  campaigns.map((campaign) => (
                    <SelectItem key={campaign.id} value={campaign.id}>
                      {campaign.name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="csv-file">CSV File</Label>
            <div className="border-2 border-dashed border-border rounded-lg p-6 text-center">
              <input
                id="csv-file"
                type="file"
                accept=".csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <label htmlFor="csv-file" className="cursor-pointer">
                <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  {file ? file.name : "Click to upload CSV file"}
                </p>
              </label>
            </div>
          </div>

          <div className="bg-muted p-3 rounded-md text-xs space-y-1">
            <p className="font-semibold">CSV Format Example:</p>
            <code className="block">
              email,first_name,last_name,company,role
              <br />
              john@company.com,John,Doe,Acme Inc,CEO
            </code>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button 
            onClick={handleUpload} 
            disabled={loading || !file || !selectedCampaign}
          >
            {loading ? "Uploading..." : "Upload Contacts"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default UploadContactsDialog;