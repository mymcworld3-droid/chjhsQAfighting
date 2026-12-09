-- Range and owner queries used by the admin analytics endpoints.
CREATE INDEX IF NOT EXISTS analytics_events_day ON documents(namespace,collection_path,json_extract(data,'$.day'),id) WHERE collection_path='playerAnalyticsEvents';
CREATE INDEX IF NOT EXISTS analytics_events_uid_day ON documents(namespace,collection_path,json_extract(data,'$.uid'),json_extract(data,'$.day'),id) WHERE collection_path='playerAnalyticsEvents';
CREATE INDEX IF NOT EXISTS analytics_daily_uid_day ON documents(namespace,collection_path,json_extract(data,'$.uid'),json_extract(data,'$.day'),id) WHERE collection_path='playerAnalyticsDaily';
CREATE INDEX IF NOT EXISTS analytics_presence ON documents(namespace,collection_path,json_extract(data,'$.presenceAtMs'),id) WHERE collection_path='playerAnalyticsDaily';
CREATE INDEX IF NOT EXISTS analytics_quality_confirmed ON documents(namespace,collection_path,json_extract(data,'$.confirmed'),id) WHERE collection_path='questionQualityQuestions';
CREATE INDEX IF NOT EXISTS analytics_market_completed ON documents(namespace,collection_path,json_extract(data,'$.completedAtMs'),id) WHERE collection_path='marketListings';
