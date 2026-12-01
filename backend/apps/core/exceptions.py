"""One error shape for every response: {"code", "message", "fields"?}.

401 is reserved for a missing or dead session: the web app signs the user out
on any 401. Permission failures are 403, and resources the caller may not know
about are 404. Internal errors never leak their messages.
"""

import logging

from django.core.exceptions import PermissionDenied, ValidationError as DjangoValidationError
from django.http import Http404
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

log = logging.getLogger(__name__)


class DueError(exceptions.APIException):
    """An error with a stable machine-readable code."""

    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "bad_request"
    default_detail = "The request could not be completed."

    def __init__(self, message=None, code=None, status_code=None):
        if status_code:
            self.status_code = status_code
        super().__init__(message or self.default_detail, code or self.default_code)


class Conflict(DueError):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"


class Forbidden(DueError):
    status_code = status.HTTP_403_FORBIDDEN
    default_code = "forbidden"
    default_detail = "You don't have permission to do this."


def _code_of(exc):
    codes = exc.get_codes() if hasattr(exc, "get_codes") else None
    return codes if isinstance(codes, str) else getattr(exc, "default_code", "error")


def exception_handler(exc, context):
    if isinstance(exc, Http404):
        exc = exceptions.NotFound()
    elif isinstance(exc, PermissionDenied):
        exc = exceptions.PermissionDenied()
    elif isinstance(exc, DjangoValidationError):
        exc = exceptions.ValidationError(exc.message_dict if hasattr(exc, "message_dict") else exc.messages)

    response = drf_exception_handler(exc, context)
    if response is None:
        log.exception("unhandled api error", exc_info=exc)
        return Response(
            {"code": "internal_error", "message": "Something went wrong on our side. Please try again."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    if isinstance(exc, exceptions.ValidationError):
        detail = exc.detail
        fields = {}
        message = "Please check the highlighted fields."
        if isinstance(detail, dict):
            for key, value in detail.items():
                msgs = value if isinstance(value, list) else [value]
                text = " ".join(str(m) for m in msgs)
                if key in ("non_field_errors", "detail"):
                    message = text
                else:
                    fields[key] = text
        elif isinstance(detail, list):
            message = " ".join(str(m) for m in detail)
        body = {"code": "validation_error", "message": message}
        if fields:
            body["fields"] = fields
        response.data = body
        return response

    if isinstance(exc, exceptions.NotAuthenticated | exceptions.AuthenticationFailed):
        response.status_code = status.HTTP_401_UNAUTHORIZED
        response.data = {"code": "not_authenticated", "message": "Please sign in."}
        return response

    detail = getattr(exc, "detail", "")
    response.data = {"code": _code_of(exc), "message": str(detail)}
    if isinstance(exc, exceptions.Throttled) and exc.wait:
        response.data["retry_after"] = int(exc.wait)
    return response
