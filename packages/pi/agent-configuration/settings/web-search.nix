{ pkgs }:
{
  searxngBaseUrl = "http://127.0.0.1:8888";
  provider = "searxng";
  webSearch.allowedProviders = [ "searxng" ];

  crawl4aiBaseUrl = "http://127.0.0.1:11235";
  crawl4aiApiToken = "!${pkgs.gnused}/bin/sed -n 's/^CRAWL4AI_API_TOKEN=//p' /var/lib/web-research/crawl4ai.env";
  fetchRouting = {
    providers = [
      "http"
      "crawl4ai"
    ];
    allowRemoteHostedProviders = false;
  };
  ssrf.allowRanges = [ "127.0.0.1/32" ];
  fetchContent.domainPolicy.deny = [
    "localhost"
    "127.0.0.1"
  ];
  maxInlineContentChars = 8000;
}
