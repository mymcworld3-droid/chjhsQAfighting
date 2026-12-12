-- Candidate stage 3 index. Apply to isolated fixture before any authorized release.
CREATE INDEX IF NOT EXISTS learning_daily_uid_day ON documents(namespace,collection_path,json_extract(data,'$.uid'),json_extract(data,'$.day'),id) WHERE collection_path='learningDaily';
