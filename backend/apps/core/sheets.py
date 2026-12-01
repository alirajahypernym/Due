"""Reading and writing spreadsheets for imports and exports (XLSX, CSV)."""

import csv
import io

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from .exceptions import DueError

MAX_BYTES = 10 * 1024 * 1024
MAX_ROWS = 5000


def cell_text(value) -> str:
    """Neutralise values a spreadsheet would run as a formula."""
    if value is None:
        return ""
    s = str(value)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\t", "\r") else s


def read_upload(f) -> dict:
    """{"headers": [...], "rows": [[...], ...]} from an uploaded .xlsx or .csv."""
    name = (getattr(f, "name", "") or "").lower()
    if f.size > MAX_BYTES:
        raise DueError("The file is larger than 10 MB.", code="sheet_too_large", status_code=422)
    data = f.read()
    rows: list[list[str]] = []
    try:
        if name.endswith(".csv"):
            text = data.decode("utf-8-sig", errors="replace")
            rows = [r for r in csv.reader(io.StringIO(text))]
        elif name.endswith(".xlsx"):
            wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            ws = wb.worksheets[0]
            for r in ws.iter_rows(values_only=True):
                rows.append(["" if v is None else str(v).strip() for v in r])
        else:
            raise DueError("Upload an .xlsx or .csv file.", code="sheet_type", status_code=422)
    except DueError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise DueError("We couldn't read that file. Is it a valid spreadsheet?", code="sheet_unreadable", status_code=422) from exc
    rows = [r for r in rows if any((c or "").strip() for c in r)]
    if not rows:
        raise DueError("The file is empty.", code="sheet_empty", status_code=422)
    if len(rows) - 1 > MAX_ROWS:
        raise DueError(f"At most {MAX_ROWS} rows at once.", code="sheet_too_long", status_code=422)
    width = max(len(r) for r in rows)
    rows = [r + [""] * (width - len(r)) for r in rows]
    return {"headers": rows[0], "rows": rows[1:]}


def write_xlsx(title: str, headers: list[str], rows: list[list]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = title[:31]
    ws.append(headers)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="396CDA")
    for r in rows:
        ws.append([cell_text(v) if isinstance(v, str) else v for v in r])
    for i, h in enumerate(headers, start=1):
        width = max([len(str(h))] + [len(str(r[i - 1] or "")) for r in rows[:500]]) + 2
        ws.column_dimensions[get_column_letter(i)].width = min(60, max(10, width))
    ws.freeze_panes = "A2"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
