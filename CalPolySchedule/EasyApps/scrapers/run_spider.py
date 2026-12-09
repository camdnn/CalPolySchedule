"""Run the class_offerings spider and write its final stats to a JSON file.

Used by scheduled_scrape.py, which needs the stats (sections scraped, errors)
to decide whether the run succeeded.

    python3 run_spider.py <stats.json> <log file>
"""
import json
import os
import sys
from pathlib import Path

from scrapy.crawler import CrawlerProcess
from scrapy.utils.project import get_project_settings


def main(stats_path, log_path):
    os.chdir(Path(__file__).resolve().parent)  # so scrapy.cfg is found
    settings = get_project_settings()
    settings.set("LOG_FILE", log_path)
    settings.set("LOG_LEVEL", "INFO")
    process = CrawlerProcess(settings)
    crawler = process.create_crawler("class_offerings")
    process.crawl(crawler)
    process.start()
    Path(stats_path).write_text(json.dumps(crawler.stats.get_stats(), default=str, indent=2))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
