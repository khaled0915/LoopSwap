export function CreateGuide() {
  return <>
    <section className="home-section" aria-labelledby="create-start">
      <h2 id="create-start">Choose how you want to learn</h2>
      <p>Tap <b>Skill Exchange</b>, <b>Quick Help</b>, or a <b>Community Board</b> option above. Nothing is posted until you submit the form, and an unfinished draft stays on this device.</p>
    </section>
    <section className="surface">
      <h2>Skill Exchange</h2>
      <p>Offer a course or skill you can teach, such as OOP 1 or Python, and name one you want to learn. LoopSwap looks for a direct swap or a Swap Ring of up to four students.</p>
    </section>
    <section className="surface">
      <h2>Quick Help</h2>
      <p>Post one academic problem and a time when you are free. A classmate can help without teaching you something in return. If they cannot finish it, they can pass the request on with a handoff note.</p>
    </section>
    <section className="surface">
      <h2>What happens next</h2>
      <ol className="create-steps">
        <li>Choose a mode and fill in the form.</li>
        <li>Post the request. A swap shows a match preview before you post.</li>
        <li>Open Activity to accept your role or a helper’s claim, then arrange the meetup.</li>
      </ol>
    </section>
  </>
}
