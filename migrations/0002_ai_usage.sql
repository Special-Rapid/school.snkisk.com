CREATE TABLE ai_usage (
 id TEXT PRIMARY KEY NOT NULL,
 month TEXT NOT NULL,
 caller TEXT, network TEXT,
 amount INTEGER NOT NULL CHECK(amount >= 0),
 settled INTEGER NOT NULL DEFAULT 0 CHECK(settled IN (0,1))
);
CREATE INDEX ai_usage_month ON ai_usage(month,amount);
