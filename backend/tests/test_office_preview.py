"""Word and PowerPoint files open in the viewer as a PDF rendering (legacy converted
them too); downloads still give the original."""

import os
from unittest import mock

from apps.dataroom import tasks

from .test_dataroom import fake_upload, project, url  # noqa: F401  (fixture)

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def test_view_link_converts_once_then_serves_the_pdf(owner_client, project):  # noqa: F811
    c = owner_client
    r = c.post(url(project, "/uploads"), {"name": "Lease.docx", "content_type": DOCX, "size": 10}, format="json").json()
    with mock.patch("apps.dataroom.storage.head", return_value={"ContentLength": 10}):
        it = c.post(url(project, f"/uploads/{r['upload_id']}/complete")).json()
    link = url(project, f"/items/{it['id']}/view-link")
    with mock.patch("apps.dataroom.storage.head", return_value=None), mock.patch.object(tasks.convert_office, "delay") as delay:
        first = c.get(link).json()
        again = c.get(link).json()
    assert first["kind"] == "converting" and first["url"] is None and again["kind"] == "converting"
    assert delay.call_count == 1
    with mock.patch("apps.dataroom.storage.head", return_value={"ContentLength": 100}):
        ready = c.get(link).json()
    assert ready["kind"] == "pdf" and "previews/" in ready["url"]


def test_conversion_runs_libreoffice_and_stores_the_pdf(tmp_path, settings):
    client = mock.Mock()
    client.head_object.return_value = {"ContentLength": 1000}

    def run(cmd, **kw):
        out = cmd[cmd.index("--outdir") + 1]
        with open(os.path.join(out, "source.pdf"), "wb") as fh:
            fh.write(b"%PDF-1.7")
        return mock.Mock(returncode=0)

    with mock.patch("shutil.which", return_value="/usr/bin/soffice"), mock.patch("subprocess.run", side_effect=run) as sp, \
         mock.patch("apps.dataroom.storage.client", return_value=client):
        tasks.convert_office("org/dataroom/p/x.docx", "Lease.docx")
    assert "--convert-to" in sp.call_args[0][0]
    put = client.put_object.call_args.kwargs
    assert put["Key"] == "previews/org/dataroom/p/x.docx.pdf" and put["ContentType"] == "application/pdf"
    assert tasks.preview_state("org/dataroom/p/x.docx") is None


def test_without_libreoffice_the_viewer_falls_back(settings):
    with mock.patch("shutil.which", return_value=None):
        tasks.convert_office("k.pptx", "Deck.pptx")
    assert tasks.preview_state("k.pptx") == "failed"
