# CP56 SEO Studio V2

## Provider routing
The previous CP55 release hardcoded OpenAI endpoints. Migration 042 recognizes existing DeepSeek model prefixes, retains encrypted ciphertext, and invalidates all prior verification records. Ambiguous stored credentials require explicit provider selection and replacement. Never probe multiple providers with one key. If the previous OpenAI-only connection test was used with a DeepSeek key, rotate that DeepSeek key. No real credential is exposed in API summaries.

Select DeepSeek or OpenAI, save the matching credential, then use Uji koneksi. The selected provider's /models response is parsed into a model picker. An empty or outdated model can be replaced with a detected model ID. Model-list access is not a successful generation test. DeepSeek uses max_tokens and disabled thinking for bounded JSON output. OpenAI uses max_completion_tokens. No arbitrary base URL is accepted.

## Editorial settings
Admin enters up to 30 neutral digital-literacy keywords per batch. The queue deduplicates normalized keywords, limits active jobs to 100, and captures target words (500/800/1000/1500), related-link maximum (0–5), and automatic cover setting at scheduling time. Existing curated jobs remain compatible. Generation stays within the existing weekly attempts limit; jobs produce private drafts, initially noindex. Structured drafts require an intro, headings and bounded word count. Human review and exact version approval are required for publication, as before. Scheduling includes a WIB suggestion and an explicit first-keyword start-now option when no generation queue is active. Existing quota and review protections remain. Content scope is neutral education, not product promotion or regulated-product marketing.

Internal links are rendered from relevant published educational articles in the related-reading section, never arbitrary AI-produced URLs or catalog promotions. If no relevant article exists, no unrelated filler link is inserted. Zero disables the related section. Educational articles omit the catalog CTA. Existing ordinary CMS articles retain their current behavior.

## Image provider
Separate OpenAI Image model and credential, encrypted with an independent authenticated encryption context. The image provider checks access to the model and the first real generation job checks rendering capability. Cover AI is off by default. When enabled, one landscape cover is generated from the approved topic scope, decoded/validated, optimized to WebP and stored transactionally with its article using the existing media quota. Failed image generation does not publish partial articles. The admin reviews the cover. Multiple inline images are not supported in this release. Existing media assets are served through the CMS's UUID media route; do not include private or personal imagery.

## Search Console inbox
Lists up to 100 recently published educational article URLs, shows noindex and manually reviewed status, refreshes while the dashboard is visible, and provides copy/visit controls and sitemap link. The web UI checks the current robots.txt policy; global indexing is not changed. A review is recorded against the exact article version, not a claim that Google indexed it. Use URL Inspection or submit the sitemap in Search Console; no general-purpose Google Indexing API calls or Google account credentials are used. References: https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl

## Release gate
Run existing API, real disposable PostgreSQL integration with mocked DeepSeek and OpenAI Image responses, CMS browser and related-news tests. No real AI provider cost, live articles or secret disclosure in CI. Verify migrations and provider summary after release. The user must verify actual provider credentials and select/approve the appropriate model. Do not change payments or the global indexing flag.
