import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { Goals, Recall } from './StudyExamples'
import { TeachingModes } from './TeachingModes'
import {
  Sketch,
  CourseSketch,
  GuidanceSketch,
  WeekSketch,
  PaperSketch,
  SourcesSketch,
  NotebookSketch,
} from './StudySketches'
import { Mark } from './ui'
import './story.css'

const connections = [
  ['ChatGPT', 'Connect'],
  ['Claude', 'Connect'],
  ['Gemini', 'Connect where available'],
  ['NotebookLM', 'Create a guide'],
]

export function StudyStory() {
  return (
    <>
      <section id="how" className="chapter how" tabIndex={-1} aria-labelledby="how-title">
        <h2 id="how-title">How it works</h2>
        <div className="how-steps">
          <article>
            <Sketch kind="chat" />
            <div>
              <h3>Start in your usual chat</h3>
              <p>
                Paste the setup prompt into the AI you already use. When it asks to connect, review the
                request on Grademy.
              </p>
            </div>
          </article>
          <article>
            <Sketch kind="pencil" />
            <div>
              <h3>Bring a question</h3>
              <p>
                Show your tutor where you got stuck, whether it’s a line in your notes or a step in a
                calculation.
              </p>
            </div>
          </article>
          <article>
            <Sketch kind="calendar" />
            <div>
              <h3>Continue next time</h3>
              <p>
                When you ask your tutor to save a lesson, it can use your last answer to plan where to start
                next time.
              </p>
            </div>
          </article>
        </div>
      </section>
      <section className="chapter pair reverse" aria-labelledby="teaching-title">
        <div>
          <h2 id="teaching-title">
            Explanations that start with your answer<span>.</span>
          </h2>
          <p>
            A bike costs £72 after a 20% discount. If you try adding 20% back on, your tutor might sketch the
            two prices side by side and ask, “Which one represents 100%?”
          </p>
          <a className="textlink" href="#try">
            Explore lesson modes <ArrowRight size={15} />
          </a>
        </div>
        <figure>
          <GuidanceSketch />
        </figure>
      </section>
      <TeachingModes />
      <Recall />
      <Goals />
      <div id="plan" tabIndex={-1} className="chapter two-stories">
        <section aria-labelledby="dates-title">
          <figure>
            <WeekSketch />
          </figure>
          <h2 id="dates-title">
            Plan revision around your deadlines<span>.</span>
          </h2>
          <p>
            Grademy fits revision around your homework, exam dates and available time. If an essay takes
            longer than expected, update what’s left to see how the rest of your week changes.
          </p>
        </section>
        <section id="exams" tabIndex={-1} aria-labelledby="paper-title">
          <figure>
            <PaperSketch />
          </figure>
          <h2 id="paper-title">
            Practise with a timed mock paper<span>.</span>
          </h2>
          <p>
            Your tutor can build a mock paper from your syllabus. Once you’ve submitted it, you can revisit a
            mistake and try a new question that tests the same skill.
          </p>
        </section>
      </div>
      <section id="features" className="chapter pair" tabIndex={-1} aria-labelledby="courses">
        <div>
          <h2 id="courses">
            From preschool to postgraduate research<span>.</span>
          </h2>
          <p>
            You can plan a counting game for the walk home, rehearse a French oral exam or compare the methods
            in two research papers.
          </p>
        </div>
        <figure>
          <CourseSketch />
        </figure>
      </section>
      <section className="chapter pair reverse" id="sources" tabIndex={-1} aria-labelledby="sources-title">
        <div>
          <h2 id="sources-title">
            Check your argument against the source<span>.</span>
          </h2>
          <p>
            Ask your tutor to compare your draft with the reading and point to the lines that support each
            claim. Where the evidence runs out, you’ll know what to check next.
          </p>
        </div>
        <figure>
          <SourcesSketch />
        </figure>
      </section>
      <section
        id="connections"
        className="chapter connections"
        tabIndex={-1}
        aria-labelledby="continue-title"
      >
        <h2 id="continue-title">
          Keep your place across AI tools<span>.</span>
        </h2>
        <p>
          With the same Grademy account, you can save a draft in one chat and pick it up in another. If your
          AI can’t connect, open the work in History and copy a handover.
        </p>
        <div className="provider-grid">
          {connections.map(([name, method]) => (
            <a key={name} href={name === 'NotebookLM' ? '#notebook' : '/setup?ai=' + name}>
              <Mark name={name} />
              <strong>
                {name} <ArrowUpRight size={16} />
              </strong>
              <span>{method}</span>
            </a>
          ))}
        </div>
      </section>
      <section id="notebook" className="chapter pair notebook" tabIndex={-1} aria-labelledby="notebook-title">
        <div>
          <h2 id="notebook-title">
            Study with NotebookLM<span>.</span>
          </h2>
          <p>
            Ask ChatGPT or Claude to turn your notes into a learning guide for NotebookLM. Use it to make a
            quiz, an audio lesson or a video, then bring any questions back to your tutor.
          </p>
          <a className="textlink" href="/setup?ai=NotebookLM">
            Make a learning guide <ArrowRight size={16} />
          </a>
        </div>
        <figure>
          <NotebookSketch />
        </figure>
      </section>
      <section id="sharing" className="chapter pair sharing" tabIndex={-1} aria-labelledby="share-title">
        <div>
          <h2 id="share-title">
            Choose what you share<span>.</span>
          </h2>
          <p>
            Preview what someone will see before you invite them. Your chat stays private, and you can stop
            sharing at any time.
          </p>
        </div>
        <div className="recipients">
          <p>
            <strong>Friends</strong>
            <span>A snapshot of how many checks you’ve completed</span>
          </p>
          <p>
            <strong>Family</strong>
            <span>Updated totals for one subject and an optional weekly summary</span>
          </p>
          <p>
            <strong>Teachers &amp; tutors</strong>
            <span>An answer you choose or work you submit in class</span>
          </p>
        </div>
      </section>
    </>
  )
}
