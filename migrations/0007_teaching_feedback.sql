-- Existing lessons keep their original mode. Never infer a method or a learner
-- response from an old transcript, answer or mark.
ALTER TABLE work ADD COLUMN teaching_method TEXT CHECK (teaching_method IS NULL OR
  (kind = 'lesson' AND teaching_method IN ('probe','prerequisite','worked-example','small-steps','concrete-link','contrast','retrieval','transfer','self-explanation')));
ALTER TABLE work ADD COLUMN reflection TEXT CHECK (reflection IS NULL OR
  (kind IN ('lesson','check','graph') AND status <> 'open' AND json_valid(reflection)));
