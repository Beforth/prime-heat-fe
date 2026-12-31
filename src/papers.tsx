import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { fetchFile } from './api'
import { Button } from './components/ui/button'
import { DownloadIcon, ExternalLinkIcon, PrinterIcon } from './components/ui/icons'
import { Load, Page } from './parts'
import { listPaper } from './print-list'
import { reportAddress } from './reports'

/** A paper as the server makes it: a PDF to look at, print or save. The browser adds nothing to it. */
export function Paper({ kind, id }: { kind: string; id: string }) {
  const [list] = React.useState(listPaper), [opened] = React.useState(() => Date.now()), path = kind === 'report' ? reportAddress(id) : kind === 'list' ? 'papers/list/' : `papers/${kind}/${id}/`
  // One fixed copy. Loading it again by itself would throw the reader back to page 1.
  const file = useQuery({ queryKey: [path, 'pdf', kind === 'list' && opened], queryFn: () => { if (kind !== 'list') return fetchFile(path); if (!list) throw new Error('This print is gone because the page was loaded again. Go back to the list and press Print.'); return fetchFile(path, list) }, retry: false, refetchInterval: false, refetchOnWindowFocus: false, staleTime: Infinity, gcTime: 0 })
  return <Load query={file}>{(f) => <Sheet name={f.name} blob={f.blob} />}</Load>
}

function Sheet({ name, blob }: { name: string; blob: Blob }) {
  const [url, setUrl] = React.useState(''), view = React.useRef<HTMLIFrameElement>(null)
  React.useEffect(() => { const made = URL.createObjectURL(blob); setUrl(made); return () => URL.revokeObjectURL(made) }, [blob])
  const inside = navigator.pdfViewerEnabled !== false
  const print = () => { try { view.current!.contentWindow!.focus(); view.current!.contentWindow!.print() } catch { window.open(url) } }
  return (
    <Page fill title={name.replace(/\.pdf$/, '')} note="This is the finished document. Print it, or download it to keep or send." act={url && <>
      {inside && <Button data-print onClick={print}><PrinterIcon />Print</Button>}<Button variant="outline" asChild><a href={url} download={name}><DownloadIcon />Download</a></Button></>}>
      {url && (inside ? <iframe ref={view} title={name} src={`${url}#toolbar=0&navpanes=0&view=FitH`} className="min-h-96 w-full flex-1 rounded-lg border bg-card" />
        // Most phones cannot show a PDF inside a page.
        : <div className="grid justify-items-center gap-3 rounded-lg border bg-card px-4 py-10 text-center text-sm"><p>This device opens PDF files in its own viewer. You can print from there.</p><Button asChild><a href={url} target="_blank" rel="noreferrer"><ExternalLinkIcon />Open the document</a></Button></div>)}
    </Page>
  )
}
