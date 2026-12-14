ALTER TABLE qa_route_samples ADD COLUMN review_id TEXT;
--> statement-breakpoint
ALTER TABLE qa_route_samples ADD COLUMN accepted INTEGER;
--> statement-breakpoint
CREATE UNIQUE INDEX qa_route_review ON qa_route_samples(review_id) WHERE review_id IS NOT NULL;
