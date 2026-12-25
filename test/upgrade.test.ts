import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

test('upgrading a populated 0.1.3 schema keeps work intact and assigns no retroactive verification', () => {
  const db = new DatabaseSync(':memory:')
  try {
    const migrations = new URL('../migrations/', import.meta.url)
    const read = (name: string) => readFileSync(new URL(name, migrations), 'utf8')
    db.exec('PRAGMA foreign_keys=ON')
    for (const name of readdirSync(migrations)
      .filter((n) => /^000[1-5]_.*\.sql$/.test(n))
      .sort())
      db.exec(read(name))
    db.exec(`INSERT INTO users(id,name) VALUES('a','Example');
     INSERT INTO subjects(id,owner,name,goal,topics) VALUES('s','a','Maths','Check the method','["Area"]');
     INSERT INTO commitments(id,owner,subject_id,title,date,minutes,done) VALUES('d','a','s','Homework','2026-04-30',85,1);
     INSERT INTO work(id,owner,subject_id,topic,title,kind,status,help,correct,marker,prompt,answer,answer_key)
       VALUES('w','a','s','Area','Old question','check','completed','independent',1,'key','What is 2 + 2?','5','5');
     INSERT INTO work(id,owner,subject_id,topic,title,kind,answer)
       VALUES('w2','a','s','Area','In progress','check','My saved draft');
     INSERT INTO papers(id,owner,subject_id,operation_id,blueprint,created,draft) VALUES('p','a','s','old-paper','{}',10,'{}');`)
    const before = db.prepare("SELECT * FROM work WHERE id='w'").get()!
    db.exec('BEGIN IMMEDIATE')
    db.exec(read('0006_learning_evidence.sql'))
    db.exec(read('0007_teaching_feedback.sql'))
    db.exec(
      "INSERT INTO shares(id,owner,scope,claim_until,expires,subject,snapshot) VALUES('f','a','family',10,20,'s','old')",
    )
    db.exec(read('0008_study_sync.sql'))
    db.exec(read('0009_courses.sql'))
    const outline = JSON.parse(String(db.prepare("SELECT outline FROM subjects WHERE id='s'").get()?.outline))
    assert.equal(outline.length, 1)
    assert.match(outline[0].id, /^[0-9a-f]{32}$/)
    assert.deepEqual(outline[0], { id: outline[0].id, label: 'Area', module: '', requires: [], aliases: [] })
    db.exec("INSERT INTO study_schedule(owner) VALUES('a')")
    assert.equal(db.prepare("SELECT weekly FROM shares WHERE id='f'").get()?.weekly, 0)
    db.exec("INSERT INTO study_updates VALUES('a',1,100,'assistant','save_course')")
    db.exec('COMMIT')
    const after = db.prepare("SELECT * FROM work WHERE id='w'").get()!
    for (const [key, value] of Object.entries(before)) assert.equal(after[key], value)
    assert.deepEqual(
      [after.key_origin, after.first_answer, after.first_at, after.related_id],
      ['legacy', '', null, null],
    )
    assert.deepEqual([after.reflection, after.teaching_method], [null, null])
    assert.equal(db.prepare("SELECT answer FROM work WHERE id='w2'").get()?.answer, 'My saved draft')
    assert.equal(db.prepare('SELECT key_origin FROM papers').get()?.key_origin, 'legacy')
    const task = db.prepare('SELECT * FROM commitments').get()!
    assert.deepEqual([task.minutes, task.done, task.topic], [85, 1, ''])
    db.exec("INSERT INTO connection_status(owner,connection,read_at) VALUES('a','key:example',12)")
    // Demonstrate the previous Worker can still make its ordinary writes.
    db.exec(
      "INSERT INTO work(id,owner,subject_id,topic,title,kind) VALUES('w3','a','s','Area','Old app','check')",
    )
    assert.equal(db.prepare("SELECT key_origin FROM work WHERE id='w3'").get()?.key_origin, 'legacy')
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
    assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok')
    db.exec("DELETE FROM users WHERE id='a'")
    for (const table of [
      'study_schedule',
      'study_updates',
      'shares',
      'connection_status',
      'work',
      'papers',
      'commitments',
      'subjects',
    ])
      assert.equal(db.prepare('SELECT COUNT(*) AS total FROM ' + table).get()?.total, 0)
  } finally {
    db.close()
  }
})
