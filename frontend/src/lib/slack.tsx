import {MessageSquare} from 'lucide-react';
import {useToast} from '@/components/feedback';
import {Button} from '@/components/ui/button';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';

/** "Discuss in Slack" links an officer set up (docs/decisions.md D17). Keys: general, Service, Brotherhood, Leadership, officers. */
export type SlackLinks = Partial<Record<'general' | 'Service' | 'Brotherhood' | 'Leadership' | 'officers', {label: string; url: string}>>;

export function useSlackLinks(): SlackLinks {
  const live = useLiveQuery<SlackLinks>('/api/slack/links', ONCE);
  return live.data && typeof live.data === 'object' && !Array.isArray(live.data) ? live.data : {};
}

/**
 * Copies a short message to paste into Slack. It links to the app's own page, which asks the reader to sign in;
 * it never contains a check-in link or QR code.
 */
export function CopyForSlack({text, label = 'Copy for Slack'}: {text: string; label?: string}) {
  const toast = useToast();
  return (
    <Button
      variant="secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast.success('Copied. Paste it into Slack.');
        } catch {
          toast.error('Could not copy. Your browser blocked the clipboard.');
        }
      }}
    >
      <MessageSquare size={16} aria-hidden="true" />
      {label}
    </Button>
  );
}

/** A plain link to a Slack channel, if one is set for this topic (falls back to the general channel). */
export function DiscussInSlack({links, topic}: {links: SlackLinks; topic?: string | null}) {
  const link = (topic && links[topic as keyof SlackLinks]) || links.general;
  if (!link) return null;
  return (
    <Button variant="quiet" asChild>
      <a href={link.url} target="_blank" rel="noopener noreferrer">
        Discuss in {link.label}
      </a>
    </Button>
  );
}
