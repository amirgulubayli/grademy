-- Only sealed responses can acquire an attributed, provisional review.
-- Reviewed answers, the original key and submission time stay unchanged.
ALTER TABLE papers ADD COLUMN reviews TEXT NOT NULL DEFAULT '{}';
