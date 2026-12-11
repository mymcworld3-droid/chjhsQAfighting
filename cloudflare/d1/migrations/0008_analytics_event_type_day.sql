-- Isolated migration candidate for filtered learning/system reports.
CREATE INDEX IF NOT EXISTS analytics_events_type_day ON documents(namespace,collection_path,json_extract(data,'$.type'),json_extract(data,'$.day'),id) WHERE collection_path='playerAnalyticsEvents';
