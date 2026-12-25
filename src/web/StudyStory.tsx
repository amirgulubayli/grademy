import { ArrowRight, ArrowUpRight, Download } from 'lucide-react'
import { Goals, Recall } from './StudyExamples'
import { NotebookGuide } from './NotebookGuide'
import { TeachingModes } from './TeachingModes'
import { Sketch, CourseSketch, GuidanceSketch, WeekSketch, PaperSketch, SourcesSketch } from './StudySketches'
import { Mark } from './ui'
import './story.css'

const connections = [
  ['ChatGPT', 'Set up a private MCP connection'],
  ['Claude', 'Add a custom connector'],
  ['Gemini', 'Use Custom apps where available'],
  ['NotebookLM', 'Make a full learning guide'],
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
              <h3>Simple setup</h3>
              <p>
                Paste a prompt into the AI you already pay for. Tell it what you’re studying and try one
                question. Choose Save my place when you want to pick up in another chat.
              </p>
            </div>
          </article>
          <article>
            <Sketch kind="pencil" />
            <div>
              <h3>Lessons tailored to you</h3>
              <p>
                Your tutor follows your working. It can draw a diagram, explain a tricky step or test the same
                idea in a different way.
              </p>
            </div>
          </article>
          <article>
            <Sketch kind="calendar" />
            <div>
              <h3>A plan that adapts</h3>
              <p>
                See what to study next and why. Your tutor balances exams and homework with the topics you
                need to revisit.
              </p>
            </div>
          </article>
        </div>
      </section>
      <Goals />
      <section id="features" className="chapter pair" tabIndex={-1} aria-labelledby="courses">
        <div>
          <h2 id="courses">
            From primary maths to postgraduate research<span>.</span>
          </h2>
          <p>
            Start with a topic, a syllabus or a reading list. Your tutor maps out the course with you and
            checks what you already know before picking a first lesson.
          </p>
          <p>
            Add a new handout after class. Review the changes, keep the parts you need and pick up where you
            left off.
          </p>
        </div>
        <figure>
          <CourseSketch />
        </figure>
      </section>
      <section className="chapter pair reverse" aria-labelledby="teaching-title">
        <div>
          <h2 id="teaching-title">
            Guided explanations, one step at a time<span>.</span>
          </h2>
          <p>
            Show your working. Your tutor can sketch a difficult idea, compare two methods or ask you to
            explain a step in your own words.
          </p>
          <p>
            A connected tutor can look back at your first attempt, see where you needed a hint and check the
            same idea in a new setting a day later.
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
      <div id="plan" tabIndex={-1} className="chapter two-stories">
        <section aria-labelledby="dates-title">
          <figure>
            <WeekSketch />
          </figure>
          <h2 id="dates-title">
            Plan around exams and homework<span>.</span>
          </h2>
          <p>
            Tell your tutor how much time you have each day. Pin a task to Friday and see what still needs a
            slot.
          </p>
          <p>Move a review, export deadlines to your calendar or start a suggested task in your chat.</p>
        </section>
        <section id="exams" tabIndex={-1} aria-labelledby="paper-title">
          <figure>
            <PaperSketch />
          </figure>
          <h2 id="paper-title">
            From a past question to a full mock paper<span>.</span>
          </h2>
          <p>
            Bring a past paper you can share. Your AI can explain the marking, write fresh exam-style
            questions or build a full practice paper for your course.
          </p>
          <p>
            Work through timed sections or go at your own pace. Reopen each answer in History to practise the
            step you missed.
          </p>
        </section>
      </div>
      <section className="chapter pair reverse" id="sources" tabIndex={-1} aria-labelledby="sources-title">
        <div>
          <h2 id="sources-title">
            Follow an answer back to the source<span>.</span>
          </h2>
          <p>
            Bring your own readings. Your tutor can find the passage behind a claim, explain the argument and
            flag where two authors disagree.
          </p>
          <p>
            With web access, check the latest syllabus. Save a page reference or a short passage so your next
            chat can use the same edition.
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
          Save a question in one connected chat. Pick it up in another with your draft, the hints you used and
          your next step.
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
            A learning guide for NotebookLM<span>.</span>
          </h2>
          <p>
            Start in ChatGPT or Claude. Gemini works too. Your tutor turns your course materials into a guide
            with worked examples, practice and answers.
          </p>
          <p>
            Add the guide to NotebookLM as a source. Paste the second prompt into Studio to tailor a quiz, a
            video or an audio lesson to what you need to practise.
          </p>
          <a className="textlink" href="/percentages.txt" download="grademy-percentages.md">
            <Download size={16} /> Download an example guide
          </a>
        </div>
        <NotebookGuide landing />
      </section>
      <section id="sharing" className="chapter pair sharing" tabIndex={-1} aria-labelledby="share-title">
        <div>
          <h2 id="share-title">
            Choose what you share<span>.</span>
          </h2>
          <p>
            Preview what someone will see. Set a time limit or stop sharing at any point. Your chats stay
            private.
          </p>
        </div>
        <div className="recipients">
          <p>
            <strong>Friends</strong>
            <span>A snapshot of completed checks.</span>
          </p>
          <p>
            <strong>Family</strong>
            <span>One subject’s check counts, with optional weekly totals.</span>
          </p>
          <p>
            <strong>Teachers &amp; tutors</strong>
            <span>Feedback on a selected answer or class assignment.</span>
          </p>
        </div>
      </section>
    </>
  )
}
