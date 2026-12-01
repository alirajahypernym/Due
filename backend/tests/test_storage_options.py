"""Upload links with and without If-None-Match (Backblaze B2 refuses it)."""

from apps.dataroom import storage


def _put(settings, conditional):
    settings.S3 = {**settings.S3, "conditional_writes": conditional}
    storage.public_client.cache_clear()
    return storage.presign_put("org/dataroom/p/u.pdf", "application/pdf", 10)


def test_create_only_by_default(settings):
    link = _put(settings, True)
    assert link["headers"]["If-None-Match"] == "*"
    assert "if-none-match" in link["url"].lower()


def test_b2_links_leave_the_header_out(settings):
    link = _put(settings, False)
    assert "If-None-Match" not in link["headers"]
    assert "if-none-match" not in link["url"].lower()
