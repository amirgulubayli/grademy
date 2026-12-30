CREATE TABLE lti_logins (state TEXT PRIMARY KEY, nonce TEXT NOT NULL, browser TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX lti_expiry ON lti_logins(expires);
