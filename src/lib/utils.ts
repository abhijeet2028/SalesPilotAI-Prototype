import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function applyPersonalizationTokens(template: string, contact: Record<string, any>): string {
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
}
