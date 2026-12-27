import { ArrowRight, ArrowUpRight, Download } from 'lucide-react'
import { Goals, Recall } from './StudyExamples'
import { NotebookGuide } from './NotebookGuide'
import { TeachingModes } from './TeachingModes'
import { Sketch, CourseSketch, GuidanceSketch, WeekSketch, PaperSketch, SourcesSketch } from './StudySketches'
import { Mark } from './ui'
import './story.css'

const connections = [
  ['ChatGPT', 'Connect'],
  ['Claude', 'Connect'],
  ['Gemini', 'Where available'],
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
              <p>Paste one prompt and approve access.</p>
            </div>
          </article>
          <article>
            <Sketch kind="pencil" />
            <div>
              <h3>Study your way</h3>
              <p>Bring a question, notes or a voice memo.</p>
            </div>
          </article>
          <article>
            <Sketch kind="calendar" />
            <div>
              <h3>Pick up where you left off</h3>
              <p>Your saved work shapes the next lesson.</p>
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
          <p>Your tutor builds a course around your syllabus, reading list or research question.</p>
        </div>
        <figure>
          <CourseSketch />
        </figure>
      </section>
      <section className="chapter pair reverse" aria-labelledby="teaching-title">
        <div>
          <h2 id="teaching-title">
            Explanations that click for you<span>.</span>
          </h2>
          <p>Prefer a sketch? A worked example? Tell your tutor once. It can check what stuck next time.</p>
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
          <p>Fit revision around your timetable, deadlines and the time you actually have.</p>
        </section>
        <section id="exams" tabIndex={-1} aria-labelledby="paper-title">
          <figure>
            <PaperSketch />
          </figure>
          <h2 id="paper-title">
            Mock papers for your course<span>.</span>
          </h2>
          <p>Bring a past question. Try a fresh version, then revisit the steps you missed.</p>
        </section>
      </div>
      <section className="chapter pair reverse" id="sources" tabIndex={-1} aria-labelledby="sources-title">
        <div>
          <h2 id="sources-title">
            Back to the source<span>.</span>
          </h2>
          <p>Compare your readings and trace a claim to the passage it came from.</p>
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
        <p>Switch connected chats without losing your draft, hints or next question.</p>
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
          <p>Turn your notes into a full guide and a Studio prompt for a quiz, video or audio lesson.</p>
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
          <p>You decide who sees your progress and for how long. Your chats stay private.</p>
        </div>
        <div className="recipients">
          <p>
            <strong>Friends</strong>
            <span>Completed checks</span>
          </p>
          <p>
            <strong>Family</strong>
            <span>Weekly progress by subject</span>
          </p>
          <p>
            <strong>Teachers &amp; tutors</strong>
            <span>Answers and assignments you share</span>
          </p>
        </div>
      </section>
    </>
  )
}
