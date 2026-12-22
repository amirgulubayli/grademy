-- Scope source identifiers to the destination account. Keep them across local edits.
ALTER TABLE subjects ADD COLUMN import_origin TEXT;
ALTER TABLE commitments ADD COLUMN import_origin TEXT;
ALTER TABLE work ADD COLUMN import_origin TEXT;
CREATE UNIQUE INDEX imported_subject ON subjects(owner, import_origin);
CREATE UNIQUE INDEX imported_commitment ON commitments(owner, import_origin);
CREATE UNIQUE INDEX imported_work ON work(owner, import_origin);
