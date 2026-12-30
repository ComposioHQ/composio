## Do I need my own Firecrawl API key?

Not for everything. On [Composio Instant](https://composio.dev/instant), `FIRECRAWL_SEARCH`, `FIRECRAWL_SCRAPE`, `FIRECRAWL_MAP_MULTIPLE_URLS_BASED_ON_OPTIONS`, `FIRECRAWL_SEARCH_PEOPLE_APOLLO` and `FIRECRAWL_SEARCH_PEOPLE_FULLENRICH` run without your own Firecrawl key. Crawl, batch scrape and Agent need your own Firecrawl API key. Once it's set up, Composio handles secure credential storage and API requests for you.

For a step-by-step setup, see Firecrawl's [Composio setup guide](https://docs.firecrawl.dev/integrations/composio).

## What is Firecrawl Alexandria?

[Firecrawl Alexandria](https://alexandria.firecrawl.dev) is an API aggregator that gives AI agents hundreds of data providers through one Firecrawl API key. The Apollo, FullEnrich and other data provider tools in this toolkit come from it.

## Batch fewer URLs or raise timeout for long Firecrawl scrape jobs

For Firecrawl scrape timeouts, reduce the number of links per request, such as batching 1-2 links at a time for complex pages, or increase the scrape timeout if the tool call supports it. A useful starting timeout is `120000` milliseconds for roughly a 2-minute timeout.
