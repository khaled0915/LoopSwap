import { ArrowRight, Braces, Compass, MapPin, PencilLine } from 'lucide-react'

function RingIllustration() {
  return (
    <svg viewBox="0 0 310 175" role="img" aria-label="Example cycle. Khaled teaches Docker to Rafi, Rafi teaches Figma to Nusrat, and Nusrat teaches Algorithms to Khaled.">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#5a4d81" /></marker>
      </defs>
      <g fill="none" stroke="#5a4d81" strokeWidth="2" markerEnd="url(#arrow)">
        <path d="M175 27 Q218 35 236 91" /><path d="M217 129 Q155 164 93 129" /><path d="M74 91 Q90 41 134 27" />
      </g>
      <g className="edge-label"><text x="225" y="54">Docker</text><text x="155" y="162">Figma</text><text x="72" y="54">Algorithms</text></g>
      <g className="node">
        <circle cx="155" cy="25" r="20" /><text x="155" y="30">K</text>
        <circle cx="240" cy="114" r="20" /><text x="240" y="119">R</text>
        <circle cx="70" cy="114" r="20" /><text x="70" y="119">N</text>
      </g>
      <g className="node-name"><text x="155" y="63">Khaled</text><text x="240" y="152">Rafi</text><text x="70" y="152">Nusrat</text></g>
    </svg>
  )
}

export function Rings() {
  return <>
    <p className="eyebrow"><MapPin size={13} /> AIUB campus</p>
    <h1>Swap rings</h1>
    <p className="intro">Share a skill with one student and learn from another.</p>
    <section className="ring-card">
      <div className="card-head"><h2>Three-way swap</h2><span className="tag">Example</span></div>
      <RingIllustration />
    </section>
    <div className="stats" aria-label="Example match counts">
      <div><strong>0</strong>1-to-1 matches</div><div><strong>3</strong>LoopSwap matches</div>
    </div>
    <a className="action" href="#post">Post a swap intent <ArrowRight size={18} /></a>
  </>
}

const previews = {
  post: { title: 'Post a swap', description: 'Pair a skill you can teach with one you want to learn.', icon: PencilLine,
    rows: [['I can help with', 'Docker'], ['I need help with', 'Figma'], ['Session', '30 minutes']] },
  explore: { title: 'Explore', description: 'Discover the skills students are sharing on campus.', icon: Compass,
    rows: [['Rafi offers', 'Figma'], ['Looking for', 'Algorithms'], ['Campus spot', 'Library 4F']] },
  engine: { title: 'Engine & Demo', description: 'Inspect how campus skill requests connect into a ring.', icon: Braces,
    rows: [['Data source', 'Local demo'], ['Minimum ring', '2 students'], ['Maximum ring', '4 students']] },
} as const

export function PreviewScreen({ screen }: { screen: keyof typeof previews }) {
  const { title, description, icon: Icon, rows } = previews[screen]
  return <>
    <p className="eyebrow"><Icon size={14} /> Screen preview</p>
    <h1>{title}</h1><p className="intro">{description}</p>
    <dl className="preview-list">{rows.map(([name, value]) =>
      <div key={name}><dt>{name}</dt><dd>{value}</dd></div>
    )}</dl>
  </>
}
