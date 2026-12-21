# Editorial anchor and desktop reading layout

Every general education article renders one exact `Vapmart` anchor to `/berita` in its server-rendered body. The first whole-word brand mention in a paragraph or list is linked. If there is none, a short editorial note supplies it. Headings and quotations retain their original text.

This applies to existing articles and future posts from dot, API or the editor when `editorialEducation` is true. Stored content and publication versions are preserved. HTML and arbitrary URLs in article blocks are still treated as plain text. Generators should continue delivering plain text, without HTML or Markdown links.

Desktop news cards use tighter spacing and typography; article text retains a readable width and covers remain fully visible. Mobile layout and indexing gates are unchanged. Homepage commerce category changes are outside this revision because the current navigation includes vape products.

Validation: server-rendered anchor tests, news SEO tests, TypeScript and production web build. Verify all published education posts after deployment.
