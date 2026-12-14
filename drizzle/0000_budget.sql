CREATE TABLE qa_limits (owner TEXT PRIMARY KEY NOT NULL, mission INTEGER, daily INTEGER, monthly INTEGER);
--> statement-breakpoint
CREATE TABLE qa_usage (id TEXT PRIMARY KEY NOT NULL, owner TEXT NOT NULL, mission TEXT NOT NULL, day TEXT NOT NULL, amount INTEGER NOT NULL, pending INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX qa_day ON qa_usage(owner,day);
--> statement-breakpoint
CREATE INDEX qa_mission ON qa_usage(owner,mission);
