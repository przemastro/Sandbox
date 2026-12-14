CREATE TABLE qa_missions (
 owner TEXT NOT NULL, id TEXT NOT NULL, created INTEGER NOT NULL,
 updated INTEGER NOT NULL, status TEXT NOT NULL, result TEXT,
 PRIMARY KEY(owner,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX one_planner ON qa_missions(owner) WHERE status IN ('queued','planning');
