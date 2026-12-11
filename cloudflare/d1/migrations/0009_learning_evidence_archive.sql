-- Isolated stage 5 candidate; no official database migration executed.
CREATE INDEX IF NOT EXISTS learning_evidence_uid_day ON documents(namespace,collection_path,json_extract(data,'$.uid'),json_extract(data,'$.day'),id) WHERE collection_path='learningEvidence';
