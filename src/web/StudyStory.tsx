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
              <p>Paste the prompt and approve access.</p>
            </div>
          </article>
          <article>
            <Sketch kind="calendar" />
            <div>
              <h3>Your tutor plans ahead</h3>
              <p>Deadlines shape what you study next.</p>
            </div>
          </article>
          <article>
            <Sketch kind="pencil" />
            <div>
              <h3>Lessons adapt to you</h3>
              <p>Stuck? Try the same step another way.</p>
            </div>
          </article>
        </div>
      </section>
      <Goals />
      <section id="features" className="chapter pair" tabIndex={-1} aria-labelledby="courses">
        <div>
          <h2 id="courses">
            From preschool to postgraduate research<span>.</span>
          </h2>
        </div>
        <figure>
          <CourseSketch />
        </figure>
      </section>
      <section className="chapter pair reverse" aria-labelledby="teaching-title">
        <div>
          <h2 id="teaching-title">
            Explanations tailored to you<span>.</span>
          </h2>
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
        </section>
        <section id="exams" tabIndex={-1} aria-labelledby="paper-title">
          <figure>
            <PaperSketch />
          </figure>
          <h2 id="paper-title">
            Mock papers for your course<span>.</span>
          </h2>
        </section>
      </div>
      <section className="chapter pair reverse" id="sources" tabIndex={-1} aria-labelledby="sources-title">
        <div>
          <h2 id="sources-title">
            Trace each claim back to your sources<span>.</span>
          </h2>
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
          <p>Turn a guide from ChatGPT or Claude into a quiz, audio lesson or video.</p>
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
          <p>Your chats stay private.</p>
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
