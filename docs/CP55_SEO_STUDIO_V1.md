# CP55 SEO Studio V1

Admin route: `/admin/articles/seo-studio`. This private workspace uses the existing verified-admin authorization and content proxy. Migration 040 adds tables without creating any jobs or articles.

## Activation and scope

- Server worker requires `VAPMART_SEO_STUDIO_WORKER_ENABLED=true` AND the administrator's saved ON setting. Both default OFF.
- AI generation additionally requires server-only secrets/configuration `SEO_ARTICLE_AI_API_KEY` and `SEO_ARTICLE_AI_MODEL`. Configure them through the deployment provider's secret UI. Never commit API keys or expose them to the browser. Provider is the OpenAI chat completions endpoint; use an approved compatible model and project budget. No live provider call is made by CI.
- The initial calendar contains nine distinct curated neutral digital-literacy topics; the default cadence is three generation slots per seven days at 09:00 WIB. Weekly attempted-generation and publication quotas also use Jakarta calendar weeks. New topic sets need editorial review before expansion.
- Generation makes a private CMS draft, with noindex initially true and no automatic cover. The editor can change metadata after checking the content. The Studio requires manual review of the exact article version and a future publication time. It never approves AI output itself.
- Approved schedules publish automatically only with both worker switches enabled. A changed draft, revoked approver, failed quality gate, or schedule missed by more than 24 hours requires new review. Cancelling leaves the draft intact. A failed generation needs explicit retry; provider attempts count against the weekly quota. Jobs and attempts persist across process restart.
- The quality gate is bounded schema, word count, editorial scope and exact generated-body duplication; it is not a fact checker or semantic plagiarism detector. Human reviewers must verify factual accuracy, originality and relevance.
- Global news indexing remains controlled separately by `VAPMART_NEWS_INDEXING_ENABLED` on the web service. Publication is not equivalent to indexing. Confirm eligibility of public content before changing it.
- No payment settings, customer data or catalog product content are sent to the AI provider. Do not send arbitrary user prompts or regulated-product promotional content.

## Release gate

Exact-head API build/unit tests, migrations twice, disposable PostgreSQL scheduler lifecycle with mocked AI provider, existing CMS/browser tests, and private Studio browser regression must pass before merging. Production deployment must confirm additive migration and both service health checks. Do not activate worker or provider without explicit configuration. Verify live admin access without inserting public fixture articles.

Future work: search/keyword research based on approved sources, cover generation, expanded topic editorial workflow, semantic similarity and source-based fact review, Search Console integration. These are not included in V1.
