"""Reachability check for schedules.calpoly.edu (only reachable on Cal Poly's VPN)."""
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

SCHEDULE_SITE = "https://schedules.calpoly.edu/"
VPN_HINT = "schedules.calpoly.edu is unreachable. Is GlobalProtect connected?"


def site_reachable(url=SCHEDULE_SITE, timeout=5):
    """True if the server answers at all; any HTTP status counts as reachable."""
    try:
        with urlopen(Request(url, method="HEAD"), timeout=timeout):
            return True
    except HTTPError:
        return True
    except (URLError, TimeoutError, OSError):
        return False
