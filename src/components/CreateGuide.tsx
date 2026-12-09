import { Sparkles } from 'lucide-react'

export function CreateGuide() {
  return <>
    <button type="button" className="copilot-hint" onClick={() => window.dispatchEvent(new CustomEvent('loopswap:open-copilot'))}>
      <Sparkles size={18} aria-hidden="true" />
      <span><b>Not sure how to write it?</b><small>The Copilot can draft any of these for you</small></span>
      <span className="copilot-hint-action">Ask the Copilot</span>
    </button>
    <section className="surface">
      <h2>What happens next</h2>
      <ol className="create-steps">
        <li>Choose a mode and fill in the form.</li>
        <li>Post the request. A swap shows a match preview before you post.</li>
        <li>Open Activity to accept your role or a helper’s claim, then arrange the meetup.</li>
      </ol>
      <p className="meta">Nothing is posted until you submit the form, and an unfinished draft stays on this device.</p>
    </section>
  </>
}
