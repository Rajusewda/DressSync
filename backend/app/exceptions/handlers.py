from fastapi import Request
from fastapi.responses import JSONResponse

from app.exceptions.exceptions import AppException


async def app_exception_handler(request: Request, exc: AppException):
    # `detail` mirrors FastAPI's HTTPException shape so every client can read
    # errors the same way; `error` keeps the structured code for new clients.
    return JSONResponse(
        status_code=exc.status_code,
        headers=exc.headers or None,
        content={
            "success": False,
            "detail": exc.message,
            "error": {"code": exc.code, "message": exc.message},
        },
    )
