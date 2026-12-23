import { ArrowRight, GraduationCap, Info, Repeat2, Sparkles, Users, Zap, MessagesSquare, Infinity as InfinityIcon } from 'lucide-react'

const services = [
  { tone: 'indigo', icon: Repeat2, tag: 'Swap Rings', name: 'Skill Exchange',
    text: 'Join reciprocal swap rings where everyone teaches what they know and learns what they need. No one-sided favors.' },
  { tone: 'coral', icon: Zap, tag: 'Ranked Helpers', name: 'Quick Help',
    text: 'Stuck on an assignment or a bug? Ask for one-on-one help and choose from helpers ranked by topic, course and availability.' },
  { tone: 'teal', icon: Users, tag: 'Team Finder', name: 'Projects',
    text: 'Find hackathon, research, and startup teammates from any department whose skills complement yours.' },
  { tone: 'pink', icon: MessagesSquare, tag: 'Q&A', name: 'Community Board',
    text: 'Ask and answer academic questions, and start open discussions with other students.' },
] as const

const steps = [
  { tone: 'indigo', title: 'Post what you teach & want to learn',
    text: 'List your strengths and the skills you are looking for, or ask Jarvis for a draft to start from.' },
  { tone: 'coral', title: 'Get matched into a swap ring or ranked helpers',
    text: 'LoopSwap looks for swaps that fit your post, or ranks available helpers for your request.' },
  { tone: 'teal', title: 'Meet up and confirm',
    text: 'Meet on campus or online, finish your session, and confirm it to earn contribution points.' },
] as const

export function Landing({ signIn, demo }: { signIn: () => void; demo: () => void }) {
  return <div className="land">
    <header className="land-nav">
      <div className="land-wrap land-nav-row">
        <span className="land-brand"><span className="land-logo"><InfinityIcon size={20} aria-hidden="true" /></span><strong>LoopSwap</strong><span className="land-aiub">AIUB</span></span>
        <nav className="land-links" aria-label="Sections">
          <a href="#services">Services</a><a href="#how-it-works">How it works</a><a href="#jarvis">Jarvis AI</a><a href="#community">Community</a>
        </nav>
        <span className="land-nav-actions">
          <button type="button" className="land-btn ghost sm-hide" onClick={demo}>Try Demo</button>
          <button type="button" className="land-btn primary" onClick={signIn}>Sign in</button>
        </span>
      </div>
    </header>

    <section className="land-hero">
      <div className="land-wrap land-center">
        <span className="land-badge"><Sparkles size={13} aria-hidden="true" /> Open to students from any university</span>
        <h1>Teach and learn. <span className="land-accent">Pure peer power.</span></h1>
        <p className="land-sub">Your next study partner is one swap away. Teach what you know, learn what you need.</p>
        <div className="land-ctas">
          <button type="button" className="land-btn primary big" onClick={signIn}>Get started <ArrowRight size={17} aria-hidden="true" /></button>
          <button type="button" className="land-btn ghost big" onClick={demo}>Try the demo</button>
        </div>
        <p className="land-trust"><Info size={15} aria-hidden="true" /> New accounts are not open yet. Sign in with an existing account, or try the demo.</p>
      </div>
      <div className="land-wrap land-stats">
        <div className="land-stat indigo">
          <b>Any university</b><small>One shared space for all students</small>
        </div>
        <div className="land-stat teal"><b>Free to use</b><small>Helpers may ask for a fee, agreed between students. LoopSwap never handles payments</small></div>
        <div className="land-stat indigo"><b>4 Services</b><small>Exchange, Quick Help, Projects & Community</small></div>
        <div className="land-stat pink"><b>2 to 4 students</b><small>In each Swap Ring, all teaching and learning</small></div>
      </div>
    </section>

    <section className="land-section" id="services">
      <div className="land-wrap">
        <div className="land-split">
          <div><p className="land-eyebrow">Core platform</p><h2>Four ways to level up</h2></div>
          <p className="land-split-sub">Whether you need a 3-way skill swap, quick debugging help, or a hackathon teammate, LoopSwap has you covered.</p>
        </div>
        <div className="land-grid2">
          {services.map(s => <article key={s.name} className={`land-card ${s.tone}`}>
            <div className="land-card-top"><span className={`land-tile ${s.tone}`}><s.icon size={19} aria-hidden="true" /></span><span className={`land-tag ${s.tone}`}>{s.tag}</span></div>
            <h3>{s.name}</h3><p>{s.text}</p>
          </article>)}
        </div>
      </div>
    </section>

    <section className="land-section" id="how-it-works">
      <div className="land-wrap land-center">
        <p className="land-eyebrow coral-text">Simple steps</p>
        <h2>How LoopSwap works</h2>
        <p className="land-sub">From posting your skill to meeting up, on campus or online.</p>
        <div className="land-steps">
          {steps.map((s, i) => <article key={s.title} className={`land-step ${s.tone} step-${i}`}>
            <span className={`land-num ${s.tone}`}>{i + 1}</span>
            <div><h3>{s.title}</h3><p>{s.text}</p></div>
          </article>)}
        </div>
      </div>
    </section>

    <section className="land-jarvis" id="jarvis">
      <div className="land-wrap land-jarvis-grid">
        <div>
          <span className="land-badge dark"><Sparkles size={13} aria-hidden="true" /> Jarvis AI Assistant</span>
          <h2>Meet Jarvis, your campus assistant.</h2>
          <p className="land-jarvis-copy">Jarvis searches what students have posted on LoopSwap and links you to it. It also drafts posts for you to review, and leaves every decision to you.</p>
          <ul className="land-checks">
            <li>Links only to posts that exist on LoopSwap</li>
            <li>Drafts swap and help posts for you to edit</li>
            <li>Never posts, invites or accepts for you</li>
          </ul>
        </div>
        <div className="land-chat" role="img" aria-label="Example of a conversation with Jarvis">
          <p className="land-chat-note">Example conversation</p>
          <p className="land-chat-user">"I want to learn Data Structures. I can teach Figma."</p>
          <div className="land-chat-reply">
            <span className="land-chat-spark"><Sparkles size={14} /></span>
            <p>I found an open swap that may fit:</p>
            <div className="land-chat-match"><span><b>Teaches:</b> Data Structures · <b>Wants:</b> Figma</span></div>
            <p className="land-chat-follow">Open it to check the details, or ask me for a draft post.</p>
          </div>
        </div>
      </div>
    </section>

    <section className="land-section" id="community">
      <div className="land-wrap">
        <div className="land-cta">
          <h2>See how it works before you join.</h2>
          <p>The demo uses four fictional students and needs no account.</p>
          <button type="button" className="land-btn white big" onClick={demo}>Explore the demo <ArrowRight size={17} aria-hidden="true" /></button>
        </div>
      </div>
    </section>

    <footer className="land-footer">
      <div className="land-wrap land-footer-row">
        <span className="land-brand"><span className="land-logo"><InfinityIcon size={18} aria-hidden="true" /></span><strong>LoopSwap</strong></span>
        <span className="land-made"><GraduationCap size={14} aria-hidden="true" /> Made for university students</span>
        <nav className="land-links" aria-label="Footer"><a href="#services">Services</a><a href="#how-it-works">How it works</a><a href="#jarvis">Jarvis AI</a></nav>
        <small>© 2026 LoopSwap AIUB</small>
      </div>
    </footer>
  </div>
}
