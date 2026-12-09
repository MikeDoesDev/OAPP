import {Download} from 'lucide-react';
import {Button} from '@/components/ui/button';

/**
 * "Download CSV": a plain link to a server export. The server checks the same permissions as the screen, names the
 * file and writes the download to the audit log. No `download` attribute, so the browser keeps the server's file name.
 */
export function DownloadCsv({href}: {href: string}) {
  return (
    <Button variant="secondary" asChild>
      <a href={href}>
        <Download size={16} aria-hidden="true" />
        Download CSV
      </a>
    </Button>
  );
}
