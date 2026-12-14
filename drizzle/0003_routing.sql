CREATE TABLE qa_route_samples (
 id INTEGER PRIMARY KEY,
 owner TEXT NOT NULL,
 profile TEXT NOT NULL,
 model TEXT NOT NULL,
 success INTEGER NOT NULL,
 amount INTEGER,
 created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX qa_route_history ON qa_route_samples(owner,profile,model,id DESC);
