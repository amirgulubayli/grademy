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
              <h3>Connect your AI</h3>
              <p>
                Paste the <a href="/setup">setup prompt</a> into your usual chat. You can start a lesson
                straight away. Connect Grademy once so your tutor can use your saved progress in future chats.
              </p>
            </div>
          </article>
          <article>
            <Sketch kind="pencil" />
            <div>
              <h3>Grademy keeps track</h3>
              <p>
                Each answer you save updates your progress. If you get a question wrong, Grademy brings that
                topic back sooner.
              </p>
            </div>
          </article>
          <article>
            <Sketch kind="calendar" />
            <div>
              <h3>Your tutor takes the lead</h3>
              <p>
                Even in a new chat, your tutor checks your progress and deadlines, suggests what to study
                first and explains why.
              </p>
            </div>
          </article>
        </div>
      </section>
      <section className="chapter pair reverse" aria-labelledby="teaching-title">
        <div>
          <h2 id="teaching-title">
            A tutor that adapts to you<span>.</span>
          </h2>
          <p>
            When you get stuck, your tutor looks at what you’ve tried. It can give you a hint, draw a diagram
            or work through a similar example so you can finish the problem yourself.
          </p>
          <a className="textlink" href="#try">
            Try a sample question <ArrowRight size={15} />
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
